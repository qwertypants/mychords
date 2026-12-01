import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { ConfirmDialog } from "../ConfirmDialog";
import { MAX_BACKUP_BYTES, parseBackup } from "./backup";
import type { BackupImportResult } from "./backup";
import type { Library } from "./types";

export function BackupControls({ onExport, onImport }: {
  onExport: () => Promise<{ ok: true; data: string } | { ok: false; message: string }>;
  onImport: (library: Library, mode: "merge" | "replace") => Promise<BackupImportResult>;
}) {
  const count = (amount: number, item: string) => `${amount} ${item}${amount === 1 ? "" : "s"}`;
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ library: Library; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function exportFile() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await onExport();
      if (!result.ok) { setError(result.message); return; }
      const url = URL.createObjectURL(new Blob([result.data], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `mychords-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Backup downloaded.");
    } catch {
      setError("Could not download the backup. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setMessage("");
    setPreview(null);
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error("This backup is larger than 20 MiB.");
      const library = parseBackup(await file.text());
      setPreview({ library, name: file.name });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open this backup.");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  async function apply(mode: "merge" | "replace") {
    if (!preview) return;
    setBusy(true);
    setError("");
    const result = await onImport(preview.library, mode);
    setBusy(false);
    if (!result.ok) { setError(result.message); return; }
    setPreview(null);
    setMessage(mode === "merge"
      ? `Added ${count(result.addedSongs, "song")} and ${count(result.addedPlaylists, "playlist")}. Your library now has ${count(result.library.songs.length, "song")}.`
      : `Restored ${count(result.addedSongs, "song")} and ${count(result.addedPlaylists, "playlist")} from the backup.`);
  }

  return <section className="backup-controls" aria-labelledby="backup-heading">
    <div>
      <h2 id="backup-heading">Backup and restore</h2>
      <p>Move your saved songs and playlists between browsers with a JSON file.</p>
    </div>
    <div className="backup-actions">
      <button className="button secondary" disabled={busy} onClick={() => void exportFile()}><Download size={16} aria-hidden="true" /> Export backup</button>
      <button className="button secondary" disabled={busy} onClick={() => input.current?.click()}><Upload size={16} aria-hidden="true" /> Import backup</button>
      <input ref={input} className="sr-only" type="file" accept=".json,application/json" aria-label="Choose MyChords backup file"
        onChange={event => void chooseFile(event.target.files?.[0])} />
    </div>
    {message && <p role="status">{message}</p>}
    {error && !preview && <p role="alert">{error}</p>}
    {preview && <ConfirmDialog title="Import backup" busy={busy} onCancel={() => { setPreview(null); setError(""); }} actions={<>
      <button className="button primary" disabled={busy} onClick={() => void apply("merge")}>Merge with my library</button>
      <button className="button danger" disabled={busy} onClick={() => void apply("replace")}>Replace my library</button>
    </>}>
      <p><strong>{preview.name}</strong> contains {count(preview.library.songs.length, "song")} and {count(preview.library.playlists?.length ?? 0, "playlist")}.</p>
      <p>Merge keeps your existing library and adds new or changed copies. Replace removes the current saved library and restores this file.</p>
      {error && <p role="alert">{error}</p>}
    </ConfirmDialog>}
  </section>;
}
