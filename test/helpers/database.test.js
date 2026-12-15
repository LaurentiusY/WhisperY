const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

// better-sqlite3 is compiled for Electron, so back it with Node's built-in SQLite here.
class FakeBetterSqlite {
  constructor(file) {
    this.db = new DatabaseSync(file);
  }
  pragma(statement) {
    return this.db.prepare(`PRAGMA ${statement}`).all();
  }
  exec(sql) {
    return this.db.exec(sql);
  }
  prepare(sql) {
    return this.db.prepare(sql);
  }
  transaction(fn) {
    return (...args) => {
      this.db.exec("BEGIN");
      try {
        const result = fn(...args);
        this.db.exec("COMMIT");
        return result;
      } catch (error) {
        this.db.exec("ROLLBACK");
        throw error;
      }
    };
  }
  close() {
    this.db.close();
  }
}

let userData;
const stubs = {
  "better-sqlite3": FakeBetterSqlite,
  electron: { app: { getPath: () => userData } },
  "./debugLogger": { error() {} },
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  return request in stubs ? stubs[request] : originalLoad.call(this, request, ...rest);
};
const DatabaseManager = require("../../src/helpers/database");
Module._load = originalLoad;

test.beforeEach(() => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), "whispery-db-"));
});

test.afterEach(() => {
  fs.rmSync(userData, { recursive: true, force: true });
});

test("a new database only has the tables the app uses", () => {
  const manager = new DatabaseManager();
  const tables = manager.db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((row) => row.name)
    .sort();
  manager.db.close();

  assert.deepEqual(tables, ["custom_dictionary", "transcriptions"]);
});

test("saves, updates, prunes and deletes transcriptions", () => {
  const manager = new DatabaseManager();
  const ids = ["one", "two", "three"].map((text) => manager.saveTranscription(text).id);
  ids.forEach((id, i) =>
    manager.db
      .prepare("UPDATE transcriptions SET timestamp = ? WHERE id = ?")
      .run(`2026-01-0${i + 1} 00:00:00`, id)
  );

  manager.updateTranscriptionText(ids[2], "edited", "raw");
  manager.updateTranscriptionAudio(ids[2], {
    hasAudio: 1,
    audioDurationMs: 900,
    provider: "openai",
    model: "whisper-1",
  });
  const edited = manager.getTranscriptionById(ids[2]);
  assert.equal(edited.text, "edited");
  assert.equal(edited.has_audio, 1);
  assert.ok(edited.client_transcription_id);

  assert.deepEqual(manager.pruneTranscriptions(2), [ids[0]]);
  assert.equal(manager.deleteTranscription(ids[1]).success, true);
  assert.deepEqual(
    manager.getTranscriptions().map((row) => row.id),
    [ids[2]]
  );
  assert.equal(manager.clearTranscriptions().cleared, 1);
  manager.db.close();
});

test("opens a database from an older version and leaves its extra tables alone", () => {
  const old = new DatabaseSync(path.join(userData, "transcriptions.db"));
  old.exec(`
    CREATE TABLE transcriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO transcriptions (text) VALUES ('from before');
    CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT);
    INSERT INTO notes (title) VALUES ('old note');
  `);
  old.close();

  const manager = new DatabaseManager();
  const [row] = manager.getTranscriptions();
  assert.equal(row.text, "from before");
  assert.equal(row.status, "completed");
  assert.ok(row.client_transcription_id);
  assert.equal(manager.db.prepare("SELECT title FROM notes").get().title, "old note");
  manager.db.close();
});
