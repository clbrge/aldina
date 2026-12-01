// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars

import { createServer } from 'node:http'
import { chmod, unlink } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import { delimiter, dirname } from 'node:path'
import { frontMatter, toHtml, vocabularies } from 'choirmark'
import { assign } from './assign/assign.js'
import { modelToCmk } from './emit-cmk.js'
import { formes, run } from './run.js'
import { loadEditions } from './cli/editions.js'
import { BUILTIN, discoverThemes } from './cli/themes.js'
import { sentTheme } from './theme.js'

const INTERNAL = /^(chromium|gate):/

const num = (name, fallback) => {
  const raw = process.env[name]
  if (raw === undefined) return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number, got '${raw}'`)
  return n
}

function settings () {
  return {
    maxSource: num('ALDINA_SERVE_MAX_SOURCE', 20000),
    concurrency: num('ALDINA_SERVE_CONCURRENCY', 2),
    themes: (process.env.ALDINA_SERVE_THEMES || 'leipzig,ulm,siena,parma').split(',').filter(Boolean),
    themeDirs: (process.env.ALDINA_THEME_DIR || '').split(delimiter).filter(Boolean),
    editions: loadEditions((process.env.ALDINA_EDITION_DIR || '').split(delimiter).filter(Boolean))
  }
}

const bad = (message, status = 400) => Object.assign(new Error(message), { status })

function readBody (request, limit) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    request.on('data', chunk => {
      size += chunk.length
      if (size > limit) {
        request.pause()
        reject(bad(`request body exceeds ${limit} bytes`, 413))
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })
}

function send (response, status, payload) {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body)
  })
  response.end(body)
}

function parseJson (raw) {
  try {
    return JSON.parse(raw) || {}
  } catch (e) {
    throw bad(`body is not JSON — ${e.message}`)
  }
}

function requireText (value, field, cfg) {
  if (typeof value !== 'string' || !value.trim()) throw bad(`${field} is required`)
  if (value.length > cfg.maxSource) throw bad(`${field} exceeds ${cfg.maxSource} characters`, 413)
  return value
}

const snippet = b => (Array.isArray(b.content) ? b.content.join(' ') : (b.raw || '')).replace(/\s+/g, ' ').slice(0, 160)

function assignHandler (body, cfg) {
  const source = requireText(body.source, 'source', cfg)
  const klass = body.class || frontMatter(source).class
  if (!klass) throw bad('class is required — pass it, or declare it in the front matter')
  if (!Object.hasOwn(vocabularies, klass)) throw bad(`unknown class '${klass}' — one of: ${Object.keys(vocabularies).join(', ')}`)

  const { model } = assign(source, klass)
  const blocks = model.map((b, i) => ({ i, role: b.role, by: b.by, confidence: b.conf, text: snippet(b) }))
  return {
    klass,
    cmk: modelToCmk(model, klass, { ...frontMatter(source), class: klass }),
    blocks,
    residual: blocks.filter(b => b.confidence !== 'high').map(b => b.i),
    vocabulary: [...vocabularies[klass]]
  }
}

function parseHandler (body, cfg) {
  const cmk = requireText(body.cmk, 'cmk', cfg)
  try {
    toHtml(cmk)
  } catch (e) {
    return { ok: false, error: e.message }
  }
  const klass = frontMatter(cmk).class
  if (!klass) return { ok: false, error: 'the document declares no class in its front matter' }
  if (klass !== 'composed' && !Object.hasOwn(vocabularies, klass)) return { ok: false, error: `unknown class '${klass}' — one of: ${Object.keys(vocabularies).join(', ')}, composed` }
  return { ok: true, klass }
}

const formeOf = ({ klass, forme }) => ({ klass, paged: /<html[^>]*\bdata-paged\b/.test(forme), html: forme })

function themeOf (body, cfg) {
  const { theme } = body
  if (theme !== null && typeof theme === 'object' && !Array.isArray(theme)) {
    try {
      const sent = sentTheme(theme.files)
      return { theme: sent, manifest: sent }
    } catch (e) {
      throw bad(e.message)
    }
  }
  if (!cfg.themes.includes(theme)) throw bad(`theme must be one of: ${cfg.themes.join(', ')}, or a theme sent as { files }`)
  return { theme, manifest: discoverThemes([...cfg.themeDirs, BUILTIN]).find(t => t.name === theme.split('@')[0]) }
}

function themed (body, cfg) {
  const cmk = requireText(body.cmk, 'cmk', cfg)
  const { theme, manifest } = themeOf(body, cfg)
  const klass = frontMatter(cmk).class
  if (manifest && klass && klass !== 'composed' && manifest.classes.length && !manifest.classes.includes(klass)) {
    throw new Error(`theme '${manifest.name}' does not cover class '${klass}' — it covers ${manifest.classes.join(', ')}`)
  }
  return { cmk, theme, name: typeof theme === 'string' ? theme : theme.name }
}

function formeHandler (body, cfg) {
  const { cmk, theme, name } = themed(body, cfg)
  const { klass, parts } = formes(cmk, { theme, themeDirs: cfg.themeDirs, editions: cfg.editions })
  return { klass, theme: name, formes: parts.map(formeOf) }
}

async function renderHandler (body, cfg) {
  const { cmk, theme, name } = themed(body, cfg)
  const { res, pdf, trace, klass, forme, segments } = await run(cmk, { theme, themeDirs: cfg.themeDirs, editions: cfg.editions, from: 'cmk', emitPdf: true })
  return {
    admitted: res.passed,
    klass,
    theme: name,
    findings: res.findings,
    trace,
    formes: (segments || [{ klass, forme }]).map(formeOf),
    pdf: res.passed && pdf ? Buffer.from(pdf).toString('base64') : null
  }
}

export function createRenderService ({ logger = console } = {}) {
  const cfg = settings()
  let inFlight = 0

  const server = createServer(async (request, response) => {
    const { method, url } = request

    if (method === 'GET' && url === '/health') {
      send(response, 200, { ok: true, themes: cfg.themes, editions: Object.keys(cfg.editions), inFlight })
      return
    }

    const route = method === 'POST' ? url : null
    if (route !== '/assign' && route !== '/parse' && route !== '/forme' && route !== '/render') {
      send(response, 404, { error: 'not found' })
      return
    }

    if (route === '/render' && inFlight >= cfg.concurrency) {
      response.setHeader('retry-after', '5')
      send(response, 503, { error: 'the renderer is busy, try again in a moment' })
      return
    }

    if (route === '/render') inFlight += 1
    const started = Date.now()
    try {
      const body = parseJson(await readBody(request, cfg.maxSource * 2))
      const result = route === '/assign'
        ? assignHandler(body, cfg)
        : route === '/parse'
          ? parseHandler(body, cfg)
          : route === '/forme'
            ? formeHandler(body, cfg)
            : await renderHandler(body, cfg)
      logger.info?.({ route, klass: result.klass, admitted: result.admitted, ms: Date.now() - started }, 'served')
      send(response, 200, result)
    } catch (e) {
      if (e.status === 413) {
        response.setHeader('connection', 'close')
        response.once('finish', () => request.destroy())
        send(response, 413, { error: e.message })
      } else if (e.status) {
        send(response, e.status, { error: e.message })
      } else if (INTERNAL.test(e.message)) {
        logger.error?.({ err: e }, 'render failed')
        send(response, 500, { error: 'the renderer failed' })
      } else {
        send(response, 422, { error: e.message })
      }
    } finally {
      if (route === '/render') inFlight -= 1
    }
  })

  return { server, settings: cfg }
}

export async function listen ({ socket, port, host = '127.0.0.1', logger = console } = {}) {
  const { server, settings: cfg } = createRenderService({ logger })

  if (socket) {
    mkdirSync(dirname(socket), { recursive: true })
    if (existsSync(socket)) await unlink(socket)
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(socket, resolve)
    })
    await chmod(socket, 0o660)
    logger.info?.({ socket, ...cfg, editions: Object.keys(cfg.editions) }, 'aldina render service listening')
  } else {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, host, resolve)
    })
    logger.info?.({ host, port, ...cfg, editions: Object.keys(cfg.editions) }, 'aldina render service listening')
  }

  return server
}
