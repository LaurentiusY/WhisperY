import type { TranscriptionItem } from "../types/electron";

// Saved recordings are always stored as .webm (see audioStorage.js)
const STORED_AUDIO_MIME_TYPE = "audio/webm";

interface SaveTextResult {
  success: boolean;
  transcription?: TranscriptionItem;
  error?: string;
}

interface RetryDependencies {
  getAudioBuffer: (id: number) => Promise<ArrayBuffer | null>;
  transcribe: (audio: Blob) => Promise<{ text: string; rawText: string }>;
  saveText: (id: number, text: string, rawText: string) => Promise<SaveTextResult>;
}

/** Re-transcribes a saved recording. Throws, leaving the stored entry untouched, on failure. */
export async function retryTranscription(
  id: number,
  { getAudioBuffer, transcribe, saveText }: RetryDependencies
): Promise<TranscriptionItem> {
  const audioBuffer = await getAudioBuffer(id);
  if (!audioBuffer) {
    throw new Error("Audio file not found");
  }

  const { text, rawText } = await transcribe(
    new Blob([audioBuffer], { type: STORED_AUDIO_MIME_TYPE })
  );

  const saved = await saveText(id, text, rawText);
  if (!saved.success || !saved.transcription) {
    throw new Error(saved.error || "Failed to save transcription");
  }
  return saved.transcription;
}
