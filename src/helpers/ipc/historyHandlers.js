const { ipcMain, shell } = require("electron");
const debugLogger = require("../debugLogger");
const { broadcastToWindows } = require("./broadcast");

/** Transcriptions, recordings and the dictionary */
function registerHistoryHandlers({ databaseManager, audioStorageManager }) {
  ipcMain.handle("db-save-transcription", async (event, text, rawText, options) => {
    const result = databaseManager.saveTranscription(text, rawText, options);
    if (result?.success && result?.transcription) {
      setImmediate(() => {
        broadcastToWindows("transcription-added", result.transcription);
      });
    }
    return result;
  });

  ipcMain.handle("db-get-transcriptions", async (event, limit = 50) => {
    return databaseManager.getTranscriptions(limit);
  });

  ipcMain.handle("db-clear-transcriptions", async (event) => {
    audioStorageManager.deleteAllAudio();
    const result = databaseManager.clearTranscriptions();
    if (result?.success) {
      setImmediate(() => {
        broadcastToWindows("transcriptions-cleared", {
          cleared: result.cleared,
        });
      });
    }
    return result;
  });

  ipcMain.handle("db-delete-transcription", async (event, id) => {
    audioStorageManager.deleteAudio(id);
    const result = databaseManager.deleteTranscription(id);
    if (result?.success) {
      setImmediate(() => {
        broadcastToWindows("transcription-deleted", { id });
      });
    }
    return result;
  });

  ipcMain.handle("db-prune-transcriptions", async (event, keepCount) => {
    if (typeof keepCount !== "number" || keepCount < 1) {
      return { deleted: [], success: false };
    }
    const deletedIds = databaseManager.pruneTranscriptions(keepCount);
    for (const id of deletedIds) {
      audioStorageManager.deleteAudio(id);
    }
    if (deletedIds.length > 0) {
      setImmediate(() => {
        for (const id of deletedIds) {
          broadcastToWindows("transcription-deleted", { id });
        }
      });
    }
    return { deleted: deletedIds, success: true };
  });

  ipcMain.handle("update-transcription-text", async (_event, id, text, rawText) => {
    try {
      databaseManager.updateTranscriptionText(id, text, rawText);
      // A failed entry that now has text is no longer failed
      databaseManager.updateTranscriptionStatus(id, "completed");
      const updated = databaseManager.getTranscriptionById(id);
      if (!updated) return { success: false, error: "Transcription not found" };
      return { success: true, transcription: updated };
    } catch (error) {
      debugLogger.error(
        "Failed to update transcription text",
        { id, error: error.message },
        "audio-storage"
      );
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("save-transcription-audio", async (event, id, audioBuffer, metadata) => {
    const transcription = databaseManager.getTranscriptionById(id);
    const timestamp = transcription?.timestamp || null;
    const result = audioStorageManager.saveAudio(id, Buffer.from(audioBuffer), timestamp);
    if (result.success) {
      databaseManager.updateTranscriptionAudio(id, {
        hasAudio: 1,
        audioDurationMs: metadata?.durationMs || null,
        provider: metadata?.provider || null,
        model: metadata?.model || null,
      });
      const updated = databaseManager.getTranscriptionById(id);
      if (updated) broadcastToWindows("transcription-updated", updated);
    }
    return result;
  });

  ipcMain.handle("get-audio-path", async (event, id) => {
    return audioStorageManager.getAudioPath(id);
  });

  ipcMain.handle("show-audio-in-folder", async (event, id) => {
    const filePath = audioStorageManager.getAudioPath(id);
    if (!filePath) return { success: false };
    shell.showItemInFolder(filePath);
    return { success: true };
  });

  ipcMain.handle("get-audio-buffer", async (event, id) => {
    const buffer = audioStorageManager.getAudioBuffer(id);
    if (!buffer) return null;
    // Small files can come from Node's shared Buffer pool, so copy only this file's bytes
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  });

  ipcMain.handle("delete-all-audio", async () => {
    const result = audioStorageManager.deleteAllAudio();
    try {
      const rows = databaseManager.db
        .prepare("SELECT id FROM transcriptions WHERE has_audio = 1")
        .all();
      if (rows.length > 0) {
        databaseManager.clearAudioFlags(rows.map((r) => r.id));
      }
    } catch (error) {
      debugLogger.error(
        "Failed to clear audio flags after delete-all",
        { error: error.message },
        "audio-storage"
      );
    }
    return result;
  });

  ipcMain.handle("db-get-dictionary", async () => {
    return databaseManager.getDictionary();
  });

  ipcMain.handle("db-set-dictionary", async (event, words) => {
    if (!Array.isArray(words)) {
      throw new Error("words must be an array");
    }
    return databaseManager.setDictionary(words);
  });
}

module.exports = registerHistoryHandlers;
