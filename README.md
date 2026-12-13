# Daily Workspace

A quiet space to plan, focus, and reflect. A responsive, English-language frontend based on **ISSUE 02 — Daily Workspace** in Figma.

## Run in VS Code

Open this project folder in VS Code. Run **Terminal → Run Task → Daily Workspace: start** (or the default build task, `⌘⇧B`). Open **http://127.0.0.1:5173**.

Alternatively, run this in the integrated terminal:

```sh
python3 scripts/serve.py
```

The project uses HTML, CSS and native JavaScript modules. There are no npm dependencies and no build step. Python 3 is only used for the local development server. The VS Code Live Server extension also works. Use an HTTP server rather than opening `index.html` as a `file://` URL.

## Included

- Welcome with a time-aware greeting and a reduced-motion alternative.
- `set up today` opens a sign-in dialog that slides up over a blurred background. Continue as a guest enters Home; Google sign-in remains disabled. Escape, the close button and a backdrop click dismiss the dialog.
- Home menu with a short selection transition.
- Today: three fixed priorities, bonus inputs revealed one at a time with Add, editable text, completion without strikethrough or reordering.
- Calendar: month navigation, date selection, today/selected/planned states, chronological events, a simple time-and-text entry row, editing, removal and undo. Time uses separate 00–23 hour and 00–59 minute selectors; the timeline also uses 24-hour notation.
- Review: today's blank/gratitude notes at the top, followed by a date selector that starts on yesterday and also includes today. Selected-day priorities are read-only; journal edits save to their date, and both views stay in sync when today is selected.
- Account: a guest state with the flower mark, `Guest mode`, a browser-only storage explanation, and an explicitly disabled Google sign-in control.
- Local browser persistence, separate daily records, and a notice if saving is unavailable.
- Desktop vertical masthead, mobile header/back navigation, keyboard focus states, labelled controls, and reduced-motion support.

## Project structure

```text
index.html               Semantic document shell
styles/main.css          Design tokens, BEM components, responsive layouts
styles/fonts.css         Self-hosted Noto Serif TC and Special Elite
scripts/app.js           Views, navigation and interaction
scripts/sign-in.js       Modal entrance, dismissal and guest continuation
scripts/dates.js         Local calendar date utilities
scripts/brand-rail.js    Font-aware fitting of the vertical brand label
scripts/store.js         State validation and local browser persistence
scripts/serve.py         Local development server
images/                  Figma textures/marks and the supplied sign-in photograph
fonts/                   Bundled font files and licenses
docs/figma/              Figma reference screenshots
tests/workspace.test.js  Date, state and persistence regression checks
tests/responsive.html   Side-by-side 1440, 402 and 320 px visual checks
.vscode/                 VS Code task and editor settings
```

CSS uses `block__element--modifier`, for example `task-row__input`, `task-row--done`, and `calendar__day--selected`. JavaScript uses `data-*` hooks rather than styling classes to represent application actions. User-entered text is escaped before being inserted into HTML.

## Design decisions

The user's request takes precedence over the attached design document: the UI is English throughout, and Google authentication is deferred. Review follows the updated reference: today's journal appears first, then a divider, a compact date selector, and the selected day's tasks and reflections. The lower section defaults to yesterday whenever Review is opened and accepts today or any earlier date; changing the selected date leaves the top editor on today. When today is selected below, both sets of reflection fields update together. In Calendar, Add something else toggles a single row containing time, text and Add, with no category selection. The form clears after saving. Editing an existing event keeps Save, Remove and Cancel controls.

The paper textures, flower and sun are exported from the supplied Figma file. Noto Serif TC is bundled for primary text, and Special Elite for dates and times. Both load from `fonts/` through `styles/fonts.css`, with no external font or CDN requests. Text entered by the user can be in any language. Font sources and licenses are listed in `fonts/README.md`.

The sign-in photograph is the user-supplied `george-hoza-gX-3XXBSIvo-unsplash.jpg`, copied unchanged to `images/sign-in-meadow.jpg` and cropped for display with CSS. The dialog uses native modal semantics, keeps the background inert, and respects reduced motion. Its Privacy Policy disclosure describes the current local guest mode; automatic registration copy is deferred until authentication exists.

Data is stored in `localStorage` under `daily-workspace.v1`, scoped to this browser and origin. It is not synced, encrypted, or sent to a server. Clearing site data removes it; switching the local hostname or port creates a separate workspace. No Google login, Google Calendar sync, backend, analytics or sample user records are included.

Account currently presents every visitor as a guest. The former local display-name editor has been removed; previously stored names remain in the data for compatibility but are not displayed or used as an authenticated identity. Daily records keep the existing storage key and schema.

The current stored schema is version 2, using the original storage key to retain existing data. Version 1 records migrate on load: trailing empty bonus placeholders are removed, written tasks keep their positions, and newly added blank rows are preserved in version 2.

## Checks

With Node.js installed:

```sh
npm test
```

On this machine, Node.js is also available at:

```sh
/Applications/ChatGPT.app/Contents/Resources/node --test tests/workspace.test.js
```

Manually check welcome → sign-in dialog → guest → home → each page, dialog dismissal and focus return, keyboard containment, privacy expansion, adding/completing priorities, adding/editing/removing/restoring an event, future calendar dates, past reflections, reload persistence, keyboard navigation, and widths of 320, 402, 768, 1024 and 1440 px. Google sign-in is intentionally disabled until authentication is implemented.

Open `http://127.0.0.1:5173/tests/responsive.html` for the 1440, 402 and 320 px comparison frames. See `docs/validation.md` for the checks completed during implementation.
