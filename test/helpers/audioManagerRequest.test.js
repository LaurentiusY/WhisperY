const test = require("node:test");
const assert = require("node:assert/strict");
require("../support/rendererImports");

const API_KEY = "my-custom-key-123456";
const SPOKEN_TEXT = "the secret meeting is at noon";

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
async function transcribe(
  overrides,
  respond = () => jsonResponse({ text: SPOKEN_TEXT }),
  pageProtocol = "file:"
) {
  let credentials;
  const logs = [];
  const requests = [];
  const forms = [];
  globalThis.testSettings = settings(overrides);
  globalThis.window = {
    location: { protocol: pageProtocol },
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
    credentials = options.credentials;
    forms.push([...options.body].map(([key, value]) => [key, value?.name ?? value]));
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
    return { ...outcome, requests, credentials, form: forms[0], logs: JSON.stringify(logs) };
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

test("the packaged page uses the connection that was opened during the recording", async () => {
  assert.equal((await transcribe({})).credentials, "include");
});

test("the dev server's page does not need CORS headers for credentials", async () => {
  assert.equal((await transcribe({}, undefined, "http:")).credentials, "same-origin");
});

test("the OpenAI provider ignores a leftover custom URL", async () => {
  const { requests } = await transcribe({
    cloudTranscriptionProvider: "openai",
    cloudTranscriptionBaseUrl: "http://speech.example.com/v1",
  });

  assert.equal(requests[0].url, "https://api.openai.com/v1/audio/transcriptions");
  assert.equal(requests[0].headers.Authorization, "Bearer sk-openai-key-654321");
});

const DICTATION_SETTINGS = {
  preferredLanguage: "zh-CN",
  customDictionary: ["WhisperY", "premium plan"],
};

for (const provider of ["custom", "openai"]) {
  for (const model of ["gpt-4o-transcribe", "whisper-1", "any/model the-user types"]) {
    test(`sends "${model}" unchanged with language and prompt (${provider})`, async () => {
      const { form } = await transcribe({
        ...DICTATION_SETTINGS,
        cloudTranscriptionProvider: provider,
        cloudTranscriptionModel: model,
      });

      assert.deepEqual(form, [
        ["file", "audio.webm"],
        ["model", model],
        ["language", "zh"],
        ["prompt", "WhisperY, premium plan"],
      ]);
    });
  }
}

test("sends neither language nor prompt when none is set", async () => {
  const { form } = await transcribe({ cloudTranscriptionModel: "gpt-4o-transcribe" });

  assert.deepEqual(form, [
    ["file", "audio.webm"],
    ["model", "gpt-4o-transcribe"],
  ]);
});

test("cuts a long dictionary prompt between two words", async () => {
  const customDictionary = Array.from({ length: 100 }, (_, i) => `dictionary-word-${i}`);
  const { form } = await transcribe({ customDictionary });
  const prompt = new Map(form).get("prompt");

  assert.ok(prompt.length <= 900);
  assert.ok(customDictionary.includes(prompt.split(", ").at(-1)));
});

for (const model of ["gpt-transcribe", "gpt-transcribe-2026-07-28", "openai/gpt-transcribe"]) {
  test(`sends "${model}" with languages and keywords`, async () => {
    const { form } = await transcribe({ ...DICTATION_SETTINGS, cloudTranscriptionModel: model });

    assert.deepEqual(form, [
      ["file", "audio.webm"],
      ["model", model],
      ["languages[]", "zh-cn"],
      ["keywords[]", "WhisperY"],
      ["keywords[]", "premium plan"],
    ]);
  });
}

test("gpt-transcribe gets the region only for Chinese", async () => {
  const languageFor = async (preferredLanguage) => {
    const { form } = await transcribe({
      preferredLanguage,
      cloudTranscriptionModel: "gpt-transcribe",
    });
    return new Map(form).get("languages[]");
  };

  assert.equal(await languageFor("zh-TW"), "zh-tw");
  assert.equal(await languageFor("pt-BR"), "pt");
  assert.equal(await languageFor("de"), "de");
  assert.equal(await languageFor("auto"), undefined);
});

test("leaves out keywords that gpt-transcribe would reject the whole request for", async () => {
  const { form } = await transcribe({
    cloudTranscriptionModel: "gpt-transcribe",
    customDictionary: ["<b>", "a>b", "two\nlines", "two\rlines", "  ", " fine "],
  });

  assert.deepEqual(
    form.filter(([key]) => key === "keywords[]"),
    [["keywords[]", "fine"]]
  );
});

const LOG_CASES = {
  "a normal response": [{}, undefined],
  "a dictionary and gpt-transcribe": [
    { cloudTranscriptionModel: "gpt-transcribe", customDictionary: [SPOKEN_TEXT] },
    undefined,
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
