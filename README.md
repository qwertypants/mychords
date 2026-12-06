# MyChords

A mobile-first guitar and piano chord notebook. Browse guitar fingerings and piano voicings, hear sampled playback, arrange chords into sections, and save songs in your browser. The instrument switch applies throughout the app, and each chord can retain a different voicing on each instrument.

## Run locally

Use Node.js 22.12+ and npm. Development was verified with Node 26.7.0 and npm 11.19.0.

```sh
npm ci
npm run dev -- --host 0.0.0.0
```

Open the Local URL printed by Vite. For a phone on the same Wi-Fi, open its Network URL. Browser storage is separate for each origin: localhost and a LAN address have separate libraries.

## Use the notebook

1. Choose **New song**, name it, and open **Add chord** in a section.
2. Choose a root, chord type and neck region. **Hear** previews the exact shape; **Add** inserts it into the active section. Close the library to see your song.
3. Drag a chord's handle to reorder it, or use its earlier/later arrows. The same voicing can appear several times.
4. Add and name sections such as Verse and Chorus. Use the play button beside a section or **Play song** to hear a simple sequence. **Stop** cancels playback, including a pending sample load.
5. Add the first chord to save the song. MyChords autosaves later edits in IndexedDB. Reopen songs from **My songs**. Existing libraries migrate automatically on first launch after the update.

Playback is a reference preview: one acoustic strum per chord at fixed spacing. There are no tempo, beat-count or strumming-pattern controls.

## Chord coverage

The bundled catalog contains 4,968 audited fingerings, 12 chromatic roots and 82 source suffixes, with positions through fret 22 in standard EADGBE tuning. It includes major, minor, power, suspended, diminished, augmented, added, seventh, extended, altered and slash chords. Different suffixes have different availability across roots and positions; this is not every theoretical chord or possible fingering.

The source dataset, notices and reviewed exclusions are in `vendor/chords/`. The importer normalizes relative source frets, verifies sounding notes, adds octave variants only for closed shapes, and supplements major/minor regional coverage with standard movable barre forms. It excludes 110 source records with incomplete fingerings, inconsistent tones or missing defining tones. The upstream `alt` triads are displayed as major flat-five rather than altered-dominant sevenths.

```sh
npm run catalog:import
npm run catalog:audit
npm run audio:import
```

Chord imports are reproducible from the checked-in source. Audio imports download nine pinned acoustic samples; there is no runtime third-party lookup. Changes to catalog exclusions require review against `vendor/chords/reviewed-rejections.json`. Counts and source hashes are in `docs/catalog-coverage.json` and `public/audio/manifest.json`.

## Saving and privacy

Songs and playlists use IndexedDB in this browser. Older `localStorage` libraries migrate automatically. There is no account, server database or synchronization. Clearing browser data removes songs. A private browsing session may discard them when closed. Keep important ideas elsewhere too.

Each saved song opens at `/songs/<id>` (or `/mychords/songs/<id>` on GitHub Pages). These ID links work only where that browser has the song. Use Share in the song editor, or beside a selected playlist, to copy a portable snapshot link for another browser or device. Playlist links include all their songs in order.

Shared links open a preview without saving anything. Choose **Save to My Songs**, **Save to playlist** (existing or new), or **Add playlist**. Saving to a playlist also saves the song in My Songs. Exact matching songs are reused; changed versions are saved separately. Imports are independent snapshots, so later sender edits do not update your copy. Playlist links are compressed and limited to 8,000 characters; an oversized playlist shows an error instead of sharing an incomplete copy.

A damaged or unsupported saved library is preserved, with options to download its raw contents, retry, or explicitly replace it. Failed writes keep the draft in memory and mark it unsaved. Unsaved navigation offers Save, Discard and Cancel.

This version uses standard six-string tuning, no capo or alternate tunings.

## Install and use offline

Open the production site online and wait for **Ready offline**. MyChords downloads the complete app, catalog, fonts, credits and all guitar and piano samples, including sounds you have not played yet. After that, you can reopen the app, browse chords, preview sound and save songs without a connection. The browser must retain its site storage.

Choose **Install MyChords** when offered by your browser. On iPhone or iPad, the button explains how to use Safari’s **Share → Add to Home Screen**. Installation is optional; offline use also works in a browser tab. Browser and installed-app song storage may be separate on some platforms.

Updates download in the background. When **Update ready** appears, save your work, close every MyChords window or tab, then reopen. Updates never force a reload. If a download fails, the previous installed release stays available.

Service workers require HTTPS or localhost. They are disabled in the development server. For local PWA checks, run `npm run build` and `npm run preview`; a plain HTTP LAN URL cannot verify phone installation or offline caching. Regenerate the checked-in icons with `npm run pwa:icons` after changing the favicon.

## Verification and production build

```sh
npm test
npm run lint
npm run catalog:audit
npx playwright install chromium webkit
npm run test:e2e
npm run test:pwa
npm run build
npm run preview
```

The build uses relative asset paths and can be hosted under `/mychords/`. Vite reports a chunk-size advisory for the bundled catalog and app. Samples are downloaded into the offline cache on the first production visit and decoded only when sound is requested.

`test:pwa` builds production files and serves them at both `/` and `/mychords/`. It verifies complete offline use, first-use audio output, manifest installation requirements, safe updates, failed downloads, and preservation of saved songs and unrelated caches. The local test server exposes release controls solely for testing; it is not shipped in `dist/`. CI runs the Chromium desktop PWA suite before publishing the artifact.

To publish, set the source to **GitHub Actions** under the repository's **Settings → Pages**. The Pages workflow runs on pushes to `main` and can also be run manually from `main` in the Actions tab. After the first successful deployment, the site will be available at [qwertypants.github.io/mychords/](https://qwertypants.github.io/mychords/).

See [verification notes](docs/verification.md) for actual checks and remaining physical-device/listening checks. The application exposes credits at `/credits.html`; complete notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
