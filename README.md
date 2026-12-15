# cardheadz

A forehead word game for one phone. No build step, no server code, no accounts. Word lists and scores stay on the phone.

    npm start    # http://localhost:8080
    npm test

On a computer, ↓ is correct, ↑ is pass, Esc pauses.

## Playing on a phone

Phones only share tilt readings with pages served over **https**. Opening `http://192.168.x.x:8080` on a phone works, but rounds fall back to tapping. To tilt, put this folder on any static https host (GitHub Pages, Netlify, Cloudflare Pages). All paths are relative, so a subfolder is fine.

Rounds go full screen by themselves where the browser allows it. On iPhone, add the page to the home screen to get that. After the first visit it works offline.

## Word lists

Built-in lists are `lists/*.txt`: a `# Name` line, then one word or phrase per line under `## Easy`, `## Medium` and `## Hard` headings. Headings are optional, and work in your own lists too. To add one, create the file and put its name in `lists/index.json`.

In the app, "Add a list" takes pasted text, a link, or a .txt, .csv (first column) or .json file (`["a", "b"]` or `{"name": "", "words": []}`). "Share list" packs the whole list into the link.

## Tuning the tilt

The angles are constants at the top of `js/tilt.js`.

## Files

- `js/tilt.js`: sensor angles to correct / pass
- `js/fit.js`: stretches words to fill the screen
- `js/game.js`: one round
- `js/app.js`: every other screen, saved state
- `js/words.js`: list parsing and share links
- `sw.js`: offline copy

The typeface is Anybody (SIL Open Font License, `fonts/OFL.txt`).
