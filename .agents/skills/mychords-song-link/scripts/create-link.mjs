import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createServer } from "vite";
import { z } from "zod";

const arrangementSchema = z.object({
  title: z.string().trim().min(1),
  sections: z.array(z.object({
    name: z.string().trim().min(1),
    chords: z.array(z.string().trim().min(1)).min(1),
  })).min(1),
});
const defaultBaseUrl = "https://qwertypants.github.io/mychords/";
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const enharmonics = new Map([
  ["db", "c#"], ["d#", "eb"], ["gb", "f#"], ["g#", "ab"], ["a#", "bb"],
  ["cb", "b"], ["b#", "c"], ["fb", "e"], ["e#", "f"],
]);

function chordKey(symbol, normalizeChordSymbol) {
  const spelling = symbol.replace(/\s+/g, "").replaceAll("♯", "#").replaceAll("♭", "b")
    .replace(/^([A-Ga-g][#b]?)M(?=\d)/, "$1maj")
    .replace(/^([A-Ga-g][#b]?)M(?=\/|$)/, "$1")
    .replace("°", "dim");
  const canonicalNote = note => enharmonics.get(note) ?? note;
  return normalizeChordSymbol(spelling)
    .replace(/^[a-g][#b]?/, canonicalNote)
    .replace(/\/([a-g][#b]?)$/, (_, bass) => "/" + canonicalNote(bass));
}

function indexVoicings(catalog, extendedDefinition, normalizeChordSymbol) {
  const bySymbol = new Map();
  for (const voicing of catalog) {
    const [quality, bass] = voicing.suffix.split("/");
    const aliases = extendedDefinition(quality)?.aliases ?? [];
    const symbols = [voicing.label, voicing.root + voicing.suffix,
      ...aliases.map(alias => voicing.root + alias + (bass ? "/" + bass : ""))];
    for (const symbol of symbols) {
      const key = chordKey(symbol, normalizeChordSymbol);
      if (!bySymbol.has(key)) bySymbol.set(key, voicing.id);
    }
  }
  return bySymbol;
}

function content(song) {
  return [song.name, song.sections.map(section => [
    section.name, section.chords.map(chord => chord.voicingId),
  ])];
}

async function createLink(arrangement, baseUrl) {
  const vite = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: "custom",
  });
  try {
    const { catalog } = await vite.ssrLoadModule("/src/chords/catalog.ts");
    const { extendedDefinition, normalizeChordSymbol } = await vite.ssrLoadModule("/src/chords/extended.ts");
    const { createShareUrl, readSharedSong } = await vite.ssrLoadModule("/src/songs/share.ts");
    const bySymbol = indexVoicings(catalog, extendedDefinition, normalizeChordSymbol);
    const unresolved = [];
    const sections = arrangement.sections.map(({ name, chords }) => ({
      id: crypto.randomUUID(),
      name,
      chords: chords.map((symbol, index) => {
        const voicingId = bySymbol.get(chordKey(symbol, normalizeChordSymbol));
        if (!voicingId) unresolved.push(name + ", chord " + (index + 1) + " — " + symbol);
        return { id: crypto.randomUUID(), voicingId };
      }),
    }));
    if (unresolved.length) {
      throw new Error("MyChords has no exact voicing for:\n" + unresolved.join("\n"));
    }
    const song = {
      id: crypto.randomUUID(),
      name: arrangement.title,
      updatedAt: new Date().toISOString(),
      sections,
    };
    const link = createShareUrl(song, baseUrl);
    const decoded = readSharedSong(link);
    if (!decoded || JSON.stringify(content(decoded)) !== JSON.stringify(content(song))) {
      throw new Error("The link did not preserve the arrangement.");
    }
    return link;
  } finally {
    await vite.close();
  }
}

try {
  const { values } = parseArgs({ options: { "base-url": { type: "string", default: defaultBaseUrl } } });
  const url = new URL(values["base-url"]);
  if (!["https:", "http:"].includes(url.protocol)) throw new Error("Use an HTTP or HTTPS base URL.");
  const parsed = arrangementSchema.safeParse(JSON.parse(readFileSync(0, "utf8")));
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error));
  console.log(await createLink(parsed.data, url.href));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
