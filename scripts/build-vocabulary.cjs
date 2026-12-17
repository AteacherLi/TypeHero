const fs = require('node:fs'), path = require('node:path');
const data = require('../public/data/primary-vocabulary.json');
const output = path.join(__dirname, '../public/data/primary-vocabulary.js');
fs.writeFileSync(output, '// Generated from primary-vocabulary.json by scripts/build-vocabulary.cjs.\nwindow.PrimaryVocabulary = ' + JSON.stringify(data) + ';\n');
