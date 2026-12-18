# Aldina

Aldina turns Markdown and a theme into a print-ready PDF, and rejects any page that doesn't pass its
checks.

[![npm](https://img.shields.io/npm/v/aldina)](https://www.npmjs.com/package/aldina)
[![CI](https://github.com/clbrge/aldina/actions/workflows/lint.yml/badge.svg)](https://github.com/clbrge/aldina/actions/workflows/lint.yml)
[![license](https://img.shields.io/npm/l/aldina)](LICENSING.md)

[aldina.io](https://aldina.io) · [Playground](https://aldina.io/playground) ·
[ChoirMark](https://choirmark.org) · [Changelog](CHANGELOG.md)

![One ChoirMark source, and the first page three themes make of it](https://raw.githubusercontent.com/clbrge/aldina/main/docs/readme.png)

The Markdown is [ChoirMark](https://choirmark.org): CommonMark, plus a `class` that says what the
document is (a letter, a report, a deck, an invoice, a one-pager) and a few marks for what its parts
are. Nothing in the source says how the page looks. That is the theme's work, and any theme sets the
same source.

## Try it

Aldina needs Node 22 or later and a Chromium on the `PATH` (or `CHROMIUM=/path/to/chromium`). It
downloads no browser of its own.

```bash
npm install -g aldina
```

Save this as `report.cmk`:

```markdown
---
class: folio
title: Field notes
authors: Ada Marsh
---

:::abstract
Three sites were surveyed in May. Lichen cover rose at two of them.
:::

# Results

Cover is the share of each quadrat under lichen.[^1]

| Site | 2025 | 2026 |
|---|---|---|
| North ridge | 41% | 48% |
| Quarry | 12% | 19% |
| Shore | 33% | 31% |

[^1]: Read from photographs, one square meter each.
```

```console
$ aldina report.cmk
    parse          resolved .cmk · folio
    compose        forme · folio · theme=basel
    gate           admitted
    project        pdf · printToPDF (gate browser)
    pdf            report.pdf
  → ADMITTED
```

The same file under another theme:

```bash
aldina report.cmk --theme leipzig
aldina themes                        # what is installed, and the classes each one covers
```

To try it without installing anything, open the [playground](https://aldina.io/playground).

## When a page is wrong

Most tools that make a PDF make one whatever happens: a table runs off the page, and someone finds out
after it is sent. Aldina lays the page out in a browser, measures it, and writes no file unless every
check passes.

Give the table six columns with long headings, for example, and run it again:

```console
$ aldina report.cmk
    parse          resolved .cmk · folio
    compose        forme · folio · theme=basel
    gate           rejected (3)
  → REJECTED
    ✗ fit: page overflows the page by 419px (content would clip/drop)
    ✗ fit: clipped article — 419px of content hidden
    ✗ fit: 8 element(s) rendered entirely off the page: code, code, td, td, td
```

The exit code is 1 and there is no `report.pdf`.

| Check | Fails when |
|---|---|
| `fit` | content overflows its page or its zone, is clipped, or lands off the page |
| `complete` | content is dropped because an element is too tall to paginate |
| `min-font` | text is set below the theme's minimum size |
| `contrast` | text falls below the contrast floor (4.5:1, or 3:1 for large text) |
| `glyphs` | a character is in no font of the theme or the system |
| `reference` | a cross-reference points at nothing |
| `resource` | the document or its theme loads something from outside itself |
| `reconcile` | the lines of an invoice or a statement do not add up to its totals |
| `window-fit` | a letter's address falls outside the envelope window |

## Use it from

### The command line

```bash
aldina report.cmk out/report.pdf     # choose the destination
aldina report.cmk --html             # the laid-out HTML instead of a PDF
aldina report.cmk --json             # the verdict and every finding, on stdout
cat report.cmk | aldina > report.pdf
```

Exit codes: 0 admitted, 1 rejected, 2 for an error (usage, a file, a source that does not parse). A
build step or a CI job needs nothing more than that to refuse a broken document. `aldina report.cmk -h`
lists every option.

### Node

```js
import { readFile, writeFile } from 'node:fs/promises'
import { run } from 'aldina'

const { res, pdf } = await run(await readFile('report.cmk', 'utf8'), { theme: 'basel' })

if (res.passed) await writeFile('report.pdf', pdf)
else console.error(res.findings.filter(f => f.status === 'fail'))
```

`pdf` is `null` when the document is rejected.

### HTTP

```bash
aldina serve --port 4010
```

```bash
curl localhost:4010/render -H 'content-type: application/json' \
  -d '{ "cmk": "---\nclass: letter\n---\n\nDear reader,\n\nHello.\n", "theme": "ulm" }'
```

The answer holds `admitted`, the `findings`, and the PDF in base64 when the document is admitted. The
theme can also be sent with the request, as its files. [SERVICE.md](SERVICE.md) describes every route
and setting, and the `Dockerfile` builds an image with Node, Chromium and the themes.

## From loose Markdown

A source with no class and no marks can be turned into a resolved `.cmk` first:

```bash
aldina resolve notes.md -o report.cmk
```

This is the only step that calls a language model, and it runs before the pipeline. The model is
reached through [mohdel](https://www.npmjs.com/package/mohdel) and needs its provider's API key;
`--model` chooses it. With `--no-llm` no call is made: the source has to declare its `class`, and
Aldina marks only what it can decide on its own. From a resolved `.cmk` on, the layout is
deterministic: the same source and theme give the same PDF, byte for byte.

## Themes

A theme is a directory of plain CSS: tokens (fonts, colors, measures) and one stylesheet per class it
covers. The CSS targets what the parts are (`[data-role="abstract"]`), never a document, so a theme
written once sets every document of that class. The gate checks a theme the same way it checks a
document.

Seven themes come with the engine as examples. `basel` covers every class and is the default.
[THEME-AUTHORING.md](THEME-AUTHORING.md) explains how to write one, and `--theme-dir` points the CLI at
it.

## How it works

```
.cmk → parse → compose (with a theme) → gate (admit or reject) → project (PDF)
```

`parse` is ChoirMark and reads what each part is. `compose` sets it as HTML with the theme's CSS. The
gate lays that out in Chromium, paginates it, and measures it. `project` prints the PDF from the same
page the gate measured. [ARCHITECTURE.md](ARCHITECTURE.md) has the details.

## Contributing

Bugs and requests go to the [issues](https://github.com/clbrge/aldina/issues). `npm test` and
`npm run lint` run without a browser; `npm run conformance` sets every fixture in every theme and needs
Chromium. Contributions are accepted under [CLA.md](CLA.md).

## License

AGPL-3.0-or-later. Using it, hosting it and changing it are free; whoever runs a changed version as a
network service publishes the changes. A commercial license covers the cases the AGPL does not fit. See
[LICENSING.md](LICENSING.md).
