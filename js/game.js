// One round: wait for the forehead, count down, play, call time.
import { fit } from './fit.js';
import { TiltDetector } from './tilt.js';
import { shuffle } from './words.js';
import { play } from './sound.js';

const stage = document.getElementById('stage');
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls ?? '', textContent: text ?? '' });
const button = (text, onclick, cls) => Object.assign(el('button', cls, text), { type: 'button', onclick });

// Must be called from a tap: iOS only shows its motion prompt then.
// 'on', 'refused', or 'none' when there is no sensor to ask for.
export async function askForMotion() {
  const E = window.DeviceOrientationEvent;
  if (!E || !window.isSecureContext) return 'none';
  if (typeof E.requestPermission !== 'function') return 'on';
  // An unanswered prompt is not a no: if no readings arrive, the round falls back to tapping.
  try { return await E.requestPermission() === 'denied' ? 'refused' : 'on'; } catch { return 'none'; }
}

// queue: words not shown in earlier rounds, changed in place.
// Resolves to [{word, result: 'correct' | 'pass' | 'time'}], or null if called off.
export function playRound({ deck, queue, seconds, tilt, color, on: textColor, signal, onNoSensor }) {
  return new Promise(resolve => {
    const detector = new TiltDetector();
    const results = [];
    const total = seconds * 1000;
    let phase = 'wait', left = total, last = 0, word = null, shown = '', sawSensor = false;
    let flashTimer = 0, countTimer = 0, sensorTimer = 0, lock = null, side = 0, lastTick = 0, ended = false;

    const face = el('div', 'face'), text = el('div'), clock = el('span', 'clock');
    const drain = el('div', 'drain'), under = el('div', 'under');
    const pauseBtn = button('Cancel', () => phase === 'wait' || phase === 'count' ? finish(null) : pause());
    const top = el('div', 'top'), tap = el('div', 'tap');
    face.append(text);
    top.append(pauseBtn, clock);
    tap.append(button('Pass', () => answer('pass')), button('Got it', () => answer('correct')));
    stage.replaceChildren(top, face, drain, under, tap);
    stage.style.setProperty('--c', color);
    stage.style.setProperty('--on', textColor);
    stage.hidden = false;
    document.body.classList.add('playing');

    // ---- layout ----
    function layout() {
      const w = innerWidth, h = innerHeight;
      // Rotation lock leaves the page portrait while the phone is sideways, so turn the stage ourselves.
      const turn = tilt && sawSensor && h > w && side;
      stage.style.width = (turn ? h : w) + 'px';
      stage.style.height = (turn ? w : h) + 'px';
      stage.style.transform = !turn ? '' : side > 0 ? `translateX(${w}px) rotate(90deg)` : `translateY(${h}px) rotate(-90deg)`;
      if (shown) fit(text, shown, face.clientWidth, face.clientHeight);
    }
    function show(next, look) {
      shown = next;
      const before = phase === 'wait' || phase === 'count';
      stage.className = look + (!tilt && (phase === 'play' || phase === 'flash') ? ' tapping' : '');
      tap.hidden = tilt || phase !== 'play';
      drain.hidden = clock.hidden = before || phase === 'over';
      under.hidden = phase !== 'wait';
      pauseBtn.hidden = phase === 'over';
      pauseBtn.textContent = before ? 'Cancel' : 'Pause';
      layout();
    }

    // ---- stages of the round ----
    function wait() {
      phase = 'wait';
      under.replaceChildren(button('Not starting? Tap here to play by touch', playByTouch, 'link'));
      show('Phone to forehead', 'wait');
    }
    function playByTouch() {
      tilt = false;
      count(3);
    }
    function count(n) {
      phase = 'count';
      if (n === 0) {
        play('go');
        detector.go();
        last = performance.now();
        return nextWord();
      }
      play('tick');
      show(String(n), 'count');
      countTimer = setTimeout(count, 900, n - 1);
    }
    function nextWord() {
      if (results.length >= deck.words.length) return over('That’s all of them');
      if (!queue.length) {
        const used = new Set(results.map(r => r.word));
        queue.push(...shuffle(deck.words.filter(w => !used.has(w))));
      }
      word = queue.shift();
      phase = 'play';
      show(word, 'play');
      tick();
    }
    function answer(result) {
      if (phase !== 'play') return;
      results.push({ word, result });
      word = null;
      phase = 'flash';
      play(result);
      show(result === 'correct' ? 'Yes!' : 'Pass', result);
      // By tilt, the next word waits until the phone is upright and readable again.
      if (!tilt) flashTimer = setTimeout(nextWord, 450);
    }
    function over(message) {
      if (word) results.push({ word, result: 'time' });
      word = null;
      phase = 'over';
      clearTimeout(flashTimer);
      play('time');
      show(message, 'time');
      setTimeout(finish, 1800, results);
    }
    function pause() {
      if (phase !== 'play' && phase !== 'flash') return;
      clearTimeout(flashTimer);
      const resumeTo = phase;
      phase = 'paused';
      const sheet = el('div', 'paused');
      sheet.append(
        button('Keep going', () => {
          sheet.remove();
          last = performance.now();
          phase = resumeTo;
          detector.go();
          if (resumeTo === 'flash') nextWord();
          keepAwake();
        }, 'big'),
        button('End the round', () => { sheet.remove(); over('Time!'); }, 'link'));
      stage.append(sheet);
      sheet.firstChild.focus();
    }
    function finish(value) {
      if (ended) return;
      ended = true;
      for (const t of [flashTimer, countTimer, sensorTimer]) clearTimeout(t);
      clearInterval(ticker);
      listeners.abort();
      lock?.release().catch(() => {});
      stage.hidden = true;
      stage.replaceChildren();
      document.body.classList.remove('playing');
      resolve(value);
    }

    // ---- clock ----
    function tick() {
      if (phase !== 'play' && phase !== 'flash') return;
      const now = performance.now();
      left -= now - last;
      last = now;
      const s = Math.max(0, Math.ceil(left / 1000));
      clock.textContent = s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : s;
      drain.style.transform = `scaleX(${Math.max(0, left / total)})`;
      if (left <= 0) return over('Time!');
      if (s <= 5 && s !== lastTick) { lastTick = s; play('tick'); }
    }
    const ticker = setInterval(tick, 100);

    async function keepAwake() {
      try { lock = await navigator.wakeLock?.request('screen') ?? null; } catch { lock = null; }
      if (ended) lock?.release().catch(() => {});
    }

    // ---- input ----
    const listeners = new AbortController();
    const on = (target, type, fn) => target.addEventListener(type, fn, { signal: listeners.signal });
    on(window, 'resize', layout);
    on(window, 'deviceorientation', e => {
      if (!tilt || e.beta === null || e.gamma === null) return;
      sawSensor = true;
      const event = detector.feed(e.beta, e.gamma, performance.now());
      if (detector.side !== side) { side = detector.side; layout(); }
      if (event === 'ready' && phase === 'wait') count(3);
      else if (event === 'correct' || event === 'pass') answer(event);
      else if (event === 'upright' && phase === 'flash') nextWord();
    });
    on(window, 'keydown', e => {
      if (e.repeat) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (phase !== 'play') return;
        answer(e.key === 'ArrowDown' ? 'correct' : 'pass');
        clearTimeout(flashTimer);
        flashTimer = setTimeout(nextWord, 450);
      } else if (e.key === 'Escape') pauseBtn.click();
    });
    // Esc or a swipe out of full screen pauses, so the round is not lost.
    on(document, 'fullscreenchange', () => { if (!document.fullscreenElement) pause(); });
    on(document, 'visibilitychange', () => { if (document.hidden) pause(); });
    on(signal, 'abort', () => finish(null));

    keepAwake();
    if (tilt) {
      wait();
      // Laptops accept the listener but never send a reading. A phone's sensor can take a moment to wake.
      sensorTimer = setTimeout(() => { if (!sawSensor && phase === 'wait') { onNoSensor(); playByTouch(); } }, 3000);
    } else count(3);
  });
}
