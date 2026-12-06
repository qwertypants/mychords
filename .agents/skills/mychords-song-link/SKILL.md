---
name: mychords-song-link
description: Create local MyChords share links for named songs or original guitar progressions based on a mood, genre, or scene. Use when someone asks to open a song or a new progression in MyChords.
---

# MyChords song links

If the request gives neither a song nor a musical direction, ask for a song title or a vibe. When the request is clear, go straight to the arrangement and link.

## Named songs

- Search the web for the requested song's chord chart. Prefer an artist, publisher, or other authoritative source for the requested version. Check the section order, chord symbols, and whether the chart uses capo-relative shapes. Ask which version they mean when plausible versions differ in ways that affect the link.
- Preserve the chart's section order, chord qualities, slash bass notes, and repeats. If the chart is unsectioned, use a descriptive heading or split it at clear musical boundaries. Include the chart source with the link and identify capo-relative chords when applicable. Leave lyrics and tabs out of the arrangement.
- If you can't verify a chart or MyChords lacks a required chord, explain the specific blocker and suggest another song with a supported chart. Continue with any other songs the user requested. Use one link per song.

## Original arrangements

Write an original title and a short, playable arrangement with named sections. Let the prompt guide the harmony and form. For instance, a silent-film chase might use minor-key motion, a diminished chord for tension, and a clear ending. Follow any requested key, difficulty, or chord constraints. If a chord is unavailable, revise your own arrangement while honoring those constraints. Preserve any chord the user explicitly requested and explain if it is unavailable.

Send the link with a compact section-by-section chord list. If the user asks for a revision, keep their previous choices where they still apply and generate a fresh link.

## Generate and verify

Run from the MyChords checkout with Node 26 and the repository dependencies installed via `npm ci`. Pass one JSON arrangement on stdin. Each chord is a symbol such as `Am`, `Bdim7`, or `C/G`.

```sh
node .agents/skills/mychords-song-link/scripts/create-link.mjs <<'JSON'
{"title":"Midnight Matinée","sections":[{"name":"Opening","chords":["Am","E7","Am","Dm"]},{"name":"Chase","chords":["Bdim7","Am","E7","Am"]},{"name":"Finale","chords":["Dm","Am","E7","Am"]}]}
JSON
```

The helper uses the same encoder and app-root route as MyChords' Share button and checks the result with the app's decoder. It prefers a responding MyChords dev or preview server on the local Vite ports (5173–5182 or 4173–4182). For a MyChords server on another port or under a subpath, pass `--base-url` with its URL. The helper checks that the candidate serves MyChords before using it. If none of the checked servers is available, it uses the public MyChords GitHub Pages site.

If the arrangement exceeds the app's link limit, ask which portion to share before shortening a requested chart.

When a browser is available, open the link in a fresh browser context and check the preview title, sections, and chord order against the arrangement. If you can only check the decoder, describe the verification accordingly. Present a clickable **Open in MyChords** link. If it points to localhost, identify it as a local link that works on the machine running the server. The user can save a copy from the preview.
