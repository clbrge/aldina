// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars

import { createServer } from 'node:http'
import { chmod, unlink } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { frontMatter, toHtml, vocabularies } from 'choirmark'
import { assign } from './assign/assign.js'
import { modelToCmk } from './emit-cmk.js'
import { run } from './run.js'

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
    themes: (process.env.ALDINA_SERVE_THEMES || 'leipzig,ulm,siena,parma').split(',').filter(Boolean)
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
        reject(bad(`request body exceeds ${limit} bytes`, 413))
        request.destroy()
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
  if (!vocabularies[klass]) throw bad(`unknown class '${klass}' — one of: ${Object.keys(vocabularies).join(', ')}`)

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
  return { ok: true, klass }
}

async function renderHandler (body, cfg) {
  const cmk = requireText(body.cmk, 'cmk', cfg)
  if (!cfg.themes.includes(body.theme)) throw bad(`theme must be one of: ${cfg.themes.join(', ')}`)

  const { res, pdf, trace, klass } = await run(cmk, { theme: body.theme, from: 'cmk', emitPdf: true })
  return {
    admitted: res.passed,
    klass,
    theme: body.theme,
    findings: res.findings,
    trace,
    pdf: res.passed && pdf ? Buffer.from(pdf).toString('base64') : null
  }
}

export function createRenderService ({ logger = console } = {}) {
  const cfg = settings()
  let inFlight = 0

  const server = createServer(async (request, response) => {
    const { method, url } = request

    if (method === 'GET' && url === '/health') {
      send(response, 200, { ok: true, themes: cfg.themes, inFlight })
      return
    }

    const route = method === 'POST' ? url : null
    if (route !== '/assign' && route !== '/parse' && route !== '/render') {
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
          : await renderHandler(body, cfg)
      logger.info?.({ route, klass: result.klass, admitted: result.admitted, ms: Date.now() - started }, 'served')
      send(response, 200, result)
    } catch (e) {
      if (e.status) {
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
    logger.info?.({ socket, ...cfg }, 'aldina render service listening')
  } else {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, host, resolve)
    })
    logger.info?.({ host, port, ...cfg }, 'aldina render service listening')
  }

  return server
}
