# Developing MyChords

[README](../README.md) · [Player guide](guide.md) · [Previous verification results](verification.md)

MyChords is a static React and TypeScript app built with Vite. The app bundles its catalog, fonts and instrument samples. Local development needs no API key or backend.

## Run locally

Use Node.js 22.12+ and npm. The Pages workflow uses Node 26.

```sh
npm ci
npm run dev
```

Open the **Local** URL printed by Vite. To preview on a phone connected to the same Wi-Fi, run `npm run dev -- --host 0.0.0.0` and use the **Network** URL. A different hostname, protocol or port gives you a separate browser library.

For installation and offline checks, use a production build on localhost or HTTPS. The development server disables service workers, and a plain HTTP network address won’t exercise offline caching.

```sh
npm run build
npm run preview
```

## Where things live

| Area | Responsibility |
| --- | --- |
| [Songs](../src/songs/) | Song editor, drag and drop, playlists, IndexedDB, backups, routing and share links |
| [Chords](../src/chords/) | Search, filters, diagrams, guitar fingerings, piano voicings and note spelling |
| [Audio](../src/audio/) | Sample loading, note scheduling, strum speed and cancellation |
| [Styles](../src/styles/) and [theme](../public/theme.css) | Responsive layouts, focus, motion and system colors |
| [PWA](../src/pwa/), [Vite config](../vite.config.ts) and [update worker](../public/update-worker.js) | Installation, offline assets and deferred updates |

## Storage and sharing

The browser stores songs and playlists in IndexedDB. Older localStorage libraries migrate automatically. Keep unreadable data available for recovery and preserve the current draft when a write fails.

- **Local routes** such as `/songs/<id>` and `/mychords/songs/<id>` refer to songs in that browser’s library.
- **Portable links** carry a song in `?song=` or a compressed playlist in `?playlist=`. Preview before saving. Import songs and membership together, reusing exact matches.
- **Backups** use JSON. Import checks the file before offering merge or replacement. The file size limit is 20 MiB.

Keep occurrence IDs distinct when a chord repeats. A move between sections preserves the occurrence and its voicing. Instrument changes keep the chosen guitar and piano versions of each chord.

## Catalog and audio

The [coverage report](catalog-coverage.json) records 5,298 audited guitar fingerings, 12 roots and 90 suffixes through fret 22. The catalog covers standard EADGBE tuning. Availability varies by root and position.

Edit the [source data](../vendor/chords/) or [extended definitions](extended-chords.md) and regenerate the catalog. Preserve existing voicing IDs so saved songs and shared links still resolve.

```sh
npm run catalog:import
npm run catalog:audit
```

The importer normalizes relative frets, checks sounding notes and adds octave variants only for closed shapes. Supplemental shapes include movable barre chords. The [reviewed exclusions](../vendor/chords/reviewed-rejections.json) document 110 rejected source records. The upstream `alt` triads appear as major flat-five chords.

The app includes [nine guitar samples](../public/audio/manifest.json) and [thirteen piano samples](../public/audio/piano-manifest.json). Run `npm run audio:import` only to refresh the pinned guitar samples. It requires network access. See [third-party notices](../THIRD_PARTY_NOTICES.md) for sources and licenses.

## Verify changes

```sh
npm run lint
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
npm run test:pwa
```

If Vitest discovers browser specs in ignored local artifacts, run `npm test -- src` to isolate source tests. For a focused browser run, use a command such as `npm run test:e2e -- e2e/playlists.spec.ts`. Run the catalog audit after any catalog change.

The PWA suite serves production files at both `/` and `/mychords/`. It exercises installation, routing, offline playback, updates, failed downloads and saved data. Keep samples available offline even if the user hasn’t played them before. Run `npm run pwa:icons` after changing the favicon.

## Publish with GitHub Pages

Use **GitHub Actions** as the Pages source in repository settings. The [Pages workflow](../.github/workflows/pages.yml) runs on pushes to `main` or a manual dispatch on that branch. It runs lint, tests, the catalog audit and desktop Chromium PWA checks before uploading `dist/`.

The build uses relative asset paths. The bundled catalog can trigger Vite’s chunk-size advisory. After deployment, verify the [live site](https://qwertypants.github.io/mychords/) against the workflow’s artifact hashes. The app serves credits at `credits.html`.

The README video, poster and guide screenshots live outside the production build. They do not increase the offline download.
