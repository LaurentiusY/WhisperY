# WhisperY

A personal dictation app for Windows. Press a hotkey, speak, press it again: your words are transcribed and pasted at your cursor.

Transcription runs on the OpenAI API or on any server that speaks the same protocol. WhisperY has no accounts, no AI agent and no built-in speech model.

## Features

- **Global hotkey**: works in any app, as tap-to-toggle or hold-to-talk
- **OpenAI or your own endpoint**: including a server on your own machine or network
- **Auto-paste**: at the cursor, with the previous clipboard content restored afterwards
- **History**: searchable, stored locally, with retry from the saved recording
- **Custom dictionary**: names and terms the model should recognise
- **About 60 spoken languages**, or automatic detection
- **Updates inside the app**: one click to download, one to restart
- **Interface in 10 languages**, with light and dark themes

## Quick start

Requires **Node.js 24 or newer**.

```bash
git clone https://github.com/LaurentiusY/WhisperY.git
cd WhisperY
npm install
npm run dev
```

The first launch asks for two things:

1. A transcription provider (OpenAI or Custom), its API key and a model
2. A hotkey, and whether to tap or hold it

The default hotkey on Windows is `Ctrl+Win`. Press `Esc` while recording to cancel.

## Settings

| Section | What is there |
|---------|---------------|
| Preferences | Theme, languages, sounds, clipboard, floating icon, startup, microphone, history limit |
| Hotkeys | Dictation hotkey, tap or hold |
| Speech-to-Text | Provider, API key, endpoint, model |
| System | Updates, debug logging, reset app data |

History keeps the 10 most recent entries by default. Older entries **and their recordings** are deleted permanently. Recordings are also deleted after 30 days.

## Using your own server

Choose **Custom** under Speech-to-Text and enter the base URL, for example `http://localhost:8000/v1`. WhisperY sends an OpenAI-style request to `<base URL>/audio/transcriptions`. The API key is optional.

Plain `http://` works only for private addresses: localhost, the usual LAN ranges and `.local` names. Any other server needs `https://`. If the URL is missing or not allowed, WhisperY shows an error and sends nothing.

## Where data is stored

In `%APPDATA%\WhisperY`:

| Item | Content |
|------|---------|
| `transcriptions.db` | History and dictionary |
| `audio\` | Recordings |
| `.env` | API keys, hotkey and startup settings, in plain text |
| `logs\` | Debug logs, only when debug logging is on |

Other settings live in the app's local storage in the same folder. `npm run dev` uses `%APPDATA%\WhisperY-development`, so it never touches your real data.

## Building and releasing

```bash
npm run build:win
```

This writes an unsigned installer, a portable version and a zip to `dist/`.

To release a version, set it in `package.json` and push a tag with the same number, such as `v1.2.0`. GitHub Actions builds the app and publishes the release. Installed copies then offer the update within four hours.

Only the installed version can update itself. The portable version and the zip link to the download page.

Version 1.0.3 and older were installed for all users and have no updater. Uninstall them once before installing a newer version. History and settings are kept.

## More documentation

- [TROUBLESHOOTING.md](TROUBLESHOOTING.md): common problems
- [DEBUG.md](DEBUG.md): debug logs
- [SECURITY.md](SECURITY.md): how keys and recordings are handled
- [CLAUDE.md](CLAUDE.md): code structure and conventions

## Credits

WhisperY is a personal fork of [OpenWhispr](https://github.com/OpenWhispr/openwhispr), reduced to the core dictation pipeline. MIT licensed, like the original.
