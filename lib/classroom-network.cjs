'use strict';
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

function teacherHost(env = process.env) {
  const host = env.TEACHER_HOST || (env.TYPEHERO_LOOPBACK === '1' ? '127.0.0.1' : '0.0.0.0');
  if (!['127.0.0.1', '0.0.0.0'].includes(host)) throw Error('TEACHER_HOST must be 127.0.0.1 or 0.0.0.0');
  return host;
}

function lanIP(interfaces = os.networkInterfaces()) {
  const addresses = [];
  for (const [name, rows] of Object.entries(interfaces)) {
    for (const row of rows || []) {
      if (!['IPv4', 4].includes(row.family) || row.internal) continue;
      const address = row.address;
      if (!address || /^(127\.|0\.)/.test(address)) continue;
      let score = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address) ? 20 : 10;
      if (/ethernet|wi-?fi|以太网|无线/i.test(name)) score += 5;
      if (/virtual|vethernet|vmware|vbox|hyper-v|wsl|docker|vpn|tun|tap|tailscale|clash|loopback/i.test(name)) score -= 50;
      if (/^169\.254\./.test(address)) score -= 100;
      addresses.push({address, score});
    }
  }
  addresses.sort((a, b) => b.score - a.score);
  return addresses[0]?.address || '127.0.0.1';
}

function writeShortcuts(directory, {studentPort, teacherPort, studentLocal = false, teacherLocal = false, address = lanIP()}) {
  const urls = {
    '学生端': `http://${studentLocal ? '127.0.0.1' : address}:${studentPort}/`,
    '教师端': `http://${teacherLocal ? '127.0.0.1' : address}:${teacherPort}/`
  };
  for (const [name, url] of Object.entries(urls)) {
    fs.writeFileSync(path.join(directory, name + '.url'), '[InternetShortcut]\r\nURL=' + url + '\r\n', 'utf8');
  }
  return urls;
}

module.exports = {teacherHost, lanIP, writeShortcuts};
