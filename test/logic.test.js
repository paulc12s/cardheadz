import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { parseList, encodeShare, decodeShare, cleanWords, LEVELS, MAX_BYTES } from '../js/words.js';
import { TiltDetector, upVector, facing } from '../js/tilt.js';

test('plain text, title line, blanks and duplicates', () => {
  assert.deepEqual(parseList('# My list\r\nCat\r\n\r\n cat \r\nDog, the good one'), { name: 'My list', words: ['Cat', 'Dog, the good one'] });
});
test('one comma-separated line', () => assert.deepEqual(parseList('a, b,c').words, ['a', 'b', 'c']));
test('csv takes the first column and names from the file', () => {
  assert.deepEqual(parseList('Cat,1\n"Salt, pepper",2', 'road_trip.csv'), { name: 'road trip', words: ['Cat', 'Salt, pepper'] });
});
test('json shapes', () => {
  assert.deepEqual(parseList('["a","b"]').words, ['a', 'b']);
  assert.deepEqual(parseList('{"name":"N","words":["a",7,null]}'), { name: 'N', words: ['a', '7'] });
  assert.deepEqual(parseList('[not json').words, ['[not json']);
});
test('share link round trip', async () => {
  const list = { name: 'Café & Co', words: ['Beyoncé', '🦔 hedgehog', 'E.T.'] };
  const code = await encodeShare(list);
  assert.match(code, /^[\w-]+$/);
  assert.deepEqual(await decodeShare(code), list);
});
test('a share link that unpacks to something huge is refused', async () => {
  const pack = size => deflateRawSync(Buffer.alloc(size, 'Cat\n')).toString('base64url');
  assert.deepEqual((await decodeShare(pack(MAX_BYTES))).words, ['Cat']);
  await assert.rejects(decodeShare(pack(MAX_BYTES + 1)), /too big/);
  await assert.rejects(decodeShare(pack(150e6)), /too big/);
});
test('damaged share links are refused', async () => {
  const code = await encodeShare({ name: 'N', words: ['Cat', 'Dog', 'Owl'] });
  await assert.rejects(decodeShare(code.slice(0, code.length / 2)));
});
test('the biggest list allowed still goes round', async () => {
  const list = { name: 'Big', words: Array.from({ length: 2000 }, (_, i) => String(i).padStart(4, '0') + 'ñ'.repeat(56)) };
  assert.deepEqual(await decodeShare(await encodeShare(list)), list);
});
test('built-in lists are clean', () => {
  const dir = new URL('../lists/', import.meta.url);
  for (const id of JSON.parse(readFileSync(new URL('index.json', dir)))) {
    const text = readFileSync(new URL(id + '.txt', dir), 'utf8');
    const raw = text.trim().split('\n').filter(l => l && !l.startsWith('#'));
    assert.deepEqual(cleanWords(raw), raw, id);
    const { words, levels } = parseList(text);
    assert.equal(words.length, raw.length, id);
    for (const level of LEVELS) assert.ok(levels[level].length >= 50, id + ' ' + level);
  }
});
test('levels parse, keep strays, and survive a share link', async () => {
  const list = parseList('# L\nStray\n## Easy\nCat\n## HARD\nOkapi\ncat');
  assert.deepEqual(list, { name: 'L', words: ['Stray', 'Cat', 'Okapi'], levels: { easy: ['Cat'], medium: [], hard: ['Okapi'] } });
  assert.deepEqual(await decodeShare(await encodeShare(list)), list);
});

// The phone sideways with its screen leaning `deg` toward the ceiling. Past
// vertical the browser reports a flipped beta and gamma, as here.
const pose = (deg, side) => deg >= 0 ? [0, -side * (90 - deg)] : [180, side * (90 + deg)];

test('pose helper matches the geometry', () => {
  for (const side of [1, -1]) for (const deg of [-60, -10, 10, 60]) {
    const up = upVector(...pose(deg, side));
    assert.ok(Math.abs(facing(up) - deg) < 1e-6);
    assert.equal(Math.sign(up.x), side);
  }
});

for (const side of [1, -1]) test('full gesture cycle, side ' + side, () => {
  const d = new TiltDetector();
  let now = 0;
  const hold = (deg, ms = 900) => {
    const out = [];
    for (let t = 0; t < ms; t += 16) { const e = d.feed(...pose(deg, side), now += 16); if (e) out.push(e); }
    return out;
  };
  assert.deepEqual(hold(80), []);
  assert.deepEqual(hold(12), ['ready']);
  assert.equal(d.side, side);
  assert.ok(Math.abs(d.rest - 12) < 1);
  d.go();
  assert.deepEqual(hold(12), ['upright']);
  assert.deepEqual(hold(-5), []);
  assert.deepEqual(hold(-40), ['correct']);
  assert.deepEqual(hold(-20), []);
  assert.deepEqual(hold(5), ['upright']);
  assert.deepEqual(hold(60), ['pass']);
  assert.deepEqual(hold(10), ['upright']);
});
test('portrait never reads as ready', () => {
  const d = new TiltDetector();
  for (let t = 0; t < 3000; t += 16) assert.equal(d.feed(88, 0, t), null);
});
