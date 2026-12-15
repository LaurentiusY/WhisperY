# Debug logging

Debug logging is off by default.

> Logs contain no API keys and no transcribed text, but they do contain the server address and error messages from the server.
>
> **Logs written by version 1.0.3 or older** contain the transcribed text and the first 8 characters of the API key. Delete them before sharing the folder.

## Turning it on

Use Settings → System → Debug mode. It takes effect at once and stays on after a restart.

If the app does not start properly, use one of these instead:

- Start it with `WhisperY.exe --log-level=debug`. This applies to that run only.
- Add `OPENWHISPR_LOG_LEVEL=debug` to `%APPDATA%\WhisperY\.env` and restart. The variable still has its upstream name.

Valid levels are `trace`, `debug`, `info`, `warn`, `error` and `fatal`.

## Where the logs are

`%APPDATA%\WhisperY\logs\debug-<time>.log`, one file per run. When running from source, look in `%APPDATA%\WhisperY-development\logs`. Old logs are not deleted automatically.

## What to look for

| Scope or prefix | Covers |
|-----------------|--------|
| `[audio]` | Microphone choice, recording start and stop, silence check |
| `[transcription]` | Endpoint, model, request and response |
| `[performance]` | Duration of each run, cancelled runs |
| `[audio-storage]` | Saving and deleting recordings |
| `[database]` | History and dictionary |
| `[settings]` | Settings that could not be saved or synchronised |
| `[HotkeyManager]`, `[Push-to-Talk]` | Hotkey registration and the native key listener |

Useful messages:

- `Speech gate skipped transcription`: the recording was silent, so no request was made
- `Making transcription API request`: the address and model that are used
- `Transcription API error response`: the server's own error text
