# Security notes

WhisperY is a personal project for private use. This page describes how it handles sensitive data and which weaknesses are known.

## What leaves the computer

- **Recordings** are sent to the selected transcription server, together with the model, the language and the custom dictionary. Silent recordings are not sent.
- Nothing else is sent: there is no telemetry, no account and no update check.

## What is stored locally

Everything is in `%APPDATA%\WhisperY` and is readable by any program running under the same Windows account.

- **API keys** are stored in plain text, in `.env` and in the app's local storage
- **History and recordings** are not encrypted
- **Debug logs**, when turned on, contain no API keys and no transcribed text. They do contain the server address and error messages from the server

## Protections in place

- The windows use context isolation and have no Node.js access. They reach the main process only through the functions listed in `preload.js`.
- Plain `http://` is accepted only for private network addresses. With any other custom URL, nothing is sent.
- The API key, and anything that looks like a masked key, is removed from server error messages before they are stored or logged.
- The `.env` file in the project folder is not packed into builds.

## Known weaknesses

- **The control panel runs with `webSecurity: false` and without a sandbox.** This is inherited from upstream and probably no longer needed: the dictation window sends the same kind of request without it. There is also no content security policy.
- **Helper programs may come from upstream.** Builds made by GitHub Actions, and local builds without a C compiler, use `windows-key-listener.exe` and `windows-fast-paste.exe` from the OpenWhispr releases. `nircmd.exe` always comes from nirsoft.net. Checksums are not verified.
- **Builds are not signed**, so Windows shows a warning during installation.
