'use strict';

let DatabaseSync;
if (global.__TYPEHERO_SQLITE_MODULE) {
  ({SqlJsDatabase: DatabaseSync} = require('./sqljs-database.cjs'));
} else try {
  ({DatabaseSync} = require('node:sqlite'));
} catch {
  ({Database: DatabaseSync} = require('node-sqlite3-wasm'));
}

module.exports = {DatabaseSync};
