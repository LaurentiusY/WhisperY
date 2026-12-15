const { DatabaseSync } = require("node:sqlite");
const path = require("path");
const { randomUUID } = require("crypto");
const debugLogger = require("./debugLogger");
const { app } = require("electron");

// How long to wait for another process that is writing to the file
const BUSY_TIMEOUT_MS = 5000;

class DatabaseManager {
  constructor() {
    this.db = null;
    this.initDatabase();
  }

  initDatabase() {
    try {
      const dbFileName =
        process.env.NODE_ENV === "development" ? "transcriptions-dev.db" : "transcriptions.db";

      const dbPath = path.join(app.getPath("userData"), dbFileName);

      this.db = new DatabaseSync(dbPath, { timeout: BUSY_TIMEOUT_MS });
      this.db.exec("PRAGMA journal_mode = WAL");

      this.db.exec(`
        CREATE TABLE IF NOT EXISTS transcriptions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          text TEXT NOT NULL,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      this._addTranscriptionColumns([
        "raw_text TEXT",
        "has_audio INTEGER NOT NULL DEFAULT 0",
        "audio_duration_ms INTEGER",
        "provider TEXT",
        "model TEXT",
        "status TEXT NOT NULL DEFAULT 'completed'",
        "error_message TEXT",
        "error_code TEXT",
        "client_transcription_id TEXT",
        "cloud_id TEXT",
        "sync_status TEXT DEFAULT 'pending'",
        "deleted_at TEXT",
      ]);

      this.db.exec(`
        CREATE TABLE IF NOT EXISTS custom_dictionary (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          word TEXT NOT NULL UNIQUE,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Backfill client IDs for existing rows
      const rowsWithoutClientId = this.db
        .prepare("SELECT id FROM transcriptions WHERE client_transcription_id IS NULL")
        .all();
      const setClientId = this.db.prepare(
        "UPDATE transcriptions SET client_transcription_id = ? WHERE id = ?"
      );
      for (const row of rowsWithoutClientId) {
        setClientId.run(randomUUID(), row.id);
      }

      this.db.exec(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_transcriptions_client_id ON transcriptions(client_transcription_id)"
      );

      return true;
    } catch (error) {
      debugLogger.error("Database initialization failed", { error: error.message }, "database");
      throw error;
    }
  }

  _addTranscriptionColumns(definitions) {
    for (const definition of definitions) {
      try {
        this.db.exec(`ALTER TABLE transcriptions ADD COLUMN ${definition}`);
      } catch (err) {
        if (!err.message.includes("duplicate column")) throw err;
      }
    }
  }

  /** Runs all statements of run() or, if one fails, none of them */
  _transaction(run) {
    this.db.exec("BEGIN");
    try {
      const result = run();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      // Some errors have already ended the transaction
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }

  saveTranscription(
    text,
    rawText = null,
    { status = "completed", errorMessage = null, errorCode = null } = {}
  ) {
    try {
      if (!this.db) {
        throw new Error("Database not initialized");
      }
      const clientTranscriptionId = randomUUID();
      const stmt = this.db.prepare(
        "INSERT INTO transcriptions (text, raw_text, status, error_message, error_code, client_transcription_id) VALUES (?, ?, ?, ?, ?, ?)"
      );
      const result = stmt.run(
        text,
        rawText,
        status,
        errorMessage,
        errorCode,
        clientTranscriptionId
      );

      const fetchStmt = this.db.prepare("SELECT * FROM transcriptions WHERE id = ?");
      const transcription = fetchStmt.get(result.lastInsertRowid);

      return { id: result.lastInsertRowid, success: true, transcription };
    } catch (error) {
      debugLogger.error("Error saving transcription", { error: error.message }, "database");
      throw error;
    }
  }

  getTranscriptions(limit = 50) {
    try {
      if (!this.db) {
        throw new Error("Database not initialized");
      }
      const stmt = this.db.prepare(
        "SELECT * FROM transcriptions WHERE deleted_at IS NULL ORDER BY timestamp DESC LIMIT ?"
      );
      const transcriptions = stmt.all(limit);
      return transcriptions;
    } catch (error) {
      debugLogger.error("Error getting transcriptions", { error: error.message }, "database");
      throw error;
    }
  }

  clearTranscriptions() {
    try {
      if (!this.db) {
        throw new Error("Database not initialized");
      }
      const tombstone = this.db.prepare(
        "UPDATE transcriptions SET deleted_at = datetime('now'), sync_status = 'pending' WHERE cloud_id IS NOT NULL AND deleted_at IS NULL"
      );
      const hardDelete = this.db.prepare("DELETE FROM transcriptions WHERE cloud_id IS NULL");
      const cleared = this._transaction(() => tombstone.run().changes + hardDelete.run().changes);
      return { cleared, success: true };
    } catch (error) {
      debugLogger.error("Error clearing transcriptions", { error: error.message }, "database");
      throw error;
    }
  }

  pruneTranscriptions(keepCount) {
    try {
      if (!this.db) throw new Error("Database not initialized");
      const toDelete = this.db
        .prepare(
          "SELECT id FROM transcriptions WHERE deleted_at IS NULL ORDER BY timestamp DESC LIMIT -1 OFFSET ?"
        )
        .all(keepCount);
      if (toDelete.length === 0) return [];
      const deleteStmt = this.db.prepare("DELETE FROM transcriptions WHERE id = ?");
      this._transaction(() => toDelete.forEach(({ id }) => deleteStmt.run(id)));
      return toDelete.map((r) => r.id);
    } catch (error) {
      debugLogger.error("Error pruning transcriptions", { error: error.message }, "database");
      throw error;
    }
  }

  deleteTranscription(id) {
    try {
      if (!this.db) {
        throw new Error("Database not initialized");
      }
      const row = this.db.prepare("SELECT cloud_id FROM transcriptions WHERE id = ?").get(id);
      if (!row) return { success: false, id };
      const stmt = row.cloud_id
        ? this.db.prepare(
            "UPDATE transcriptions SET deleted_at = datetime('now'), sync_status = 'pending' WHERE id = ?"
          )
        : this.db.prepare("DELETE FROM transcriptions WHERE id = ?");
      const result = stmt.run(id);
      return { success: result.changes > 0, id };
    } catch (error) {
      debugLogger.error("Error deleting transcription", { error: error.message }, "database");
      throw error;
    }
  }

  updateTranscriptionAudio(id, { hasAudio, audioDurationMs, provider, model }) {
    try {
      if (!this.db) throw new Error("Database not initialized");
      const stmt = this.db.prepare(
        "UPDATE transcriptions SET has_audio = ?, audio_duration_ms = ?, provider = ?, model = ? WHERE id = ?"
      );
      stmt.run(hasAudio, audioDurationMs, provider, model, id);
      return { success: true };
    } catch (error) {
      debugLogger.error("Error updating transcription audio", { error: error.message }, "database");
      throw error;
    }
  }

  updateTranscriptionText(id, text, rawText = null) {
    try {
      if (!this.db) throw new Error("Database not initialized");
      const stmt = this.db.prepare("UPDATE transcriptions SET text = ?, raw_text = ? WHERE id = ?");
      stmt.run(text, rawText, id);
      return { success: true };
    } catch (error) {
      debugLogger.error("Error updating transcription text", { error: error.message }, "database");
      throw error;
    }
  }

  updateTranscriptionStatus(id, status, errorMessage = null, errorCode = null) {
    try {
      if (!this.db) throw new Error("Database not initialized");
      const stmt = this.db.prepare(
        "UPDATE transcriptions SET status = ?, error_message = ?, error_code = ? WHERE id = ?"
      );
      stmt.run(status, errorMessage, errorCode, id);
      return { success: true };
    } catch (error) {
      debugLogger.error(
        "Error updating transcription status",
        { error: error.message },
        "database"
      );
      throw error;
    }
  }

  getTranscriptionById(id) {
    try {
      if (!this.db) throw new Error("Database not initialized");
      const stmt = this.db.prepare("SELECT * FROM transcriptions WHERE id = ?");
      return stmt.get(id) || null;
    } catch (error) {
      debugLogger.error("Error getting transcription by id", { error: error.message }, "database");
      throw error;
    }
  }

  clearAudioFlags(ids) {
    try {
      if (!this.db) throw new Error("Database not initialized");
      if (!ids || ids.length === 0) return { success: true };
      const stmt = this.db.prepare("UPDATE transcriptions SET has_audio = 0 WHERE id = ?");
      this._transaction(() => ids.forEach((id) => stmt.run(id)));
      return { success: true };
    } catch (error) {
      debugLogger.error("Error clearing audio flags", { error: error.message }, "database");
      throw error;
    }
  }

  getDictionary() {
    try {
      if (!this.db) {
        throw new Error("Database not initialized");
      }
      const stmt = this.db.prepare("SELECT word FROM custom_dictionary ORDER BY id ASC");
      const rows = stmt.all();
      return rows.map((row) => row.word);
    } catch (error) {
      debugLogger.error("Error getting dictionary", { error: error.message }, "database");
      throw error;
    }
  }

  setDictionary(words) {
    try {
      if (!this.db) {
        throw new Error("Database not initialized");
      }
      this._transaction(() => {
        this.db.prepare("DELETE FROM custom_dictionary").run();
        const insert = this.db.prepare("INSERT OR IGNORE INTO custom_dictionary (word) VALUES (?)");
        for (const word of words) {
          const trimmed = typeof word === "string" ? word.trim() : "";
          if (trimmed) {
            insert.run(trimmed);
          }
        }
      });
      return { success: true };
    } catch (error) {
      debugLogger.error("Error setting dictionary", { error: error.message }, "database");
      throw error;
    }
  }
}

module.exports = DatabaseManager;
