// SPDX-FileCopyrightText: 2026 科学城春蕾学校 信息科技李老师
// SPDX-License-Identifier: Zlib
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'dist/latest-local-package.json'), 'utf8'));
assert.equal(manifest.version, require('../package.json').version);
assert.equal(manifest.containsPrivateClassroomData, true);
assert(manifest.students > 0);
assert(fs.existsSync(manifest.archive));
assert(fs.statSync(manifest.archive).size > 10_000_000);
const dbPath = path.join(manifest.stage, '用户数据', 'students.sqlite');
assert(fs.existsSync(dbPath));
assert(!fs.existsSync(dbPath + '-wal'));
assert(!fs.existsSync(dbPath + '-shm'));
const db = new DatabaseSync(dbPath, { readOnly: true });
try {
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM students').get().n, manifest.students);
} finally {
  db.close();
}
console.log('PASS local archive contains a consistent SQLite snapshot for', manifest.students, 'accounts');
