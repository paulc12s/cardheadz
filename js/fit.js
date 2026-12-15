// Fills a box with text. The typeface has a width axis (50% to 150%), so once
// the type size is chosen each line is widened or narrowed to reach both edges.

const FAMILY = 'Anybody, system-ui, sans-serif';
const STOPS = [50, 75, 100, 125, 150];
const GAP = 0.13;        // space between lines, in em
const COMFORTABLE = 80;  // width used to decide where lines break
const NARROWEST = 62;    // a lone long word may go this narrow to gain height
const cache = new Map(); // text -> widths in em at each stop
let metrics;

export async function fontsReady() {
  await Promise.all([document.fonts.load('900 100px Anybody'), document.fonts.load('500 20px Anybody')]).catch(() => {});
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = '900 200px ' + FAMILY;
  const m = ctx.measureText('H');
  const cap = m.actualBoundingBoxAscent / 200;
  // How far a line must move for its capitals to sit in the middle of its box.
  metrics = { cap, shift: cap / 2 - (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 400 };
}

function measure(texts) {
  const todo = [...new Set(texts)].filter(t => !cache.has(t));
  if (!todo.length) return;
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;visibility:hidden;top:0;left:0;width:0;height:0;overflow:hidden;white-space:pre;font:900 100px ' + FAMILY;
  for (const text of todo) for (const stop of STOPS) {
    const s = document.createElement('span');
    s.style.cssText = 'position:absolute;font-stretch:' + stop + '%';
    s.textContent = text;
    box.append(s);
  }
  document.body.append(box);
  todo.forEach((text, i) => cache.set(text, STOPS.map((_, j) => box.children[i * STOPS.length + j].getBoundingClientRect().width / 100)));
  box.remove();
}

function widthAt(text, stretch) {
  const w = cache.get(text);
  const i = Math.min(STOPS.length - 2, Math.floor((stretch - 50) / 25));
  return w[i] + (w[i + 1] - w[i]) * (stretch - STOPS[i]) / 25;
}

function stretchFor(text, width) {
  const w = cache.get(text);
  if (width <= w[0]) return 50;
  for (let i = 1; i < STOPS.length; i++) {
    if (width <= w[i]) return STOPS[i - 1] + 25 * (width - w[i - 1]) / (w[i] - w[i - 1]);
  }
  return 150;
}

function* splits(words, maxLines) {
  yield [words.join(' ')];
  if (maxLines < 2) return;
  for (let i = 1; i < words.length; i++) {
    for (const rest of splits(words.slice(i), maxLines - 1)) yield [words.slice(0, i).join(' '), ...rest];
  }
}

export function fit(el, text, width, height, maxLines = 4) {
  const sizeAt = (lines, stretch) => Math.min(
    height / (lines.length * metrics.cap + (lines.length - 1) * GAP),
    ...lines.map(l => width / widthAt(l, stretch)));
  const options = [...splits(text.toUpperCase().split(' '), maxLines)];
  measure(options.flat());
  let best = { size: 0, lines: [] };
  for (const lines of options) {
    const size = sizeAt(lines, COMFORTABLE);
    if (size > best.size) best = { size, lines };
  }
  const { lines } = best;
  const size = sizeAt(lines, NARROWEST);
  el.classList.add('fit');
  el.replaceChildren(...lines.map((line, i) => {
    const s = document.createElement('span');
    s.textContent = line;
    s.style.fontSize = size + 'px';
    s.style.lineHeight = metrics.cap + (i ? GAP : 0);
    s.style.top = metrics.shift + (i ? GAP / 2 : 0) + 'em';
    s.style.fontStretch = stretchFor(line, width / size * 0.995) + '%';
    return s;
  }));
}
