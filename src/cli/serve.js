// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars

import { listen } from '../serve.js'
import { flag, flagVal } from './args.js'

const HELP = `aldina serve — run the render service (HTTP in, gated PDF out)

Usage:
  aldina serve [--port 4010] [--host 127.0.0.1]
  aldina serve --socket /tmp/cs-ipc/aldina/render.sock

Options:
  --socket <path>   listen on a unix socket (mode 0660) instead of TCP
  --port <n>        TCP port (default 4010)
  --host <addr>     TCP bind address (default 127.0.0.1)

Endpoints (all deterministic — the service makes no model calls):
  GET  /health      { ok, themes, editions, inFlight }
  POST /assign      { source, class? } -> { klass, cmk, blocks, residual, vocabulary }
  POST /parse       { cmk }            -> { ok, klass } or { ok: false, error }
  POST /forme       { cmk, theme }     -> { klass, theme, formes } — the HTML, not gated
  POST /render      { cmk, theme }     -> { admitted, klass, findings, trace, formes, pdf }

Environment:
  ALDINA_SERVE_THEMES        comma-separated allowlist of theme names (default leipzig,ulm,siena,parma)
  ALDINA_THEME_DIR           extra theme dirs, as for the CLI
  ALDINA_SERVE_CONCURRENCY   simultaneous renders before 503 (default 2)
  ALDINA_SERVE_MAX_SOURCE    max source characters (default 20000)
  ALDINA_EDITION_DIR         ledger edition dirs (*.json), as for the CLI
  CHROMIUM                   path to the chromium binary
  ALDINA_NO_SANDBOX=1        drop the chromium sandbox (containers without the caps)`

export async function runServe (args) {
  if (flag(args, '-h') || flag(args, '--help')) { process.stdout.write(HELP + '\n'); return 0 }

  const socket = flagVal(args, '--socket')
  const port = Number(flagVal(args, '--port') || 4010)
  const host = flagVal(args, '--host') || '127.0.0.1'

  const emit = level => (fields, msg) =>
    process.stdout.write(JSON.stringify({ level, time: Date.now(), ...fields, msg }) + '\n')

  await listen({ socket, port, host, logger: { info: emit(30), error: emit(50) } })

  return new Promise(() => {})
}
