# Security notes

WhisperY is a personal project for private use. This page describes how it handles sensitive data and which weaknesses are known.

## What leaves the computer

- **Recordings** are sent to the selected transcription server, together with the model, the language and the custom dictionary. Silent recordings are not sent.
- Nothing else is sent: there is no telemetry, no account and no update check.

## What is stored locally

Everything is in `%APPDATA%\WhisperY` and is readable by any program running under the same Windows account.

- **API keys** are stored in plain text, in `.env` and in the app's local storage
- **History and recordings** are not encrypted
- **Debug logs**, when turned on, contain transcribed text and the first 8 characters of the API key

## Protections in place

- The windows use context isolation and have no Node.js access. They reach the main process only through the functions listed in `preload.js`.
- Plain `http://` is accepted only for private network addresses.

## Known weaknesses

- **A rejected custom URL falls back to OpenAI.** The recording and the custom API key are then sent to `api.openai.com` without a visible error.
- **The control panel runs with `webSecurity: false` and without a sandbox.** This is inherited from upstream and probably no longer needed: the dictation window sends the same kind of request without it. There is also no content security policy.
- **`.env` in the project folder is packed into builds.** Empty it before building an installer for someone else.
- **Helper programs may come from upstream.** Builds made by GitHub Actions, and local builds without a C compiler, use `windows-key-listener.exe` and `windows-fast-paste.exe` from the OpenWhispr releases. `nircmd.exe` always comes from nirsoft.net. Checksums are not verified.
- **Builds are not signed**, so Windows shows a warning during installation.
