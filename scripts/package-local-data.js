// SPDX-FileCopyrightText: 2026 科学城春蕾学校 信息科技李老师
// SPDX-License-Identifier: Zlib
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
const version = require('../package.json').version;
const manifestPath = path.join(output, 'latest-package.json');
if (!fs.existsSync(manifestPath)) {
  throw new Error('先生成标准免安装包：npm run pack');
}

const base = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const sourceData = path.join(root, '用户数据');
const legacySource = require('../lib/user-data.cjs').legacySource(root);
const activeData = fs.existsSync(path.join(sourceData, 'students.sqlite'))
  ? sourceData
  : legacySource;
const sourceDatabase = path.join(activeData, 'students.sqlite');
if (!fs.existsSync(sourceDatabase)) {
  throw new Error('没有找到当前课堂使用的学生数据库：' + sourceDatabase);
}

const stage = path.join(output, 'TypeHero打字英雄-v' + version + '-PC-本地数据版');
if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true });
const data = path.join(stage, '用户数据');
fs.cpSync(base.stage, stage, { recursive: true, filter(file) {
  const relative = path.relative(base.stage, file);
  return relative !== 'logs' && relative !== '用户数据' &&
    relative !== '教师端.url' && relative !== '学生端.url';
} });
fs.mkdirSync(data, { recursive: true });

// SQLite's online snapshot includes committed WAL pages without copying a
// potentially inconsistent live .sqlite-wal / .sqlite-shm pair.
const db = new DatabaseSync(sourceDatabase, { readOnly: true });
let students;
try {
  const check = db.prepare('PRAGMA integrity_check').get();
  if (check.integrity_check !== 'ok') throw new Error('本地学生数据库校验失败');
  students = db.prepare('SELECT COUNT(*) AS n FROM students').get().n;
  db.prepare('VACUUM INTO ?').run(path.join(data, 'students.sqlite'));
} finally {
  db.close();
}

const copyIfPresent = (name, to) => {
  const from = path.join(activeData, name);
  if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true });
};
for (const name of ['classroom-settings.json', 'content.json', 'reports.json', 'version-update.json']) {
  copyIfPresent(name, path.join(data, name));
}
copyIfPresent('panda-cafe', path.join(data, 'panda-cafe'));

const baseArchive = path.join(output, 'TypeHero打字英雄-v' + version + '-PC-本地数据版.zip');
const archive = baseArchive;
const building = archive.replace(/\.zip$/i, '.building.zip');
if (fs.existsSync(archive)) fs.rmSync(archive, { force: true });
if (fs.existsSync(building)) fs.rmSync(building, { force: true });
const quote = value => "'" + value.replace(/'/g, "''") + "'";
const ps = [
  'Add-Type -AssemblyName System.IO.Compression.FileSystem;',
  '[System.IO.Compression.ZipFile]::CreateFromDirectory(' + quote(stage) + ',' +
    quote(building) + ',[System.IO.Compression.CompressionLevel]::Optimal,$true)'
].join(' ');
const zipped = spawnSync('powershell.exe', [
  '-NoProfile', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')
], { windowsHide: true, stdio: 'inherit' });
if (zipped.status !== 0 || !fs.existsSync(building)) {
  throw new Error('本地数据压缩包生成失败');
}
fs.renameSync(building, archive);

const localManifest = {
  version,
  stage,
  archive,
  source: path.relative(root, sourceDatabase),
  students,
  containsPrivateClassroomData: true
};
fs.writeFileSync(path.join(output, 'latest-local-package.json'),
  JSON.stringify(localManifest, null, 2), 'utf8');
console.log('本地数据包：' + archive);
console.log('账号记录：' + students);
console.log('大小：' + fs.statSync(archive).size);
