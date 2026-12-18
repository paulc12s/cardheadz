import { parseList, formatList, formatWords, encodeShare, decodeShare, MAX_WORD, LEVELS, shuffle } from './words.js';
import { fit, fontsReady } from './fit.js';
import { playRound, askForMotion } from './game.js';
import { sound, unlock, play } from './sound.js';

const app = document.getElementById('app');
// Sampled from the card artwork. Its green is left out: it means "correct" during a round.
const INK = '#3f2629', CREAM = '#fbf3df';
const COLORS = [
  { color: '#ffb41e', on: INK },   // yellow
  { color: '#8fc6dc', on: INK },   // light blue
  { color: '#f7566f', on: INK },   // red
  { color: '#b5d99c', on: INK },   // light green
  { color: '#5f6595', on: CREAM }, // indigo
  { color: '#eacc96', on: INK },   // tan
];
const KEY = 'cardheadz';

// ---------- saved state ----------
const state = Object.assign(
  { seconds: 60, tilt: true, sound: true, level: 'easy', teams: [], turn: 0, rounds: 3, played: 0, best: {}, seen: [], lists: [] },
  (() => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } })());
const TIMES = [[30, '30 seconds'], [45, '45 seconds'], [60, '1 minute'], [90, '90 seconds']];
if (!TIMES.some(([s]) => s === state.seconds)) state.seconds = 60; // longer rounds used to be offered
if (!(Number.isInteger(state.rounds) && state.rounds >= 0 && state.rounds <= 6)) state.rounds = 3;
if (!(Number.isInteger(state.played) && state.played >= 0)) state.played = 0;
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('This browser is not letting cardheadz save. Scores and lists will be lost when you close it.'); }
};
let builtIn = [];
const decks = () => [...state.lists, ...builtIn].map((d, i) => ({ ...d, ...COLORS[i % COLORS.length] }));

// ---------- helpers ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (typeof v === 'string') el.setAttribute(k === 'className' ? 'class' : k, v);
    else el[k] = v;
  }
  el.append(...kids.flat().filter(k => k !== null && k !== undefined));
  return el;
}
const btn = (className, text, onclick, more) => h('button', { type: 'button', className, onclick, ...more }, text);
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

let toastTimer;
function toast(message) {
  const t = document.getElementById('toast');
  t.textContent = message;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 4500);
}

// ---------- screens ----------
let fitters = [];
let shownSize = '';
// The page's own size, which zooming leaves alone; innerWidth shrinks as you zoom in.
const pageW = () => document.documentElement.clientWidth, pageH = () => document.documentElement.clientHeight;
// Headline heights follow the screen, so a sideways phone still has room for the controls.
const bandCap = () => Math.max(44, Math.min(88, pageW() * 0.055));
const titleCap = () => Math.max(56, Math.min(130, pageH() * 0.17));
function fitted(tag, text, capHeight, props) {
  const el = h(tag, props);
  fitters.push(() => {
    const cs = getComputedStyle(el);
    fit(el, text, el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), capHeight(), 1);
  });
  return el;
}
const refit = () => {
  shownSize = pageW() + 'x' + pageH();
  document.documentElement.style.setProperty('--band', bandCap() * 2 + 'px');
  fitters.forEach(f => f());
};
addEventListener('resize', () => { if (pageW() + 'x' + pageH() !== shownSize) refit(); });
// iPhone browsers let a pinch zoom past the viewport setting and the CSS above.
for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, e => e.preventDefault());
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

function draw(render) {
  fitters = [];
  app.replaceChildren(...render().filter(Boolean));
  refit();
}

// Every screen but home sits one history entry deep, so the back gesture goes home.
let onHome = false;
function show(render, { color = CREAM, on = INK } = {}, isHome = false) {
  onHome = isHome;
  document.querySelector('.confetti')?.remove(); // now, not in swap(): a new screen's confetti is added before swap runs
  const swap = () => {
    document.body.style.setProperty('--ground', color);
    document.body.style.setProperty('--fg', on);
    document.querySelector('meta[name=theme-color]').content = color;
    draw(render);
    scrollTo(0, 0);
  };
  if (!isHome && !history.state?.deep) history.pushState({ deep: true }, '');
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // The screen still changes if the animation is skipped, so a skip is not an error.
    const t = document.startViewTransition(swap);
    for (const p of [t.ready, t.finished, t.updateCallbackDone]) p.catch(() => {});
  } else swap();
}
let round = null;
addEventListener('popstate', () => { round?.abort(); home(); });
const goHome = () => history.state?.deep ? history.back() : home();
const back = () => btn('link', 'Home', goHome);

function home() {
  show(() => [
    h('header', { className: 'bar pad' }, h('span', { className: 'mark' }, 'cardheadz'), btn('link', 'Add a list', () => editor())),
    settings(),
    state.teams.length ? scoreboard() : null,
    h('nav', { 'aria-label': 'Word lists' }, decks().map(d => {
      const b = fitted('button', d.name, bandCap, { type: 'button', className: 'band', onclick: () => deckScreen(d) });
      b.style.setProperty('--c', d.color);
      b.style.color = d.on;
      return b;
    })),
  ], undefined, true);
}

function choice(label, value, options, onpick) {
  return h('select', { 'aria-label': label, onchange: e => { onpick(options[e.target.selectedIndex][0]); save(); } },
    options.map(([v, text]) => h('option', { selected: v === value }, text)));
}
// A choice and its full stop, kept on one line.
const ending = (...args) => h('span', { className: 'ending' }, choice(...args), '.');
function settings() {
  const rounds = [1, 2, 3, 4, 5, 6].map(n => [n, plural(n, 'round')]).concat([[0, 'as many rounds as you like']]);
  return h('p', { className: 'sentence pad' },
    'Rounds last ', ending('Round length', state.seconds, TIMES, v => { state.seconds = v; }),
    ' Answer by ', ending('How to answer', state.tilt, [[true, 'tilting'], [false, 'tapping']], v => { state.tilt = v; }),
    ' Score for ', ending('Teams', state.teams.length, [[0, 'just me'], ...[2, 3, 4, 5, 6].map(n => [n, n + ' teams'])], n => {
      state.teams = Array.from({ length: n }, (_, i) => state.teams[i] ?? { name: 'Team ' + (i + 1), score: 0 });
      if (state.turn >= n) state.turn = 0;
      home();
    }),
    state.teams.length ? [' Each team plays ', ending('Rounds per team', state.rounds, rounds, v => { state.rounds = v; home(); })] : null,
    ' Sound is ', ending('Sound', state.sound, [[true, 'on'], [false, 'off']], v => { state.sound = sound.on = v; }));
}
function scoreboard() {
  const rename = (t, i) => e => { t.name = e.target.value.trim() || 'Team ' + (i + 1); e.target.value = t.name; save(); };
  const over = gameOver();
  return h('section', { className: 'scores pad', 'aria-label': 'Scores' },
    state.rounds && !over ? h('p', { className: 'roundof' }, `Round ${Math.floor(state.played / state.teams.length) + 1} of ${state.rounds}`) : null,
    over ? btn('big', 'See who won', winner) : null,
    h('ul', {}, state.teams.map((t, i) => h('li', {},
      h('input', { value: t.name, 'aria-label': `Name of team ${i + 1}`, maxlength: '24', onchange: rename(t, i) }),
      over ? null
      : i === state.turn
        ? h('span', { className: 'turn' }, 'up next')
        : btn('link turn', 'go next', () => { state.turn = i; save(); home(); }, { 'aria-label': `${t.name} go next` }),
      h('b', {}, String(t.score))))),
    state.played || state.teams.some(t => t.score) ? btn('link', over ? 'New game' : 'Reset scores', () => {
      if (!over && !confirm('Set every score back to 0?')) return;
      newGame();
      home();
    }) : null);
}

// ---------- a game of so many rounds ----------
const gameOver = () => state.teams.length > 1 && state.rounds > 0 && state.played >= state.rounds * state.teams.length;
function newGame() {
  state.teams.forEach(t => { t.score = 0; });
  state.turn = 0;
  state.played = 0;
  save();
}

const TROPHY = `<svg class="trophy" viewBox="0 0 120 120" aria-hidden="true">
  <path d="M33 24H17v9c0 13 9 22 21 22M87 24h16v9c0 13-9 22-21 22" fill="none" stroke="#3f2629" stroke-width="7" stroke-linecap="round"/>
  <path d="M30 14h60v28c0 20-13 34-30 34S30 62 30 42z" fill="#3f2629"/>
  <path d="m60 27 5 10 11 1.6-8 7.8 1.9 11L60 52.2l-9.9 5.2 1.9-11-8-7.8 11-1.6z" fill="#fbf3df"/>
  <rect x="53" y="74" width="14" height="14" fill="#3f2629"/><rect x="36" y="88" width="48" height="13" rx="2" fill="#3f2629"/>
</svg>`;

function winner() {
  const top = Math.max(...state.teams.map(t => t.score));
  const won = state.teams.filter(t => t.score === top);
  const ranked = [...state.teams].sort((a, b) => b.score - a.score);
  show(() => [
    h('header', { className: 'bar pad' }, back()),
    h('div', { className: 'pad' },
      Object.assign(h('div', {}), { innerHTML: TROPHY }).firstElementChild,
      fitted('h1', won.length === 1 ? `${won[0].name} won!` : 'It’s a tie!', titleCap, { className: 'title' }),
      h('ul', { className: 'standings' }, ranked.map(t => h('li', {}, h('span', {}, t.name), h('b', {}, String(t.score))))),
      btn('big', 'New game', () => { newGame(); goHome(); })),
  ], COLORS[0]);
  play('win');
  confetti();
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = h('canvas', { className: 'confetti', 'aria-hidden': 'true' });
  document.body.append(canvas);
  const w = innerWidth, ht = innerHeight, dpr = devicePixelRatio || 1;
  canvas.width = w * dpr;
  canvas.height = ht * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  const colors = [...COLORS.slice(1).map(c => c.color), INK, CREAM]; // not the yellow behind them
  const bits = Array.from({ length: 170 }, () => ({
    x: Math.random() * w, y: -20 - Math.random() * ht * 0.7, vx: (Math.random() - 0.5) * 2.4, vy: 1.5 + Math.random() * 3,
    turn: Math.random() * 6.3, spin: (Math.random() - 0.5) * 0.3, size: 7 + Math.random() * 6, color: colors[Math.floor(Math.random() * colors.length)],
  }));
  const began = performance.now();
  const frame = now => {
    if (!canvas.isConnected) return;
    g.clearRect(0, 0, w, ht);
    let falling = false;
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.vy = Math.min(b.vy + 0.04, 5); b.turn += b.spin;
      if (b.y < ht + 20) falling = true;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.turn);
      g.fillStyle = b.color;
      g.fillRect(-b.size / 2, -b.size * 0.35, b.size, b.size * 0.7 * Math.abs(Math.cos(b.turn * 1.7)) + 1);
      g.restore();
    }
    if (falling && now - began < 8000) requestAnimationFrame(frame); else canvas.remove();
  };
  requestAnimationFrame(frame);
}

// The part of a list the chosen level covers. Scores and unused words are kept per level.
function atLevel(list) {
  const level = list.levels?.[state.level]?.length ? state.level : 'all';
  return level === 'all' ? { ...list, level, key: list.id } : { ...list, level, key: `${list.id}:${level}`, words: list.levels[level] };
}
function levelPicker(list, current, onpick) {
  if (!list.levels) return null;
  const options = [...LEVELS.filter(l => list.levels[l].length), 'all'];
  return h('div', { className: 'levels', role: 'group', 'aria-label': 'Level' }, options.map(l =>
    btn('', l[0].toUpperCase() + l.slice(1), () => { state.level = l; save(); onpick(l); }, { 'aria-pressed': String(l === current), 'data-level': l })));
}

function deckScreen(list) {
  const mine = state.lists.some(l => l.id === list.id);
  const team = state.teams[state.turn];
  const fresh = gameOver(); // starting a round now begins a new game
  const render = () => {
    const deck = atLevel(list);
    const repick = l => { draw(render); app.querySelector(`[data-level=${l}]`).focus({ preventScroll: true }); };
    return [
    h('header', { className: 'bar pad' }, back(), h('span', {}, plural(deck.words.length, 'word'))),
    h('div', { className: 'pad' },
      fitted('h1', deck.name, titleCap, { className: 'title' }),
      h('div', { className: 'split' }, h('div', {}, h('p', { className: 'how' }, state.tilt
        ? ['Hold the phone sideways on your forehead, screen facing your friends. Tip it ', h('b', {}, 'down'), ' when you get the word, ', h('b', {}, 'up'), ' to pass.']
        : ['Hold the phone on your forehead, screen facing your friends. One of them taps ', h('b', {}, 'Got it'), ' or ', h('b', {}, 'Pass'), ' for you.']),
      needsInstall() ? h('p', { className: 'hint', style: 'color: inherit' }, 'For full screen on iPhone, tap Share in Safari, then Add to Home Screen.') : null),
      h('div', {}, levelPicker(list, deck.level, repick),
      btn('big', fresh ? `New game: ${state.teams[0].name}` : team ? `Start: ${team.name}` : 'Start', () => { if (fresh) newGame(); start(deck); }),
      state.best[deck.key] ? h('p', { className: 'how' }, `Best round so far: ${state.best[deck.key]}.`) : null,
      h('div', { className: 'links' },
        btn('link', 'Share list', () => share(list)),
        mine ? btn('link', 'Edit', () => editor(list)) : null,
        mine ? btn('link', 'Delete', () => {
          if (!confirm(`Delete “${deck.name}”? This can’t be undone.`)) return;
          state.lists = state.lists.filter(l => l.id !== deck.id);
          for (const key of [list.id, ...LEVELS.map(l => `${list.id}:${l}`)]) delete state.best[key];
          save();
          goHome();
        }) : null),
      h('details', {}, h('summary', { className: 'link' }, 'See the words'),
        h('ul', { className: 'words' }, deck.words.map(w => h('li', {}, w))))))),
    ];
  };
  show(render, list);
}

// ---------- playing ----------
// iPhone browsers give web pages no full-screen control; only an installed app gets the whole screen.
const installed = () => navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

// An iPhone home-screen app can stop getting motion readings after time in the
// background, until it is reopened. Coming back to the home screen, start afresh.
let awayAt = 0, wasAway = false;
addEventListener('visibilitychange', () => {
  if (document.hidden) { awayAt = Date.now(); wasAway = true; return; }
  if (installed() && onHome && !round && Date.now() - awayAt > 30_000) location.reload();
});

const needsInstall = () => /iPhone/.test(navigator.userAgent) && !document.documentElement.requestFullscreen
  && !navigator.standalone && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

// "Tooth fairy" in one list and "The Tooth Fairy" in another count as the same word.
const sameAs = w => w.toLowerCase().replace(/^the /, '');

async function start(deck) {
  if (round) return;
  round = new AbortController();
  const { signal } = round;
  unlock();
  // Both of these must be requested inside the tap, before anything is awaited.
  const motion = state.tilt ? askForMotion() : Promise.resolve(false);
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  const access = await motion;
  const tilt = access === 'on';
  const noSensor = () => toast(!window.isSecureContext
    ? 'Tilting needs an https:// address, so this round is played by tapping.'
    : access === 'refused'
      ? 'Motion access was turned down, so this round is played by tapping. To tilt, close cardheadz, open it again and tap Allow.'
      : wasAway && installed()
        ? 'Tilting stopped responding, so this round is played by tapping. Close cardheadz and open it again to fix it.'
        : 'No motion sensor available, so this round is played by tapping.');
  if (state.tilt && !tilt) noSensor();

  // Words already shown, in any list or level, wait until the rest of this deck has been used.
  const seen = new Set(state.seen);
  const queue = shuffle(deck.words.filter(w => !seen.has(sameAs(w))));
  const results = signal.aborted ? null
    : await playRound({ deck, queue, seconds: state.seconds, tilt, color: deck.color, on: deck.on, signal, onNoSensor: noSensor });
  round = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  const unseen = new Set(queue);
  for (const w of deck.words) unseen.has(w) ? seen.delete(sameAs(w)) : seen.add(sameAs(w));
  state.seen = [...seen];
  save();
  if (results) finishRound(deck, results);
}

function finishRound(deck, results) {
  const team = state.teams[state.turn];
  const before = team?.score ?? 0;
  const oldBest = state.best[deck.key] ?? 0;
  if (team) { state.turn = (state.turn + 1) % state.teams.length; state.played += 1; }
  const over = gameOver();

  const says = { correct: 'got it', pass: 'passed', time: 'ran out of time' };
  const render = () => {
    const score = results.filter(r => r.result === 'correct').length;
    if (team) team.score = before + score;
    state.best[deck.key] = Math.max(oldBest, score);
    save();
    const next = state.teams[state.turn];
    const verdict = team ? state.teams.map(t => `${t.name} has ${t.score}`).join(', ') + '.'
      : !oldBest ? `Out of ${plural(results.length, 'word')}.`
      : score > oldBest ? `New best here. It was ${oldBest}.`
      : `Best here: ${oldBest}.`;
    return [
      h('header', { className: 'bar pad' }, back(), btn('link', deck.level === 'all' ? deck.name : `${deck.name}, ${deck.level}`, () => deckScreen(decks().find(d => d.id === deck.id)))),
      h('div', { className: 'pad' },
        fitted('h1', `${score} right`, titleCap, { className: 'total' }),
        h('p', { className: 'verdict' }, verdict),
        over ? btn('big', 'See who won', winner) : btn('big', next ? `Next: ${next.name}` : 'Play again', () => start(deck)),
        results.length ? h('p', {}, 'Wrong call? Tap a word to change it.') : null,
        h('ul', { className: 'results' }, results.map((r, i) => h('li', {},
          h('button', {
            type: 'button',
            'aria-pressed': String(r.result === 'correct'),
            onclick: () => {
              r.result = r.result === 'correct' ? 'pass' : 'correct';
              const y = scrollY;
              draw(render);
              scrollTo(0, y);
              app.querySelectorAll('.results button')[i].focus({ preventScroll: true });
            },
          }, h('span', { className: 'w' }, r.word), h('span', { className: 's' }, says[r.result])))))),
    ];
  };
  show(render, deck);
}

// ---------- adding, editing and sharing lists ----------
function editor(deck, draft = deck) {
  const name = h('input', { value: draft?.name ?? '', maxlength: '40', autocomplete: 'off' });
  const words = h('textarea', { spellcheck: 'false', placeholder: 'One per line' });
  words.value = draft ? formatWords(draft) : '';
  const count = h('span');
  const submit = h('button', { type: 'submit', className: 'big' });
  const isUrl = () => /^https?:\/\/\S+$/i.test(words.value.trim());
  const update = () => {
    const n = isUrl() ? 0 : parseList(words.value).words.length;
    count.textContent = n ? `Words (${n})` : 'Words';
    submit.textContent = isUrl() ? 'Fetch list' : 'Save list';
  };
  words.oninput = update;
  const fill = list => {
    if (!list.words.length) return toast('No words found in that. Put one word or phrase on each line.');
    words.value = formatWords(list);
    if (list.name && !name.value.trim()) name.value = list.name.slice(0, 40);
    update();
  };
  const file = h('input', { type: 'file', accept: '.txt,.csv,.json,text/plain,text/csv,application/json', 'aria-label': 'Open a file' });
  file.onchange = async () => {
    const f = file.files[0];
    if (f) fill(parseList(await f.text(), f.name));
    file.value = '';
  };

  async function fetchList() {
    const url = words.value.trim();
    submit.disabled = true;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(res.status);
      if (/text\/html/.test(res.headers.get('content-type') ?? '')) toast('That link is a web page, not a plain word list. Link to the raw file instead.');
      else fill(parseList(await res.text(), new URL(url).pathname));
    } catch { toast('Couldn’t fetch that link. The site may block other pages from reading it. Copy the words and paste them here.'); }
    submit.disabled = false;
  }
  const onsubmit = e => {
    e.preventDefault();
    if (isUrl()) return fetchList();
    const list = parseList(words.value);
    const title = name.value.trim() || list.name;
    if (!title) { name.focus(); return toast('Give the list a name.'); }
    if (!list.words.length) { words.focus(); return toast('Add at least one word.'); }
    const saved = { id: deck?.id ?? 'my-' + Date.now().toString(36), name: title.slice(0, 40), words: list.words, levels: list.levels };
    state.lists = deck ? state.lists.map(l => l.id === deck.id ? saved : l) : [saved, ...state.lists];
    save();
    deckScreen(decks().find(d => d.id === saved.id));
  };
  update();
  show(() => [
    h('header', { className: 'bar pad' }, back()),
    h('form', { className: 'pad', onsubmit },
      h('h1', {}, deck ? 'Edit list' : draft ? 'Someone sent you a list' : 'Add a list'),
      h('label', { className: 'field' }, h('span', {}, 'Name'), name),
      h('label', { className: 'field' }, count, words),
      h('p', { className: 'hint' }, `Type or paste words, up to ${MAX_WORD} characters each. You can also paste a link to a list, or `,
        h('span', { className: 'filepick link' }, 'open a file', file), ' (.txt, .csv or .json). For levels, put ## Easy, ## Medium or ## Hard on a line above the words.'),
      submit),
  ]);
}

async function share(deck) {
  try {
    const url = `${location.origin}${location.pathname}#list=${await encodeShare(deck)}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: deck.name, url });
    await navigator.clipboard.writeText(url);
    toast('Link copied. Anyone who opens it gets this list.');
  } catch (e) {
    if (e.name === 'AbortError') return;
    try {
      await navigator.clipboard.writeText(formatList(deck));
      toast('Couldn’t make a link, so the words were copied instead.');
    } catch { toast('This browser won’t share or copy from here. Open “See the words” and copy them by hand.'); }
  }
}

async function openShared() {
  const code = location.hash.match(/^#list=([\w-]+)/)?.[1];
  if (!code) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const list = await decodeShare(code);
    if (!list.words.length) throw new Error('empty');
    editor(undefined, list);
  } catch { toast('That link is damaged or incomplete. Ask for it again.'); }
}
addEventListener('hashchange', openShared);

// ---------- go ----------
async function loadBuiltIn() {
  const get = async (path, tries = 3) => {
    try {
      const res = await fetch(path);
      if (!res.ok) throw new Error(path);
      return await res.text();
    } catch (e) {
      if (tries <= 1) throw e;
      await new Promise(r => setTimeout(r, 300));
      return get(path, tries - 1);
    }
  };
  const ids = JSON.parse(await get('lists/index.json'));
  // One file that will not load should not take the others with it.
  const loaded = await Promise.all(ids.map(id => get(`lists/${id}.txt`).then(text => ({ id, ...parseList(text) }), () => null)));
  return { lists: loaded.filter(Boolean), complete: !loaded.includes(null) };
}

sound.on = state.sound;
if (history.state?.deep) history.replaceState(null, '');
const [{ lists, complete }] = await Promise.all([loadBuiltIn().catch(() => ({ lists: [], complete: false })), fontsReady()]);
builtIn = lists;
if (!complete) toast(`${lists.length ? 'Some' : 'The'} built-in lists didn’t load. Check your connection and reload.`);
home();
await openShared();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
