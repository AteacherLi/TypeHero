'use strict';

const fs = require('fs');
const path = require('path');

function normalizeValues(values) {
  if (values.length === 1 && Array.isArray(values[0])) return values[0];
  if (values.length === 1 && values[0] && typeof values[0] === 'object' && !Buffer.isBuffer(values[0])) return values[0];
  return values;
}

function writeFileAtomic(file, bytes) {
  const directory = path.dirname(file);
  fs.mkdirSync(directory, { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, Buffer.from(bytes));
  try { fs.renameSync(temporary, file); }
  catch (error) {
    try { fs.rmSync(file, { force: true }); } catch {}
    fs.renameSync(temporary, file);
  }
}

class SqlJsStatement {
  constructor(database, sql) {
    this.database = database;
    this.sql = String(sql);
    this.statement = database.raw.prepare(this.sql);
    this.finalized = false;
  }

  _assertOpen() {
    if (this.finalized) throw new Error('Statement already finalized');
    if (!this.statement) throw new Error('Statement is not available');
  }

  _bind(values) {
    this._assertOpen();
    this.statement.bind(normalizeValues(values));
  }

  run(...values) {
    this._bind(values);
    while (this.statement.step()) {}
    this.statement.reset();
    const result = {
      changes: typeof this.database.raw.getRowsModified === 'function' ? this.database.raw.getRowsModified() : 0,
      lastInsertRowid: this.database.raw.exec('SELECT last_insert_rowid() AS id')[0]?.values?.[0]?.[0] || 0
    };
    this.database._changed();
    return result;
  }

  get(...values) {
    this._bind(values);
    const row = this.statement.step() ? this.statement.getAsObject() : null;
    this.statement.reset();
    return row;
  }

  all(...values) {
    this._bind(values);
    const rows = [];
    while (this.statement.step()) rows.push(this.statement.getAsObject());
    this.statement.reset();
    return rows;
  }

  iterate(...values) {
    return this.all(...values)[Symbol.iterator]();
  }

  finalize() { return this.free(); }

  free() {
    if (!this.finalized) {
      this.statement.free();
      this.finalized = true;
    }
    return undefined;
  }
}

class SqlJsDatabase {
  constructor(filename = ':memory:', options = {}) {
    const SQL = global.__TYPEHERO_SQLITE_MODULE;
    if (!SQL || !SQL.Database) throw new Error('Win7 SQLite backend has not finished loading');
    this.filename = filename;
    this.memory = filename === ':memory:';
    this.inTransaction = false;
    let bytes;
    if (!this.memory && fs.existsSync(filename)) bytes = new Uint8Array(fs.readFileSync(filename));
    this.raw = bytes ? new SQL.Database(bytes) : new SQL.Database();
    if (options.readOnly) this.readOnly = true;
  }

  _changed() {
    if (!this.memory && !this.readOnly && !this.inTransaction) this._save();
  }

  _save() {
    if (!this.memory && !this.readOnly) writeFileAtomic(this.filename, this.raw.export());
  }

  exec(sql) {
    const text = String(sql);
    const upper = text.trim().toUpperCase();
    if (upper.startsWith('PRAGMA JOURNAL_MODE')) return;
    if (upper.startsWith('PRAGMA BUSY_TIMEOUT')) return;
    const opensTransaction = /\b(?:BEGIN|SAVEPOINT)\b/.test(upper);
    const rollsBackToSavepoint = /\bROLLBACK\s+TO\b/.test(upper);
    const closesTransaction = /\b(?:COMMIT|RELEASE)\b/.test(upper) || (/\bROLLBACK\b/.test(upper) && !rollsBackToSavepoint);
    if (opensTransaction) this.inTransaction = true;
    this.raw.run(text);
    if (closesTransaction) { this.inTransaction = false; this._save(); }
    else if (!this.inTransaction) this._changed();
  }

  prepare(sql) {
    const text = String(sql);
    const vacuum = /^\s*VACUUM\s+INTO\s+\?/i.exec(text);
    if (vacuum) return {
      run: (...values) => {
        const target = normalizeValues(values)[0];
        if (!target) throw new Error('VACUUM INTO target is required');
        writeFileAtomic(String(target), this.raw.export());
        return { changes: 0, lastInsertRowid: 0 };
      },
      get: () => null,
      all: () => [],
      finalize: () => undefined,
      free: () => undefined
    };
    return new SqlJsStatement(this, text);
  }

  close() {
    this._save();
    this.raw.close();
  }
}

module.exports = { SqlJsDatabase };
