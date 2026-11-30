# MyChords

MyChords is a mobile-first, local-first guitar chord notebook built with React, TypeScript, and Vite. It runs as a static PWA with a bundled chord catalog, fonts, and guitar samples. The browser owns the song library.

## Local development

- Use `npm ci` to install from the lockfile. The Pages workflow uses Node 26.
- Run `npm run dev` for local development. For a same-network phone preview, use `npm run dev -- --host 0.0.0.0` and open the Network URL. Each origin has its own song library.
- Run `npm run build` for TypeScript checks and the production build in `dist/`. Use `npm run preview` to serve it locally. The dev server disables service workers. Test installation and offline behavior on HTTPS or localhost.

## Project conventions

- `src/songs/` owns editing, storage, routing, and sharing. Preserve autosave for edits, retain drafts after failed writes, and preserve unreadable data for recovery. Shared song and playlist links open previews; save only after an explicit action, and import songs and playlist membership atomically. Reuse exact matching songs. Keep `/songs/<id>` stable within the local library and `?song=` and `?playlist=` snapshots portable across browsers. Repeated chords have distinct occurrence IDs. Moving a chord between sections preserves its occurrence ID and voicing.
- `src/chords/` owns search, diagrams, and pitch calculations. Keep diagrams, note labels, and playback aligned with the exact selected fingering in standard EADGBE tuning. Keep suggestions optional and preserve picker selections across views. When changing the picker, check compact phone widths with both short and long result lists.
- `scripts/import-chords.mjs` generates `src/chords/voicings.json` from the source in `vendor/chords/` and the extended chord definitions. Change the inputs and regenerate with `npm run catalog:import`. Keep existing voicing IDs resolvable for saved songs and shared links. Preserve explicitly requested chord tones and label omissions per [the extended chord policy](docs/extended-chords.md).
- `src/audio/` owns the sampled guitar preview. Keep playback responsive to a tap. Stop must cancel pending loads as well as active playback. Sample provenance is in [third-party notices](THIRD_PARTY_NOTICES.md).
- `src/styles/` and `public/theme.css` own the layout and theme. Check light and dark system settings, keyboard focus, reduced motion, and touch interaction when changing the UI.
- `vite.config.ts`, `src/pwa/`, and `public/update-worker.js` own offline installation and updates. Keep routes, manifest scope, and asset URLs working at both `/` and `/mychords/`. Keep the full app and samples available offline after installation. Let users defer updates, protect unsaved drafts, and scope cache cleanup to MyChords.

## Verification and releases

- Use `npm run lint`, `npm test`, and `npm run build` for code changes. If Vitest discovers specs in ignored local artifacts, use `npm test -- src` to isolate source tests. Run `npm run catalog:audit` for catalog changes.
- Install browser engines with `npx playwright install chromium webkit`. Use `npm run test:e2e -- e2e/<feature>.spec.ts` for a focused browser check. Use `npm run test:pwa` for production routing, offline behavior, or update changes. Report browser emulation, measured audio output, and physical-device or listening checks separately.
- Preserve unrelated staged and working-tree changes. Stage explicit paths when committing. Push or open a pull request only when asked. When asked to deploy, use [the Pages workflow](.github/workflows/pages.yml) on `main` and verify the live artifact for the exact commit.
