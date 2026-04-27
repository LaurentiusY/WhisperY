# WhisperY

A personal desktop dictation app for Windows. Press a hotkey, speak, release — your words are transcribed and pasted wherever your cursor is.

Powered by any OpenAI-compatible transcription API (OpenAI Whisper, local endpoints, etc.). No local model downloads, no AI agent, no accounts — just hotkey → voice → text.

---

## Features

- **Global hotkey dictation** — tap-to-talk or push-to-talk, works in any app
- **OpenAI-compatible API** — point it at `api.openai.com/v1` or any compatible endpoint
- **Auto-paste** — transcribed text is pasted directly at your cursor
- **Transcription history** — browse and search past recordings locally via SQLite
- **Custom dictionary** — hint words and names to the transcription model
- **Language selection** — 58 languages or auto-detect
- **Dark / light theme**

## Quick start

```bash
git clone https://github.com/LaurentiusY/WhisperY.git
cd WhisperY
npm install
npm run dev
```

Requires **Node.js 24+**.

On first launch, the onboarding wizard will ask for:
1. Your transcription API base URL (e.g. `https://api.openai.com/v1`)
2. Your API key
3. The model name (e.g. `whisper-1`)
4. Your preferred hotkey

## Building

```bash
# Windows installer + portable zip
npm run build:win
```

The output goes to `dist/`. Unsigned builds work without any code-signing certificate.

## Configuration

All settings are in the app's Settings page. Key fields:

| Setting | Description |
|---------|-------------|
| API Base URL | Any OpenAI-compatible endpoint |
| API Key | Your API key for that endpoint |
| Model | Transcription model name (e.g. `whisper-1`) |
| Language | Target language or auto-detect |
| Hotkey | Global hotkey to start/stop recording |
| Custom Dictionary | Words/names to bias the model toward |

## Releasing

Push a version tag to trigger the CI build:

```bash
git tag v1.0.1
git push origin v1.0.1
```

GitHub Actions builds the Windows installer and uploads it to a draft release.

## Credits

WhisperY is a personal fork of [OpenWhispr](https://github.com/OpenWhispr/openwhispr), stripped down to the core dictation pipeline. Original project by the OpenWhispr team, MIT licensed.

## License

MIT
