# Finite State Machine Designer

Draw a finite state machine on squared paper, type a word, and watch a brass ring walk your arrows
until the stamp says Accepted or Rejected, and why.

It runs entirely in the browser. Nothing you draw is sent anywhere.

## What it does

- Draw states, arrows, loops and a start arrow with mouse, touch or keyboard. Undo and redo.
- Label with subscripts (`S_1`) and Greek letters (`\beta`). An arrow can carry several letters: `0, 1`.
- Run a word step by step, forward and back. When a letter allows more than one move, or an arrow
  carries `ε`, the ring splits and follows every way at once.
- See the arrows as a table, and a list of checks: no start, missing or double arrows, states no word
  can reach.
- Keep the drawing in the browser, share it as a link, or save it as PNG, SVG, LaTeX or a file.

## Run it

Needs Node 22.12 or newer.

```
npm install
npm run dev          # http://127.0.0.1:4395
npm run build        # checks types, then writes dist/
npm run preview      # serves dist/ with the live site's security headers
npm run lint
npm run typecheck
npm test
npm run test:page    # draws and runs machines in Microsoft Edge; needs a build first
npm run test:latex   # compiles exported LaTeX; needs pdflatex and xelatex
```

Netlify builds it with the settings in `netlify.toml`.

## How it is built

TypeScript and Vite, with no framework and nothing but its own code in the page.

- `src/core/` holds the machine and its rules. It knows nothing about the page, apart from
  `storage.ts` and `png.ts`, which need the browser.
- `src/ui/` draws and listens.

Some choices worth knowing:

- **Running** (`run.ts`) keeps the set of states the machine could be in, so deterministic and
  non-deterministic machines take the same path. It returns every movement as data; the page only
  plays it. The tests compare 20,000 runs on random machines with a second, separately written checker.
- **Undo** (`history.ts`) is three plain values, past, now and future, and functions that return new ones.
- **Links** (`share.ts`) hold the whole machine in a few dozen bytes with a check number, so a link that
  was cut short is refused instead of opening a wrong machine. Opening a link stores nothing by itself.
  A machine larger than 150 states, 400 arrows, 300 different characters or 12,000 characters of link is
  not shared this way, so every link opens quickly; the page offers a machine file instead.
- **Two tabs** (`keeper.ts`). When another tab has saved a different machine, this one asks before
  replacing it.
- **Everything from outside**, a link, a file or browser storage, goes through `clean.ts` first.
- **Older drawings.** The 2022 version of this site kept drawings under the key `fsm`. They are read and
  brought over (`legacy.ts`), and the original is left untouched.
- **LaTeX** (`latex.ts`) writes a complete TikZ document. Labels are escaped, so they cannot act as
  commands. Letters outside Western European scripts and Greek, such as Arabic, need XeLaTeX.

## Limits

Each character on an arrow is one letter, so an arrow cannot read a whole word such as `push`.
A machine has one start state. Converting to a deterministic machine and minimising are not included.

## Credits

Made by Mohammad Zaytoun, 2022, with thanks to Dr. Fatima Abdallah.

Based on [Evan Wallace's Finite State Machine Designer](https://madebyevan.com/fsm/), MIT licence.
The 2022 version of this site was a copy of his code. This version was written anew and contains none of
it; the way of drawing (double-click for a state, Shift-drag for an arrow, `S_1` and `\beta`) is his idea.
