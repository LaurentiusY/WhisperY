const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { fileURLToPath, pathToFileURL } = require("node:url");

const API_KEY = "my-custom-key-123456";
const SPOKEN_TEXT = "the secret meeting is at noon";
const SETTINGS_STUB =
  "data:text/javascript,export const getSettings = () => globalThis.testSettings;";

// The renderer code is bundled by Vite, so its imports have no file extensions
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith("stores/settingsStore")) {
      return { url: SETTINGS_STUB, shortCircuit: true };
    }
    if (specifier.startsWith(".") && !path.extname(specifier) && context.parentURL) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      const file = [".ts", ".js"].map((ext) => base + ext).find(fs.existsSync);
      if (file) return nextResolve(pathToFileURL(file).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const settings = (overrides) => ({
  cloudTranscriptionProvider: "custom",
  cloudTranscriptionModel: "whisper-1",
  cloudTranscriptionBaseUrl: "https://speech.example.com/v1",
  customTranscriptionApiKey: API_KEY,
  openaiApiKey: "sk-openai-key-654321",
  preferredLanguage: "auto",
  customDictionary: [],
  ...overrides,
});

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Sends one recording and returns what was requested, logged, returned and thrown. */
async function transcribe(overrides, respond = () => jsonResponse({ text: SPOKEN_TEXT })) {
  const logs = [];
  const requests = [];
  globalThis.testSettings = settings(overrides);
  globalThis.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    electronAPI: {
      getLogLevel: async () => "trace",
      log: async (entry) => logs.push(entry),
    },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, headers: options.headers });
    return respond();
  };

  try {
    const { default: AudioManager } = await import("../../src/helpers/audioManager.js");
    const manager = new AudioManager();
    const outcome = await manager
      .processWithOpenAIAPI(new Blob(["audio"], { type: "audio/webm" }), { durationSeconds: 1 })
      .then(
        (result) => ({ result }),
        (error) => ({ error })
      );
    await new Promise((resolve) => setImmediate(resolve));
    return { ...outcome, requests, logs: JSON.stringify(logs) };
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.testSettings;
  }
}

const REJECTED_URLS = [
  "",
  "   ",
  "not a url",
  "speech.example.com/v1",
  "http://speech.example.com/v1",
  "http://10.example.com/v1",
  "http://127.0.0.1.example.com/v1",
  "http://192.168.example.com/v1",
  "https://user:password@speech.example.com/v1",
];

for (const url of REJECTED_URLS) {
  test(`sends nothing when the custom endpoint is "${url}"`, async () => {
    const { error, requests } = await transcribe({ cloudTranscriptionBaseUrl: url });

    assert.deepEqual(requests, []);
    assert.equal(error?.code, "ENDPOINT_INVALID");
  });
}

const ACCEPTED_URLS = {
  "https://speech.example.com/v1": "https://speech.example.com/v1",
  "https://speech.example.com/v1/audio/transcriptions/": "https://speech.example.com/v1",
  " https://speech.example.com/v1/audio/transcriptions ": "https://speech.example.com/v1",
  "http://192.168.1.20:8000/v1": "http://192.168.1.20:8000/v1",
  "http://localhost:8000/v1/": "http://localhost:8000/v1",
  "http://[::1]:8000/v1": "http://[::1]:8000/v1",
  "http://nas.local/v1": "http://nas.local/v1",
};

for (const [url, base] of Object.entries(ACCEPTED_URLS)) {
  test(`uses the custom endpoint "${url}"`, async () => {
    const { result, requests } = await transcribe({ cloudTranscriptionBaseUrl: url });

    assert.equal(result?.text, SPOKEN_TEXT);
    assert.deepEqual(requests, [
      { url: `${base}/audio/transcriptions`, headers: { Authorization: `Bearer ${API_KEY}` } },
    ]);
  });
}

test("the OpenAI provider ignores a leftover custom URL", async () => {
  const { requests } = await transcribe({
    cloudTranscriptionProvider: "openai",
    cloudTranscriptionBaseUrl: "http://speech.example.com/v1",
  });

  assert.equal(requests[0].url, "https://api.openai.com/v1/audio/transcriptions");
  assert.equal(requests[0].headers.Authorization, "Bearer sk-openai-key-654321");
});

const streamResponse = () =>
  new Response(
    `data: ${JSON.stringify({ type: "transcript.text.done", text: SPOKEN_TEXT })}\n\ndata: [DONE]\n\n`,
    { headers: { "content-type": "text/event-stream" } }
  );

const LOG_CASES = {
  "a normal response": [{}, undefined],
  "a streamed response": [
    { cloudTranscriptionProvider: "openai", cloudTranscriptionModel: "gpt-4o-transcribe" },
    streamResponse,
  ],
  "an unreadable response": [{}, () => new Response(`<p>${SPOKEN_TEXT}</p>`)],
  "an error that repeats the key": [
    {},
    () =>
      jsonResponse(
        { error: `Incorrect API key provided: ${API_KEY}, sk-ab***4321, my-cust***3456` },
        401
      ),
  ],
};

for (const [name, [overrides, respond]] of Object.entries(LOG_CASES)) {
  test(`logs neither keys nor spoken text for ${name}`, async () => {
    const { logs, error } = await transcribe(overrides, respond);

    assert.ok(logs.length > 100, "expected debug logs");
    for (const secret of [SPOKEN_TEXT, API_KEY.slice(0, 7), "sk-"]) {
      assert.ok(!logs.includes(secret), `logs contain "${secret}"`);
      assert.ok(!error?.message.includes(secret), `error contains "${secret}"`);
    }
  });
}
