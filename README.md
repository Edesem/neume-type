# NeumeType

A [Monkeytype](https://monkeytype.com)-style typing drill for Byzantine chant neumes, using the keyboard shortcuts of [Neanes](https://github.com/neanes/neanes).

**Play it at [neumetype.vercel.app](https://neumetype.vercel.app).** You need a physical keyboard.

![The test screen, with the drill, time, shortcuts and repeats settings above three rows of neumes](docs/screenshots/practice.png)

## How to play

1. Type the highlighted neume with its Neanes shortcut. For `S + L`, hold `S` and press `L`.
2. A correct key moves to the next neume. A wrong key counts as an error and shows the neume's name and shortcut until you get it right.
3. The clock starts at your first key. When time is up you see your neumes per minute, accuracy, the hardest neumes of the run and your weakest neumes of all time.

Click **Restart** or the title to start again.

Shortcuts go by the **physical key positions of a US keyboard layout**, whatever layout your system is set to. The [Neanes keyboard guide](https://neanes.github.io/neanes/guide/keyboard.html) lists them all.

## Settings

Changing a setting restarts the test. Your choices are remembered.

| Setting | Choices | Default |
|---|---|---|
| Drill | see below | `all` |
| Time | 15, 30, 60 or 120 seconds | 30 |
| Shortcuts | show the current neume's shortcut from the start (these runs set no personal best) | off |
| Repeats | whether the same neume can come twice in a row | on |

### Drills

| Drill | Neumes | What it covers |
|---|---|---|
| `all` | 61 | every character of quantity |
| `plain` | 28 | quantity characters with no letter modifier (`Shift` is allowed) |
| `R` | 13 | kentēmata |
| `S` | 5 | quantity modifier 1 |
| `D` | 4 | quantity modifier 2 |
| `F` | 7 | quantity modifier 3 |
| `B` | 4 | rests (temporal augmentation) |
| `V` | 11 | characters of quality |
| `T` | 18 | fthoras |

Neumes are drawn at random, weighted so that common ones come up more often than rare ones. [`docs/neume-weights.md`](docs/neume-weights.md) lists how each quantity neume is classed. The `V` and `T` drills draw evenly and are not part of `all`.

## Privacy

There are no accounts, no backend and no analytics. Settings, personal bests and per-neume statistics stay in your browser's `localStorage`, and **Reset saved progress** clears them.

## Development

Built with Vite, React and TypeScript, tested with Vitest and Playwright. Use Node.js 24, the version CI runs.

```sh
git clone https://github.com/Edesem/neume-type.git
cd neume-type
npm install
npm run dev          # http://localhost:5273
```

The end-to-end tests need a Chromium build, installed inside the project:

```sh
PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium
```

| Command | What it does |
|---|---|
| `npm run dev` | run the development server |
| `npm run typecheck` | type-check |
| `npm run lint` | lint |
| `npm test` | unit tests |
| `npm run e2e` | end-to-end tests (port 5275, so a running dev server is fine) |
| `npm run build` | type-check and build the static site into `dist/` |
| `npm run check` | all of the above checks; the pre-commit hook runs this |
| `npm run screenshots` | regenerate `docs/screenshots/` |

Two URL parameters help with testing: `?seed=1` makes the draw repeatable, and `?debug` shows the error and attempt counts and every glyph.

### Layout

| Path | Contents |
|---|---|
| `src/data/keymap.ts` | the neumes and their shortcuts, as data only |
| `src/core/` | chord detection, scoring, sampling and the saved-progress schema, with no React or DOM imports |
| `src/ui/` | the React layer, and the only code that touches `localStorage` |
| `public/fonts/` | the bundled fonts and their licences |
| `e2e/` | Playwright tests that send real key events |
| `e2e-screenshots/` | the screenshot script |

### Contributing

[`SPEC.md`](SPEC.md) defines the behaviour; read it and [`lessons-learned.md`](lessons-learned.md) before changing code. Work test-first, with one branch and pull request per task and [conventional commits](https://www.conventionalcommits.org). The full rules are in [`CLAUDE.md`](CLAUDE.md).

Two rules matter in particular:

- **Never guess a shortcut.** Check it against the published Neanes guide, and mark anything unverified.
- **Do not copy code or assets from Neanes or Monkeytype**, which are GPL-3.0.

Found a bug or a wrong shortcut? [Open an issue](https://github.com/Edesem/neume-type/issues).

## Credits and font licences

- Shortcuts and the neume font come from [Neanes](https://github.com/neanes/neanes). The font is distributed through [SBMuFL](https://github.com/neanes/sbmufl) under the [SIL Open Font License 1.1](public/fonts/OFL.txt).
- The title is set in [Lexend Deca](https://github.com/googlefonts/lexend), under the [SIL Open Font License 1.1](public/fonts/OFL-LexendDeca.txt).
- The look and feel are inspired by [Monkeytype](https://monkeytype.com). No Monkeytype code or assets are used.

If you host the built site yourself, keep each licence file beside its font.
