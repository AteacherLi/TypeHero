// Development helper: builds and validates the five campus maps.
// Run with: node _dev/genmaps.mjs

const W = 36, H = 20;
const row = (...parts) => {
  const s = '#' + parts.join('') + '#';
  if (s.length !== W) throw new Error(`Bad row length ${s.length}: ${s}`);
  return s;
};
const dots = n => '.'.repeat(n);
const full = () => row(dots(34));
const wall = () => '#'.repeat(W);

function make(rows, placements, label) {
  const grid = rows.map(r => r.split(''));
  for (const [r, c, ch] of placements) {
    if (r < 1 || r > H - 2 || c < 1 || c > W - 2) throw new Error(`${label}: out of bounds ${r},${c}`);
    const cur = grid[r][c];
    if (cur !== '.' && cur !== '#' && cur !== 'P' && cur !== 'E') {
      throw new Error(`${label}: placement on occupied tile ${r},${c} (${cur})`);
    }
    if ((ch === 'P' || ch === 'E' || 'DLBSTV'.includes(ch)) && cur === '#') {
      // A wall placement (stage block, pole) is fine; objects must be on floor.
      throw new Error(`${label}: object on wall at ${r},${c}`);
    }
    grid[r][c] = ch;
  }
  return grid.map(r => r.join(''));
}

// ---------------------------------------------------------------- teach
const teach = (() => {
  const roomRows = (r) => row(dots(10), '##', dots(10), '##', dots(10));
  const wallRow = row('###..#####', '##', '####..####', '##', '###..#####');
  const rows = [wall()];
  for (let r = 1; r <= 5; r++) rows.push(roomRows(r));
  rows.push(wallRow);
  rows.push(full(), full(), full());
  rows.push(wallRow);
  for (let r = 11; r <= 18; r++) rows.push(roomRows(r));
  rows.push(wall());
  const p = [
    [8, 17, 'P'], [8, 1, 'E'], [8, 34, 'E'],
    [2, 2, 'D'], [3, 7, 'D'], [5, 9, 'L'],
    [2, 14, 'D'], [2, 21, 'L'], [4, 19, 'D'],
    [2, 26, 'D'], [2, 32, 'D'], [5, 33, 'L'],
    [12, 2, 'D'], [12, 8, 'L'], [15, 4, 'D'], [16, 1, 'T'],
    [12, 14, 'D'], [12, 21, 'L'], [18, 21, 'V'], [15, 16, 'D'],
    [12, 26, 'D'], [12, 33, 'L'], [15, 29, 'D'], [17, 34, 'T'],
    [7, 6, 'L'], [9, 33, 'T'],
  ];
  return make(rows, p, 'teach');
})();

// ---------------------------------------------------------------- canteen
const canteen = (() => {
  const rows = [wall()];
  for (let r = 1; r <= 7; r++) rows.push(row(dots(23), (r === 3 || r === 4) ? '.' : '#', dots(10)));
  rows.push(row(dots(23), '.', dots(10).replace(/./g, '#')));
  rows.push(row(dots(23), '.', dots(10)));
  rows.push(row(dots(23), '.', dots(10)));
  rows.push(row(dots(23), '.', dots(10).replace(/./g, '#')));
  for (let r = 12; r <= 14; r++) rows.push(row(dots(23), '#', dots(10)));
  for (let r = 15; r <= 16; r++) rows.push(row(dots(23), '.', dots(10)));
  for (let r = 17; r <= 18; r++) rows.push(row(dots(23), '#', dots(10)));
  rows.push(wall());
  const p = [
    [10, 12, 'P'], [10, 1, 'E'], [10, 34, 'E'],
    [2, 3, 'D'], [2, 18, 'D'], [5, 14, 'D'], [8, 3, 'D'], [8, 18, 'D'],
    [13, 9, 'D'], [13, 20, 'D'], [16, 1, 'T'], [5, 22, 'T'],
    [1, 10, 'S'], [1, 21, 'S'],
    [2, 26, 'S'], [2, 29, 'S'], [2, 32, 'S'], [5, 27, 'S'], [2, 34, 'L'],
    [4, 32, 'V'], [7, 26, 'T'],
    [12, 26, 'S'], [12, 28, 'S'], [12, 30, 'S'], [12, 32, 'S'], [17, 28, 'S'],
    [17, 34, 'L'], [14, 34, 'V'],
  ];
  return make(rows, p, 'canteen');
})();

// ---------------------------------------------------------------- library
const library = (() => {
  const top = r => row(dots(11), '##', dots(9), '##', dots(10));
  const topWall = row('###..######', '##', '###..####', '##', '###..#####');
  const mazeRow = row('...', '######', '...', '######', '...', '######', '.......');
  const rows = [wall()];
  for (let r = 1; r <= 7; r++) rows.push(top(r));
  rows.push(topWall);
  rows.push(full(), full());
  rows.push(full());
  rows.push(mazeRow);
  rows.push(full());
  rows.push(mazeRow);
  rows.push(full());
  rows.push(mazeRow);
  rows.push(full());
  rows.push(full());
  rows.push(wall());
  const p = [
    [9, 17, 'P'], [10, 1, 'E'], [10, 34, 'E'],
    // study room A
    [2, 2, 'D'], [2, 8, 'D'], [5, 2, 'D'], [5, 8, 'D'],
    // study room B
    [2, 14, 'B'], [2, 18, 'B'], [2, 22, 'B'], [5, 16, 'B'], [7, 22, 'V'],
    // study room C
    [2, 26, 'D'], [2, 31, 'D'], [5, 26, 'D'], [5, 31, 'D'],
    // corridor
    [10, 5, 'L'], [10, 31, 'T'],
    // stacks maze
    [11, 5, 'B'], [11, 15, 'B'], [11, 24, 'B'],
    [13, 7, 'B'], [13, 16, 'B'], [13, 25, 'B'],
    [15, 7, 'B'], [15, 16, 'B'],
    [18, 9, 'B'], [17, 25, 'B'], [17, 10, 'V'], [16, 33, 'T'],
  ];
  return make(rows, p, 'library');
})();

// ---------------------------------------------------------------- dorm
const dorm = (() => {
  const roomRow = r => row(dots(8), '##', dots(7), '##', dots(7), '##', dots(6));
  const doorWall = row('###..###', '##', '##..###', '##', '###..##', '##', '##..##');
  const rows = [wall()];
  for (let r = 1; r <= 7; r++) rows.push(roomRow(r));
  rows.push(doorWall);
  rows.push(full(), full());
  rows.push(doorWall);
  for (let r = 12; r <= 18; r++) rows.push(roomRow(r));
  rows.push(wall());
  const p = [
    [10, 17, 'P'], [10, 1, 'E'], [10, 34, 'E'],
    // top-left room
    [2, 2, 'D'], [2, 6, 'L'], [7, 7, 'T'],
    // top-middle-left room
    [2, 12, 'D'], [2, 16, 'L'], [5, 12, 'S'],
    // top-middle-right room
    [2, 21, 'L'], [5, 20, 'S'], [7, 26, 'V'],
    // top-right room
    [2, 30, 'D'], [2, 33, 'L'], [7, 34, 'T'],
    // bottom-left room
    [13, 2, 'D'], [13, 6, 'L'], [16, 2, 'S'],
    // bottom-middle-left room
    [13, 12, 'D'], [13, 16, 'L'], [18, 17, 'T'],
    // bottom-middle-right room
    [13, 21, 'D'], [13, 25, 'L'], [16, 20, 'S'],
    // bottom-right room
    [13, 30, 'D'], [16, 30, 'S'], [17, 33, 'L'],
    // corridor
    [9, 5, 'V'],
  ];
  return make(rows, p, 'dorm');
})();

// ---------------------------------------------------------------- field
const field = (() => {
  const rows = [wall()];
  for (let r = 1; r <= 5; r++) rows.push(row(dots(9), '#', dots(14), '#', dots(9)));
  rows.push(row('###..#####', dots(14), '####..####'));
  rows.push(full());
  for (let r = 8; r <= 9; r++) rows.push(full());
  rows.push(full(), full(), full());
  rows.push(row('###..####', dots(16), '####..###'));
  for (let r = 14; r <= 18; r++) rows.push(row(dots(8), '#', dots(16), '#', dots(8)));
  rows.push(wall());
  const p = [
    [13, 17, 'P'], [10, 1, 'E'], [10, 34, 'E'],
    // stage and light poles (walls)
    [8, 16, '#'], [8, 17, '#'], [8, 18, '#'], [8, 19, '#'],
    [9, 16, '#'], [9, 17, '#'], [9, 18, '#'], [9, 19, '#'],
    [8, 12, '#'], [11, 12, '#'], [8, 23, '#'], [11, 23, '#'],
    // equipment room (top-left)
    [2, 2, 'L'], [2, 7, 'L'], [5, 9, 'V'],
    // equipment room (top-right)
    [2, 27, 'L'], [2, 32, 'L'], [5, 26, 'V'],
    // snack bar (bottom-left)
    [14, 2, 'S'], [14, 5, 'S'], [16, 3, 'S'], [15, 7, 'L'], [15, 1, 'T'],
    // storeroom (bottom-right)
    [16, 28, 'L'], [16, 32, 'L'], [14, 33, 'V'], [17, 28, 'T'],
    // field benches / carts / bins
    [9, 4, 'D'], [11, 31, 'D'], [13, 13, 'D'],
    [7, 14, 'S'], [11, 21, 'S'],
    [8, 2, 'T'], [12, 33, 'T'], [9, 25, 'T'],
  ];
  return make(rows, p, 'field');
})();

// ---------------------------------------------------------------- validate
const maps = { teach, canteen, library, dorm, field };
// Routes are [col, row] pairs, alternating patrol waypoints.
const routes = {
  teach: [
    ['dean', [[3,8],[3,3],[8,3],[8,8],[14,8],[14,3],[19,3],[19,8],[25,8],[25,3],[32,3],[32,8],[25,8],[19,8]]],
    ['teacher', [[30,14],[25,14],[25,17],[19,17],[19,12],[14,12],[14,17],[8,17],[8,12],[3,12],[3,17],[8,17],[14,17],[19,12],[25,12],[30,17],[33,14],[30,14]]],
  ],
  canteen: [
    ['auntie', [[27,3],[24,3],[17,3],[8,3],[8,8],[16,10],[24,10],[32,10],[32,15],[24,15],[16,15]]],
    ['guard', [[6,16],[18,16],[24,15],[30,15],[30,10],[24,10],[24,9],[16,9],[8,9],[4,6],[8,16]]],
  ],
  library: [
    ['librarian', [[4,3],[4,9],[17,9],[17,4],[17,2],[17,9],[28,9],[28,3],[28,7],[28,9],[17,9],[4,9]]],
    ['guard', [[2,11],[30,11],[30,17],[2,17],[2,11]]],
    ['nerd', [[33,9],[24,10],[10,10],[4,10],[10,10],[24,10],[33,9]]],
  ],
  dorm: [
    ['auntie', [[4,5],[4,9],[16,9],[16,3],[24,3],[24,9],[32,9],[32,5],[24,5],[24,9],[16,9],[4,9],[4,5]]],
    ['guard', [[32,16],[32,9],[24,9],[24,16],[16,16],[16,9],[4,9],[4,16],[4,9],[16,9],[16,16],[24,16],[24,9],[32,9],[32,16]]],
    ['dean', [[32,4],[24,9],[24,4],[16,4],[16,9],[4,9],[4,4],[4,9],[16,9],[24,9],[32,9],[32,4]]],
  ],
  field: [
    ['pe', [[2,3],[2,8],[5,10],[10,12],[12,12],[12,7],[17,7],[24,7],[24,12],[30,12],[30,8],[28,8],[28,3],[30,8],[30,12],[24,12],[24,7],[17,7],[12,7],[12,12],[10,12],[5,10],[2,8],[2,3]]],
    ['guard', [[2,17],[2,15],[4,12],[10,12],[14,12],[20,12],[30,12],[33,14],[33,17],[28,18],[28,12],[20,12],[14,12],[10,12],[4,12],[2,15]]],
    ['dancer', [[32,16],[28,12],[31,8],[26,7],[21,7],[13,7],[8,7],[5,12],[10,12],[20,12],[30,12],[31,8],[32,16]]],
  ],
};

const CONTAINERS = 'DLBSTV';
function validate(name, rows, enemyRoutes) {
  if (rows.length !== H) throw new Error(`${name}: wrong height ${rows.length}`);
  rows.forEach((r, i) => { if (r.length !== W) throw new Error(`${name}: row ${i} length ${r.length}`); });
  const at = (r, c) => rows[r][c];
  let pr, pc, exits = [], containers = {}, counts = {};
  rows.forEach((line, r) => [...line].forEach((ch, c) => {
    if (ch === 'P') { pr = r; pc = c; }
    else if (ch === 'E') exits.push([r, c]);
    else if (CONTAINERS.includes(ch)) {
      containers[`${r},${c}`] = ch;
      counts[ch] = (counts[ch] || 0) + 1;
    }
  }));
  if (pr == null || exits.length < 1) throw new Error(`${name}: missing spawn or exit`);
  // flood fill
  const seen = new Set([`${pr},${pc}`]);
  const q = [[pr, pc]];
  while (q.length) {
    const [r, c] = q.shift();
    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nr = r + dr, nc = c + dc;
      const k = `${nr},${nc}`;
      if (nr < 0 || nr >= H || nc < 0 || nc >= W || seen.has(k)) continue;
      if (at(nr, nc) === '#') continue;
      seen.add(k); q.push([nr, nc]);
    }
  }
  for (const [r, c] of exits) if (!seen.has(`${r},${c}`)) throw new Error(`${name}: exit ${r},${c} unreachable`);
  for (const k of Object.keys(containers)) if (!seen.has(k)) throw new Error(`${name}: container ${k} unreachable`);
  let totalFloors = 0;
  rows.forEach(line => [...line].forEach(ch => { if (ch !== '#') totalFloors++; }));
  if (seen.size !== totalFloors) throw new Error(`${name}: ${totalFloors - seen.size} isolated floor tiles`);
  // enemy routes
  for (const [type, route] of enemyRoutes) {
    for (const [c, r] of route) {
      if (r < 1 || r > H - 2 || c < 1 || c > W - 2) throw new Error(`${name}: ${type} waypoint out of bounds ${r},${c}`);
      if (at(r, c) === '#') throw new Error(`${name}: ${type} waypoint on wall ${r},${c}`);
      if (!seen.has(`${r},${c}`)) throw new Error(`${name}: ${type} waypoint unreachable ${r},${c}`);
    }
  }
  // first waypoint must be floor
  console.log(`${name}: OK | spawn ${pr},${pc} | exits ${exits.map(e => e.join(',')).join(' / ')} | containers ${Object.values(counts).reduce((a, b) => a + b, 0)} ${JSON.stringify(counts)}`);
}

for (const [name, rows] of Object.entries(maps)) validate(name, rows, routes[name]);

// Print JS-ready rows.
const names = ['teach', 'canteen', 'library', 'dorm', 'field'];
console.log('\n===== JS MAP ROWS =====');
for (const name of names) {
  console.log(`  // ${name}`);
  for (const r of maps[name]) console.log(`  '${r}',`);
  console.log('');
}
console.log('===== ROUTES =====');
console.log(JSON.stringify(routes, null, 2));
