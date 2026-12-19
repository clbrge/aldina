# Changelog

All notable changes to Aldina are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/) · Versioning: [SemVer](https://semver.org/).

## [0.5.1] — Failed checks in the CLI, and a default theme for every class

### Changed
- The README is rewritten around a first run. The reference for `aldina serve` moves to `SERVICE.md`,
  which is in the package. Its image is drawn from the README's own example by `scripts/readme-image.js`.
- The default theme is `basel`, which covers all five classes. It was `oxford`, which covers letters and
  decks only, so a folio, a brief or a ledger without `--theme` stopped with an error. A letter or a deck
  made without `--theme` now looks different; `--theme oxford`, or `"default": "oxford"` in `config.json`,
  keeps the old look.

### Fixed
- The CLI prints each failed check, with its detail, under `REJECTED`. The reasons were only in `--json`.
- A rejected document of one class gives no PDF from `run()`, and no `project` line in the trace. The CLI
  and the service already kept that PDF back.

## [0.5.0] — Footnotes, and ChoirMark 0.5

### Added
- Footnotes are set by the engine, the same way under every theme: smaller notes after the text, under a
  short rule, numbered, with no "Footnotes" heading and no back link. In a deck, they are the last slide.
  A theme can restyle them (THEME-AUTHORING.md, §2).

### Fixed
- A footnote in a composed document no longer stops the render. Each segment carries its own notes,
  numbered from 1.
- In a ledger, a footnote mark after a figure is not read as part of the figure: `$500[^1]` was read as
  5001, and the document was rejected.
- In a ledger with footnotes, the totals the engine computes come before the notes.

### Changed
- ChoirMark 0.5: a class it does not define, and a `line-items` with no table in it, are errors. `POST
  /parse` gives its message for an unknown class, with the line and column.

## [0.4.0] — The render service takes a theme in the request

### Added
- `POST /render` and `POST /forme` take `theme` as the theme itself, `{ "files": { "theme.yaml": "…",
  "tokens.css": "…", "letter.css": "…" } }`: the files a theme directory holds, as text, keyed by
  file name. A caller that keeps its theme with its own content sends it, with no image to rebuild.
  A sent theme is read by the same rules as a directory and gives the same forme and the same PDF.
  Its name need not be in `ALDINA_SERVE_THEMES`, and the answer's `theme` is the `name` in its
  `theme.yaml`. Only `theme.yaml` and `*.css` are taken, with no path in a name; another file, a
  missing `theme.yaml` or name, and a manifest that lists `assets` are refused with 400. `</style>`
  in its CSS is refused as for any theme, and the service has no override.

### Fixed
- `aldina serve` finds the themes in `ALDINA_THEME_DIR`. It passed no theme directory to the
  renderer, so a name on the allowlist that was not a built-in theme was answered "theme not found".

### Changed
- The service refuses a document whose class a theme's `theme.yaml` does not list in `classes`, as
  `aldina <source>` does: 422, naming the classes the theme covers. A theme that lists none is tried
  as before.
- `theme.yaml` is read as YAML. A manifest that is not valid YAML, or whose `classes` is not a list,
  is now an error naming the file; it was read line by line and a malformed one passed.

## [0.3.0] — A deterministic render service, and a resolve that keeps what the author wrote

### Changed
- **`aldina serve` makes no model calls.** `POST /render` now takes `{ cmk, theme }` — a resolved
  document only — where it took `{ source, theme, from }` and resolved loose markdown with a model.
  `ALDINA_SERVE_MODEL` is gone. A caller that sent loose markdown now resolves it first: `/assign`
  for the deterministic half, its own model for the rest.
- `aldina <source> --json` writes the document as well as the report. It reported a `dest` it had
  never written.
- An option `aldina <source>` does not know is an error. A mistyped flag's value was taken as the
  destination.
- Ledger money is read with the locale's own decimal separator, for any locale. An unknown locale,
  or one that writes digits other than 0-9, is an error.
- ChoirMark 0.3.0 (`^0.3.0`). Trailing whitespace inside a `::role[label]` is kept, and a role name
  may hold non-ASCII letters, so `:::résumé` is read as a role and checked against the class
  vocabulary where it was left as text.
- mohdel 4.13.0 (`^4.13.0`), from 0.121.1. The resolver now refuses a model reply that did not
  complete — cut by the output budget, or blocked — where it used whatever text had arrived.

### Added
- `POST /assign` with `{ source, class? }` — the roles Aldina assigns on its own: the `.cmk`, each
  block's role and confidence, the indexes left to decide (`residual`) and the class vocabulary.
- `POST /parse` with `{ cmk }` — whether a document is valid, and why not.
- `POST /forme` with `{ cmk, theme }` — the composed HTML, not gated: `formes: [{ klass, paged, html }]`,
  one per segment of a composed document. `POST /render` returns the same `formes`, the HTML the gate
  judged, and a composed document's findings carry the `segment` index they belong to.
- `formes()` (`src/run.js`) — compose without gating, the function behind `/forme`.
- The gate's **glyphs** check: a character no font of the theme or the system holds — one that would
  print as an empty box — is a rejection naming the characters. Japanese set in a Latin-only theme on
  a machine without a CJK font was admitted as a page of boxes.
- The service reads ledger editions from `ALDINA_EDITION_DIR`, as the CLI does, and `/health` lists
  them. It had none, so a ledger naming an edition could not be rendered through it.
- The `Dockerfile` installs `fonts-noto-cjk`, and builds on Node 26.
- `aldina <source> --pdf -` writes the PDF to stdout, as the help said it did.

### Fixed
- Resolve wrote front matter back unquoted, so a value holding `: ` or ` #` (`title: "Q3: results"`)
  gave a `.cmk` that no longer parsed. Every key of the source's front matter is now carried, where
  only a fixed list was.
- Resolve rewrote a directive the author had written whenever the document also held a loose block:
  its attributes were dropped (`:::figure{#fig:a}` lost its id, so the reference to it no longer
  resolved), the blank lines inside it became hard breaks, and a nested directive was flattened. It
  is now kept as written.
- Ledger money in a locale other than `en-US`, `en-GB`, `de-DE` and `fr-FR` was read as US format
  without a word: `1.234,56 €` under `it-IT` was read as 1.23.
- `--edition-dir <dir>` was read after the positional arguments, so the directory was taken as the
  destination.
- `--theme` skipped the config file, so a theme in the config's `themeDirs` was not found when named.
- Every render left Chromium's profile directory in the temp folder: it was removed while Chromium
  was still closing. A failed launch left one too. Chromium exiting at start is now reported at once
  with what it printed, where it waited 30 seconds for "timed out".
- `POST /render` returned a PDF no reader could open: the bytes were joined as decimal numbers with
  commas where base64 was meant.
- The service answered a body over the limit by dropping the connection; it now answers 413.
- `/assign` and `/parse` accepted a class that is not a ChoirMark class.
- `ulm` set a brief zone it does not name in a half-width cell, where a large stat overflowed; such a
  zone now takes the full width.

## [0.2.1] — Fix pagedjs resolution when installed as a dependency

### Fixed
- The gate located pagedjs at a path relative to Aldina's own directory, which only exists when Aldina
  is the root package. Installed from npm the polyfill is hoisted above it, so loading `src/run.js`
  threw `ENOENT … node_modules/aldina/node_modules/pagedjs/dist/paged.polyfill.js` and 0.2.0 was
  unusable as a dependency. The package root is now found through Node's own resolver, which holds
  whether pagedjs sits beside Aldina or above it.

## [0.2.0] — The working engine

### Added
- The **CLI** (`aldina`), verbless-primary: `aldina <source.cmk> [dest]` makes a document, `aldina
  resolve <loose.md>` writes a resolved `.cmk`, `aldina themes` lists what is installed, `aldina serve`
  runs the render service. Theme search path via `--theme-dir` / `ALDINA_THEME_DIR` / config `themeDirs`.
- `run()` and `resolveDoc()` (`src/run.js`) — the programmatic entry points the hosted API calls
  directly, never through the CLI.
- All five document classes end to end — **letter · folio · deck · ledger · brief** — plus `composed`,
  which renders each segment as its own forme at its class's paper size and concatenates the PDFs.
- **The gate** (`src/harness/`): a network-blocked headless-Chromium render (`data:`/`about:`/`blob:`
  only) and the checks that admit a page — *fit*, *contrast* (WCAG AA against the rendered background),
  *min-font*, *window-fit*, *reconcile*, *complete*, *reference* (no unresolved cross-reference) and
  *resource* (nothing fetched from the network, so a theme that is not self-contained is refused).
  Paginated formes are measured page by page.
- **Ledger arithmetic** (`src/ledger/`) — line items, totals, tax and edition-specific money handling;
  the totals identity is enforced by the gate's reconcile check, not by the theme.
- **Cross-reference and citation resolution** (`src/xref.js`) — ChoirMark emits unresolved anchors, the
  engine numbers them and writes the link text.
- **Role assignment** (`src/assign/`) — loose markdown to a resolved model by marker and position, with
  the residual escalated to the LLM checkpoint.
- **The LLM resolver** (`src/cli/resolver.js`) on mohdel: class inference, deck slide-breaking, residual
  role assignment. The one place an API call happens; `--no-llm` keeps the path fully deterministic.
- **Themes** — `basel` (the reference implementation, all five classes), `oxford`, `studio`, and the
  showcase suite `leipzig` · `ulm` · `siena` · `parma`, each spanning all five classes with its own
  spatial signature and typefaces embedded as `data:` woff2.
- **Class variants** — a `<class>-<variant>.css` overlay loaded on top of the base grammar
  (`letter-continuation`, `folio-article` / `folio-report`, `ledger-statement`, `brief-resume`).
- `scripts/embed-font.js` (+ `make embed-font`) — copy woff2 cuts into a theme and base64-embed them as
  `@font-face`, so a theme renders under the network-blocked gate.
- **`aldina serve`** (`src/serve.js`) — the pipeline over HTTP, on a port or a unix socket. `POST
  /render` returns the verdict, the findings and the PDF, and returns the findings alone when the gate
  refuses the page. Bounded by a theme allowlist, a source-size cap and a concurrency limit.
- A `Dockerfile` building a self-contained image (Node, Chromium, the themes) that runs `aldina serve`.
- `npm run conformance` — every canary fixture against every theme that declares its class, as a matrix.
- `ARCHITECTURE.md` and `THEME-AUTHORING.md` (the theme contract), plus fixture corpora for every class.

### Changed
- The output driver moved from `src/aldina.js` to `src/run.js`, and `compose.js` now emits the layout
  containers the theme targets (`article.page`, `article.report`/`.statement`/`.letter`, `.doc-head`)
  alongside document-level hooks on `<html>` (`data-min-font`, `data-paged`, `lang`, `dir`).
- Deck slides follow ChoirMark 0.2.0: a slide is an explicit `:::slide` container, and the resolver asks
  the model for bare slides — a theme derives the common compositions from what a slide holds and
  reserves `data-slide-type` for a variation the content cannot imply.
- `choirmark` and `mohdel` are consumed as published packages (`^0.2.0`, `^0.121.1`) rather than as
  local paths, so the dependency set resolves anywhere the registry does.

### Removed
- The YAML constraint and role declarations (`src/constraints/*.yaml`, `src/roles/letter.yaml`) and the
  built-in `src/grammar/letter.css`. A document's roles come from ChoirMark's vocabularies, layout is
  the theme's CSS, and what is admissible is the gate's code.

## [0.1.0] — Initial public package

### Added
- Initial repository scaffold: the output-flow driver (`src/aldina.js`), `src/compose.js`, role
  assignment (`src/assign/`), the gate harness (`src/harness/validate.js`), base roles/grammar/constraints,
  and the `oxford` base theme. See `PIPELINE.md` for the two flows and `LICENSING.md` for the
  dual-license terms.
- npm publishing flow: `publishConfig` with provenance, `release-it` config (CHANGELOG-gated
  bump, tag, GitHub Release), and GitHub Actions for lint/test and OIDC trusted publishing.
