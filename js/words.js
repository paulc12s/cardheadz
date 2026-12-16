// Word list parsing and share links. No DOM, so this runs under `npm test`.

export const MAX_WORD = 60;
export const MAX_WORDS = 2000;
export const MAX_BYTES = 1_000_000; // far above any real list
export const LEVELS = ['easy', 'medium', 'hard'];

const firstCell = line => {
  const quoted = line.match(/^\s*"((?:[^"]|"")*)"/);
  return quoted ? quoted[1].replaceAll('""', '"') : line.split(',')[0];
};

export function cleanWords(words) {
  const seen = new Set();
  const out = [];
  for (const raw of words) {
    if (typeof raw !== 'string' && typeof raw !== 'number') continue;
    const word = String(raw).replace(/\s+/g, ' ').trim();
    const key = word.toLowerCase();
    if (!word || word.length > MAX_WORD || seen.has(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length === MAX_WORDS) break;
  }
  return out;
}

// Accepts plain text (one per line, or one comma-separated line), CSV (first
// column) and JSON (["a", "b"] or {name, words}). "# Name" on the first line
// names the list. In text, "## Easy", "## Medium" and "## Hard" lines start a
// level; the result then also has levels: {easy, medium, hard}.
export function parseList(text, filename = '') {
  text = text.trim();
  let name = filename.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();

  if (/^[[{]/.test(text)) {
    try {
      const data = JSON.parse(text);
      const words = Array.isArray(data) ? data : data.words ?? data.cards ?? [];
      if (typeof data.name === 'string') name = data.name.trim();
      return { name, words: cleanWords(Array.isArray(words) ? words : []) };
    } catch { /* not JSON after all: read it as text */ }
  }

  let lines = text.split(/\r\n|\r|\n/);
  if (/^#\s+\S/.test(lines[0])) name = lines.shift().replace(/^#\s+/, '').trim();
  if (/\.csv$/i.test(filename)) lines = lines.map(firstCell);
  else if (lines.length === 1 && lines[0].includes(',')) lines = lines[0].split(',');

  const levelOf = new Map(); // lower-cased word -> level it first appeared under
  const plain = [];
  let level = null, levelled = false;
  for (const line of lines) {
    const heading = line.match(/^\s*##\s*(easy|medium|hard)\s*$/i);
    if (heading) { level = heading[1].toLowerCase(); levelled = true; continue; }
    plain.push(line);
    const key = cleanWords([line])[0]?.toLowerCase();
    if (key && !levelOf.has(key)) levelOf.set(key, level);
  }
  const words = cleanWords(plain);
  if (!levelled) return { name, words };
  const levels = Object.fromEntries(LEVELS.map(l => [l, words.filter(w => levelOf.get(w.toLowerCase()) === l)]));
  return { name, words, levels };
}

// The words as text, with level headings if the list has levels.
export function formatWords({ words, levels }) {
  if (!levels) return words.join('\n');
  const placed = new Set(LEVELS.flatMap(l => levels[l]));
  const title = l => `## ${l[0].toUpperCase()}${l.slice(1)}`;
  return [
    ...words.filter(w => !placed.has(w)),
    ...LEVELS.filter(l => levels[l].length).flatMap(l => [title(l), ...levels[l]]),
  ].join('\n');
}
export const formatList = list => `# ${list.name}\n${formatWords(list)}`;

const pipe = (bytes, stream) =>
  new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();

// The whole list travels in the link itself, so sharing needs no server.
export async function encodeShare(list) {
  const packed = await pipe(new TextEncoder().encode(formatList(list)), new CompressionStream('deflate-raw'));
  let bin = '';
  for (const b of new Uint8Array(packed)) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

// Stops as soon as the result passes the limit: a short link can be made to
// unpack into more memory than a phone has.
async function unpack(bytes, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const decoder = new TextDecoder();
  let text = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw new Error('too big');
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function decodeShare(code) {
  const bin = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return parseList(await unpack(bytes, MAX_BYTES));
}

export function shuffle(items, random = Math.random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
