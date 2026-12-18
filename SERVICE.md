# The render service

`aldina serve` exposes the same pipeline over HTTP, so a renderer can sit behind your own API:

```bash
aldina serve --port 4010
aldina serve --socket /run/aldina/render.sock
```

The service is deterministic and makes no model calls:

- `POST /assign` with `{ source, class? }` returns a `.cmk` with the roles Aldina can assign on its
  own, each block's role and confidence, the indexes still to be decided (`residual`) and the class
  vocabulary — what a caller needs to finish the resolve with its own model.
- `POST /parse` with `{ cmk }` says whether a document is valid, and why not.
- `POST /forme` with `{ cmk, theme }` returns the composed HTML as `formes: [{ klass, paged, html }]`,
  one per segment, without gating it — a fast draft view. A `paged` forme is laid out for print and
  shows no page breaks on screen.
- `POST /render` with `{ cmk, theme }` returns the gate verdict, the findings, the same `formes` the
  gate judged, and the PDF when the page is admitted. A refused page returns the reasons and no PDF,
  because output that has not passed the gate is not output.
- `GET /health` reports the theme allowlist, the ledger editions loaded and current load.

`theme` in `/forme` and `/render` is given in one of two forms:

- **a name**, `"theme": "ulm"`: one of the names in `ALDINA_SERVE_THEMES`, found in the directories
  of `ALDINA_THEME_DIR`, then among the built-in themes.
- **the theme itself**, `"theme": { "files": { "theme.yaml": "…", "tokens.css": "…", "letter.css": "…" } }`:
  the files a theme directory holds, as text, keyed by file name. It is read by the same rules as a
  directory, so a theme renders the same either way. Its name need not be on the allowlist, and the
  answer's `theme` is the `name` in its `theme.yaml`. Only `theme.yaml` and `*.css` are taken, with
  no path in a name, and a manifest that lists `assets` is refused: put images in the CSS as `data:`
  URIs. Its size counts toward the request's limit, twice `ALDINA_SERVE_MAX_SOURCE` in bytes.

A theme whose `theme.yaml` lists `classes` is refused for a document of another class.

The `Dockerfile` in the repository builds a self-contained image (Node, Chromium, the themes) running
exactly that.

## Settings

| Variable | Meaning | Default |
|---|---|---|
| `ALDINA_SERVE_THEMES` | theme names a request may ask for, comma-separated | `leipzig,ulm,siena,parma` |
| `ALDINA_THEME_DIR` | extra theme directories, as for the CLI | none |
| `ALDINA_EDITION_DIR` | ledger edition directories (`*.json`), as for the CLI | none |
| `ALDINA_SERVE_CONCURRENCY` | renders at the same time before the service answers 503 | `2` |
| `ALDINA_SERVE_MAX_SOURCE` | longest source, in characters | `20000` |
| `CHROMIUM` | path to the Chromium binary | `chromium` on the `PATH` |
| `ALDINA_NO_SANDBOX=1` | runs Chromium without its sandbox, for containers that cannot grant it | sandbox on |

`--host` sets the address for `--port` (default `127.0.0.1`). A socket is created with mode 0660.
