// Checks every api endpoint the bot calls (path + method) against the api's per-surface route dumps: each must go to
// the host whose surface serves it (src/api/endpoints.ts `apiSurface`), or it 404s once the surfaces are split. Run it
// after adding an endpoint under a new prefix, and whenever the api's `surfaces.py` changes. The dumps (`bot.txt`,
// `studio.txt`, `games.txt`, `gateway.txt`) come from notsobot.api's `api/scripts/dump_surface_routes.py`.
// usage: npm run build && node scripts/api-surface-check.js "$PWD" <routes dir> [--analyze]   (the repo as an absolute path)
//   default: loads the compiled lib/api/endpoints.js and checks `apiSurface(path)` for every call
//   --analyze: only prints which surfaces serve each call (no compiled code needed)
'use strict';
const fs = require('fs');
const path = require('path');

const [repo, routesDir, flag] = process.argv.slice(2);
const analyzeOnly = flag === '--analyze';

// 1. Api key -> path, from the source (the compiled object is used for the check itself below)
const endpointsSrc = fs.readFileSync(path.join(repo, 'src/api/endpoints.ts'), 'utf8');
const apiBlock = endpointsSrc.slice(endpointsSrc.indexOf('export const Api = '));
const apiBody = apiBlock.slice(0, apiBlock.indexOf('\n});'));
const keyPaths = new Map();
for (const m of apiBody.matchAll(/^ {2}([A-Za-z0-9_]+):\s*(?:\/\/[^\n]*)?\n?\s*'([^']*)'/gm)) {
  keyPaths.set(m[1], m[2]);
}

// 2. (key, method) pairs the bot calls, from raw.ts's `route: {method, path: Api.X}` blocks
const calls = new Map(); // `${method} ${key}` -> {key, method, sources}
function addCall(key, method, source) {
  const id = `${method} ${key}`;
  if (!calls.has(id)) calls.set(id, {key, method, sources: []});
  calls.get(id).sources.push(source);
}
const rawSrc = fs.readFileSync(path.join(repo, 'src/api/raw.ts'), 'utf8');
let routeBlocks = 0;
for (const m of rawSrc.matchAll(/route:\s*\{([^}]*)\}/g)) {
  const block = m[1];
  const method = /method:\s*HTTPMethods\.([A-Z]+)/.exec(block);
  const key = /path:\s*Api\.([A-Za-z0-9_]+)/.exec(block);
  if (!method || !key) {
    console.error('UNPARSED route block:', block.trim().replace(/\s+/g, ' '));
    continue;
  }
  routeBlocks++;
  addCall(key[1], method[1], 'raw.ts');
}
// any other Api.X path use in src (outside endpoints.ts and raw.ts)
function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}
const otherUses = [];
for (const file of walk(path.join(repo, 'src'), [])) {
  const rel = path.relative(repo, file);
  if (rel === 'src/api/endpoints.ts' || rel === 'src/api/raw.ts') continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\bApi\.([A-Z][A-Za-z0-9_]+)/g)) {
    if (['URL', 'URL_PUBLIC', 'PATH'].includes(m[1])) continue;
    otherUses.push(`${rel}: Api.${m[1]}`);
    addCall(m[1], 'GET', rel); // only createColorUrl today: an image link, so a GET
  }
}

// 3. route dumps
function loadDump(name) {
  const routes = [];
  for (const line of fs.readFileSync(path.join(routesDir, `${name}.txt`), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const [p, method, handler] = line.trim().split(/\s+/);
    if (p.startsWith('v1/')) continue; // the bot never calls the /v1 copies
    routes.push({path: p, method, handler, segments: p.split('/').filter(Boolean)});
  }
  return routes;
}
const SURFACES = ['bot', 'studio', 'games', 'gateway'];
const dumps = Object.fromEntries(SURFACES.map((s) => [s, loadDump(s)]));

function isBotParam(seg) { return seg.includes(':'); }
function isDumpParam(seg) { return seg.includes('<'); }
function segmentsMatch(botSegs, route) {
  const rs = route.segments;
  const last = rs[rs.length - 1];
  const greedy = last && /<[^:>]+:path>/.test(last);
  if (greedy ? botSegs.length < rs.length : botSegs.length !== rs.length) return false;
  for (let i = 0; i < rs.length; i++) {
    const b = botSegs[i];
    const r = rs[i];
    if (isDumpParam(r)) continue; // a dump param takes a bot param or a literal
    if (isBotParam(b)) return false; // bot param vs dump literal
    if (b !== r) return false;
  }
  return true;
}
function surfacesFor(p, method) {
  const botSegs = p.split('/').filter(Boolean);
  const found = [];
  for (const s of SURFACES) {
    if (dumps[s].some((r) => r.method === method && segmentsMatch(botSegs, r))) found.push(s);
  }
  return found;
}
function surfacesAnyMethod(p) {
  const botSegs = p.split('/').filter(Boolean);
  const found = [];
  for (const s of SURFACES) {
    const ms = dumps[s].filter((r) => segmentsMatch(botSegs, r)).map((r) => r.method);
    if (ms.length) found.push(`${s}:${[...new Set(ms)].join('/')}`);
  }
  return found;
}
// the rule: on bot -> bot; else only studio -> studio; else only games -> games
function expectedFor(found) {
  if (found.includes('bot')) return 'bot';
  if (found.includes('studio') && !found.includes('games')) return 'studio';
  if (found.includes('games') && !found.includes('studio')) return 'games';
  return null;
}

let apiSurface = null;
if (!analyzeOnly) {
  ({apiSurface} = require(path.join(repo, 'lib/api/endpoints.js')));
  if (typeof apiSurface !== 'function') throw new Error('lib/api/endpoints.js has no apiSurface: build first');
}

const counts = {};
const wrong = [];
const unmatched = [];
const ambiguous = [];
const missingKey = [];
for (const {key, method, sources} of [...calls.values()].sort((a, b) => a.key.localeCompare(b.key))) {
  const p = keyPaths.get(key);
  if (p === undefined) { missingKey.push(`${method} Api.${key} (${sources[0]})`); continue; }
  const found = surfacesFor(p, method);
  const expected = expectedFor(found);
  const chosen = apiSurface ? apiSurface(p) : null;
  if (chosen) counts[chosen] = (counts[chosen] || 0) + 1;
  if (analyzeOnly) console.log(`${(expected || '-').padEnd(7)} ${method.padEnd(6)} ${p}  [${found.join(',')}]`);
  if (!found.length) {
    const other = surfacesAnyMethod(p);
    unmatched.push(`${method} ${p} (Api.${key})${other.length ? `  other methods: ${other.join(' ')}` : ''}  -> sent to ${chosen || '?'}`);
    continue;
  }
  if (!expected) { ambiguous.push(`${method} ${p} [${found.join(',')}]`); continue; }
  if (chosen && chosen !== expected) wrong.push(`${method} ${p} (Api.${key}): sent to ${chosen}, served by [${found.join(',')}]`);
}

console.log(`route blocks in raw.ts: ${routeBlocks}; distinct (method, endpoint) calls: ${calls.size}`);
console.log(`other Api uses: ${otherUses.join('; ') || 'none'}`);
if (!analyzeOnly) console.log('calls per chosen base:', JSON.stringify(counts));
console.log(`\nWRONG BASE: ${wrong.length}`); wrong.forEach((l) => console.log('  ' + l));
console.log(`\nAMBIGUOUS (studio+games, no bot): ${ambiguous.length}`); ambiguous.forEach((l) => console.log('  ' + l));
console.log(`\nUNKNOWN Api KEY: ${missingKey.length}`); missingKey.forEach((l) => console.log('  ' + l));
console.log(`\nUNMATCHED (no route on any surface): ${unmatched.length}`); unmatched.forEach((l) => console.log('  ' + l));

// unused Api keys (declared, never called): informational
const calledKeys = new Set([...calls.values()].map((c) => c.key));
const unused = [...keyPaths.keys()].filter((k) => !calledKeys.has(k));
console.log(`\nApi keys declared but never called: ${unused.length}${unused.length ? ': ' + unused.join(', ') : ''}`);
process.exitCode = (wrong.length || ambiguous.length || missingKey.length) ? 1 : 0;
