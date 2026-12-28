'use strict';

const path = require('path');
const initSqlJs = require('../node_modules/sql.js/dist/sql-asm.js');

initSqlJs({ locateFile: file => path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', file) })
  .then(SQL => {
    global.__TYPEHERO_SQLITE_MODULE = SQL;
    require('../server.js');
  })
  .catch(error => {
    console.error('[Win7 SQLite] 初始化失败:', error && error.stack || error);
    process.exitCode = 1;
  });
