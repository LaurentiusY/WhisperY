const test = require("node:test");
const assert = require("node:assert/strict");

const loadModule = () => import("../../src/utils/retryTranscription.ts");

test("re-transcribes the stored audio and saves the new text", async () => {
  const { retryTranscription } = await loadModule();
  const transcription = { id: 7, text: "hello", status: "completed" };
  const saved = [];
  let sentBlob = null;

  const result = await retryTranscription(7, {
    getAudioBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    transcribe: async (blob) => {
      sentBlob = blob;
      return { text: "hello", rawText: " hello " };
    },
    saveText: async (...args) => {
      saved.push(args);
      return { success: true, transcription };
    },
  });

  assert.equal(result, transcription);
  assert.equal(sentBlob.size, 3);
  assert.equal(sentBlob.type, "audio/webm");
  assert.deepEqual(saved, [[7, "hello", " hello "]]);
});

test("fails without calling the API when the audio file is gone", async () => {
  const { retryTranscription } = await loadModule();

  await assert.rejects(
    retryTranscription(7, {
      getAudioBuffer: async () => null,
      transcribe: async () => assert.fail("should not transcribe"),
      saveText: async () => assert.fail("should not save"),
    }),
    /Audio file not found/
  );
});

test("keeps the existing text when transcription fails", async () => {
  const { retryTranscription } = await loadModule();

  await assert.rejects(
    retryTranscription(7, {
      getAudioBuffer: async () => new ArrayBuffer(1),
      transcribe: async () => {
        throw new Error("API Error: 401");
      },
      saveText: async () => assert.fail("should not save"),
    }),
    /API Error: 401/
  );
});

test("reports a failed save", async () => {
  const { retryTranscription } = await loadModule();

  await assert.rejects(
    retryTranscription(7, {
      getAudioBuffer: async () => new ArrayBuffer(1),
      transcribe: async () => ({ text: "hi", rawText: "hi" }),
      saveText: async () => ({ success: false, error: "Transcription not found" }),
    }),
    /Transcription not found/
  );
});
