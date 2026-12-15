# WhisperY: notes for AI assistants

WhisperY is a private-use Windows dictation app built with Electron. It was forked from OpenWhispr 1.6.11 and reduced to one job: hotkey → record → send to a transcription API → paste → keep in history.

Upstream features such as local models, AI agents, notes, meetings, calendar, accounts, sync, macOS and Linux have been removed. Do not bring them back or assume that they exist. `README.md` covers features and data locations, `SECURITY.md` the known weaknesses.

## Commands

| Command | Purpose |
|---------|---------|
| `npm install` | Needs Node 24+ (enforced). Update the lockfile with Node 24, which CI uses |
| `npm run dev` | Vite dev server on port 5183 plus Electron |
| `npm test` | Unit tests (`node:test`). They need no `node_modules` and no Electron |
| `npm run typecheck`, `npm run lint`, `npm run i18n:check` | Static checks |
| `npm run build:renderer` | Build only the React part into `src/dist` |
| `npm run build:win` | Installer, portable version and zip in `dist/` |

Run the tests, type check, lint and i18n check before committing. CI runs none of them: `release.yml` only builds **and publishes to all installed copies**, when a `v*.*.*` tag is pushed.

## Architecture

There are two windows. Both load the same React bundle, and `src/AppRouter.jsx` picks the view from the URL:

- **Dictation overlay** (`src/App.jsx`): small, transparent, always on top. It records and transcribes.
- **Control panel** (`?panel=true`, `src/components/ControlPanel.tsx`): history, dictionary, search, settings and onboarding. It is not created when "start minimized" is on, so never rely on it being there.

The main process (`main.js`, `src/helpers/`, CommonJS) owns the windows, hotkeys, clipboard, database and files. The renderer reaches it only through `window.electronAPI`, defined in `preload.js` and typed in `src/types/electron.ts`.

### Dictation flow

1. `hotkeyManager.js` or `windowsKeyManager.js` detects the hotkey, and `windowManager.js` sends `toggle-dictation`, `start-dictation` or `stop-dictation` to the overlay.
2. `src/hooks/useAudioRecording.js` drives `src/helpers/audioManager.js`, which records WebM with `MediaRecorder`. **`audioManager.js` runs in the renderer**, despite being in `helpers/`. So do `transcriptionClient.js` (sends), `transcriptionSaver.js` (saves), `localSpeechGate.js`, `speechGateMonitor.js` and `transcriptionDeadline.js`.
3. `localSpeechGate.js` skips recordings that are silent.
4. `transcriptionClient.js` sends the audio straight from the renderer with `fetch` to `<base>/audio/transcriptions`. `src/utils/transcriptionRequest.ts` builds the body: language and dictionary go in as `language` and `prompt`, for `gpt-transcribe` as `languages[]` and `keywords[]`. The dictionary is cut at 900 characters. The model name is the user's and must be sent unchanged. Packaged pages send it with `credentials: "include"`, because Chromium would not use the connection that was opened during the recording otherwise.
5. The text is pasted by `clipboard.js` in the main process. It uses `windows-paste-helper.exe`, which runs as long as the app (`windowsPasteHelper.js`). PowerShell is tried only if no key was pressed, so that nothing is pasted twice. The same program keeps the Windows audio engine ready. Without that, a recording after a few seconds without sound would start half a second late.
6. Text and audio are saved, and the history is pruned to `historyDisplayLimit` (default 10). Failed runs are saved too, so that they can be retried.

Cancel and timeout both go through one `AbortController` per run. Retry runs in the control panel with its own `AudioManager` (`src/utils/retryTranscription.ts`).

### Updates

`updateManager.js` holds the state of an update in the main process and sends it to the control panel (`src/components/updates/`). `updaterLoader.js` connects it to `electron-updater`, which reads `latest.yml` from the newest public GitHub release. Nothing is downloaded or installed without a click, and the app does not restart during a dictation. Only copies installed with the Windows installer can update: the portable version, the zip and development runs cannot.

The installer must stay one-click and per-user, and the `appId` must not change. Otherwise updates need administrator rights or install a second copy.

### Hotkeys on Windows

The default is `Control+Super`. Tap mode with a normal combination uses Electron's `globalShortcut`. Hold mode, modifier-only hotkeys and right-side modifiers need the native `windows-key-listener.exe`.

## Where things are

| Path | Content |
|------|---------|
| `main.js` | Startup, channels (development, staging, production), Windows key handling |
| `src/helpers/ipc/` | Almost all IPC handlers, by subject. `ipcHandlers.js` registers them. A few are in `main.js` |
| `src/helpers/hotkeyFormat.js` | What a hotkey needs: Electron's `globalShortcut` or the native listener |
| `src/helpers/database.js` | SQLite through `node:sqlite`: `transcriptions` and `custom_dictionary` |
| `src/helpers/audioStorage.js` | Recordings as files. Deleted after 30 days |
| `src/helpers/environment.js` | Reads and writes the `.env` in userData |
| `src/stores/settingsStore.ts` | All settings (Zustand, saved to localStorage) |
| `src/stores/transcriptionStore.ts` | History list in the renderer |
| `src/components/settings/` | One file per settings section. `SettingsPage.tsx` picks the section |
| `src/components/TranscriptionModelPicker.tsx` | Providers and models |
| `src/locales/<lang>/translation.json` | UI texts in 10 languages |
| `resources/*.c` | Native helpers, built by `scripts/build-*.js` into `resources/bin/` |
| `test/helpers/` | Tests |

## Rules that are easy to break

**IPC.** A new channel needs a handler, an entry in `preload.js` and a type in `src/types/electron.ts`. `ipcContract.test.js` fails if the preload and handlers do not match.

**Settings.** The store in localStorage is the main copy. Settings that the main process needs before a window exists are also written to `.env`: they go through `environment.js` and must be in `PERSISTED_KEYS`. `.env` lines that are not in that list are kept as they are.

**UI texts.** Every text uses `t("...")` and needs a key in all 10 locale files. Tests check that every literal key exists. Keys built at run time are not checked. Main process texts use `i18nMain` with the same files. Do not translate WhisperY, OpenAI or model names.

**Database.** The app runs against the user's existing database. Only add to the schema, in the existing "add column, ignore duplicates" style. Old databases still contain unused upstream tables. Leave them alone.

**User data.** Development uses `%APPDATA%\WhisperY-development` and a separate database file. Never start a packaged build just to test something: it opens the real data in `%APPDATA%\WhisperY`. For automated runs, start Electron with a main script that sets `appData` and `userData` to a temporary folder before it loads `main.js`.

**Custom endpoints.** `src/utils/transcriptionEndpoint.ts` throws `ENDPOINT_INVALID` for an unusable URL. Never fall back to another server: that would send the recording and the custom key to a place the user did not choose. With `npm run dev` the page comes from `http://127.0.0.1:5183`, so a custom server must send CORS headers there. Builds load from `file://` and do not need them.

**Recording quality.** Recordings are unprocessed stereo with the browser's bit rate, about 128 kbps. Do not reduce this to make uploads smaller or faster. `audioManagerRecording.test.js` checks it.

**Secrets.** Never log API keys or transcribed text, not even parts of them. The settings page promises this, and `audioManagerRequest.test.js` checks it for transcription requests. Keep `.env` out of `electron-builder.json`.

## Leftover upstream names

These are deliberate. Renaming them needs a migration or changes outside this repository:

- The variables `OPENWHISPR_LOG_LEVEL`, `OPENWHISPR_CHANNEL` and `OPENWHISPR_DEV_SERVER_PORT`
- `scripts/download-windows-key-listener.js`, which fetches a prebuilt helper from the OpenWhispr releases. Only local builds without a C compiler use it, **so there, changes to `resources/windows-key-listener.c` have no effect**. In CI, `scripts/lib/windows-helper-build.js` compiles the helpers or stops the build.

The app runs only on Windows. The macOS and Linux code of OpenWhispr was removed, so there are no platform checks in the app.

## Conventions

- New components in TypeScript, main process helpers in CommonJS JavaScript
- UI primitives are in `src/components/ui`, in shadcn style on Radix and Tailwind CSS 4
- Log with `debugLogger` (main) or `src/utils/logger.ts` (renderer), with a scope as the last argument
- Put pure logic into small modules so that it can be tested without Electron
- Commit messages: `<type>: <description>` with feat, fix, refactor, docs, test, chore, perf or ci
- The working copy uses CRLF. Run Prettier checks with `--end-of-line auto`
- Add user-visible changes to the `[Unreleased]` section of `CHANGELOG.md`
