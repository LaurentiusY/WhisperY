# Troubleshooting

WhisperY is used and tested on Windows. The macOS and Linux code comes from OpenWhispr and has not been tested in this fork.

If nothing here helps, turn on debug logging (see [DEBUG.md](DEBUG.md)) and repeat the problem.

## The hotkey does nothing

- Another program may already use it. If the default `Ctrl+Win` cannot be registered, WhisperY tries `F8`, `F9` and `Ctrl+Shift+Space`. The active hotkey is shown under Settings → Hotkeys.
- Hold-to-talk, `Ctrl+Win` and other hotkeys made only of modifier keys need `windows-key-listener.exe`. Antivirus software sometimes blocks it. Pick a normal combination such as `Ctrl+Shift+K` with tap mode to check whether this is the cause.
- If you run from source, check that `resources/bin/windows-key-listener.exe` exists. `npm run compile:winkeys` builds or downloads it.

## The microphone does not work

1. In Windows, open Settings → Privacy & security → Microphone and allow desktop apps to use it.
2. In WhisperY, check Settings → Preferences → Microphone. The built-in microphone is preferred by default, so turn that off to use a headset.
3. If the microphone is reported as in use, close other apps that may hold it.

## "No audio detected"

The recording was silent, so nothing was sent. Check the selected microphone and its input level in Windows.

## Transcription fails

Failed recordings stay in the history, where you can retry them.

| Message or symptom | Likely cause |
|--------------------|--------------|
| API key missing or invalid | The key is empty or wrong for the selected provider |
| Limit reached (429) | OpenAI rate limit or no remaining credit |
| No response after … seconds | The server is too slow or unreachable. The limit is 60 seconds plus the length of the recording |
| Invalid endpoint URL | The custom URL is empty, has no `https://` or `http://` in front, contains a user name or password, or is a public `http://` address. Nothing was sent |
| No text transcribed | The server answered with empty text. The recording may be too short or too quiet |

## The text is not pasted

- Check that auto-paste is on under Settings → Preferences.
- Windows does not let a normal app paste into a program that runs as administrator. Run WhisperY as administrator too, or turn on "keep in clipboard" and paste by hand.
- The text is always in the history, where you can copy it.

## The window does not appear

WhisperY keeps running in the system tray. Open the control panel from the tray icon, which may be hidden behind the `^` arrow.

## Development

| Problem | Fix |
|---------|-----|
| `npm install` refuses to run | Use Node.js 24 or newer |
| A long error about `usocket` during install | Harmless on Windows. It is an optional part of a Linux-only package |
| `better-sqlite3` fails to load | Run `npx electron-builder install-app-deps` |
| Port 5183 is in use | Set `VITE_DEV_SERVER_PORT` in the project `.env` |
| `electron-builder` cannot create a symbolic link while unpacking `winCodeSign` | Turn on Windows Developer Mode, or run the build as administrator |

## Starting over

Settings → System → Reset app data deletes the history, recordings, keys and settings. Restart the app afterwards. There is no undo.
