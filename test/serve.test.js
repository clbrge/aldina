// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { frontMatter, toHtml } from 'choirmark'
import { createRenderService } from '../src/serve.js'

process.env.ALDINA_EDITION_DIR = fileURLToPath(new URL('../fixtures/editions', import.meta.url))
const BASEL = fileURLToPath(new URL('../themes/basel', import.meta.url))
const shelf = mkdtempSync(join(tmpdir(), 'aldina-themes-'))
cpSync(BASEL, join(shelf, 'shelf'), { recursive: true })
writeFileSync(join(shelf, 'shelf', 'theme.yaml'), 'name: shelf\nclasses: [letter]\n')
process.env.ALDINA_THEME_DIR = shelf
process.env.ALDINA_SERVE_THEMES = 'leipzig,ulm,siena,parma,basel,shelf'
const { server, settings } = createRenderService({ logger: {} })
let base

before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise(resolve => server.close(resolve))
  rmSync(shelf, { recursive: true })
})

const LETTER = '---\nclass: letter\n---\n\nHello.\n'
const baselFiles = () => Object.fromEntries(readdirSync(BASEL).map(f => [f, readFileSync(join(BASEL, f), 'utf8')]))

const post = async (path, body) => {
  const response = await fetch(base + path, { method: 'POST', body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

test('GET /health reports the theme allowlist, the editions and the load', async () => {
  const response = await fetch(base + '/health')
  assert.deepEqual(await response.json(), { ok: true, themes: settings.themes, editions: ['eu-vat'], inFlight: 0 })
})

test('POST /assign returns a .cmk that parses and keeps what the author wrote', async () => {
  const zone = ':::zone{name=main}\n# Title\n\nBody.\n:::'
  const { status, body } = await post('/assign', { source: `---\nclass: brief\ntitle: "A: b"\n---\n\n${zone}\n\nA loose line.\n` })
  assert.equal(status, 200)
  assert.equal(body.klass, 'brief')
  assert.deepEqual(body.residual, [1])
  assert.ok(body.cmk.includes(zone))
  assert.equal(frontMatter(body.cmk).title, 'A: b')
  assert.doesNotThrow(() => toHtml(body.cmk))
})

test('POST /assign refuses a class that is not a ChoirMark class', async () => {
  for (const klass of ['memo', '__proto__', 'constructor']) {
    const { status, body } = await post('/assign', { source: 'Hello there.\n', class: klass })
    assert.equal(status, 400, klass)
    assert.match(body.error, /unknown class/)
  }
})

test('POST /parse says why a document is not valid, and names an unknown class', async () => {
  assert.deepEqual((await post('/parse', { cmk: '---\nclass: letter\n---\n\nHello.\n' })).body, { ok: true, klass: 'letter' })
  assert.match((await post('/parse', { cmk: '---\nclass: letter\n---\n\n:::nope\nx\n:::\n' })).body.error, /unknown role/)
  assert.match((await post('/parse', { cmk: '---\nclass: memo\n---\n\nHello.\n' })).body.error, /unknown class 'memo'/)
})

test('POST /render refuses a theme outside the allowlist before rendering', async () => {
  const { status, body } = await post('/render', { cmk: '---\nclass: letter\n---\n\nHello.\n', theme: 'not-a-theme' })
  assert.equal(status, 400)
  assert.match(body.error, /theme must be one of/)
})

test('a body over the limit is answered with 413, not a dropped connection', async () => {
  const { status, body } = await post('/assign', { source: 'x'.repeat(settings.maxSource * 3) })
  assert.equal(status, 413)
  assert.match(body.error, /exceeds/)
})

test('POST /forme returns the composed HTML without gating it', async () => {
  const { status, body } = await post('/forme', { cmk: '---\nclass: letter\ntitle: Notice\n---\n\n:::salutation\nDear Ann,\n:::\n\nHello.\n', theme: 'leipzig' })
  assert.equal(status, 200)
  assert.equal(body.klass, 'letter')
  assert.equal(body.formes.length, 1)
  assert.deepEqual({ klass: body.formes[0].klass, paged: body.formes[0].paged }, { klass: 'letter', paged: false })
  assert.match(body.formes[0].html, /^<!doctype html>/)
  assert.match(body.formes[0].html, /<div data-role="salutation"/)
})

test('POST /forme returns one forme per segment of a composed document', async () => {
  const cmk = readFileSync(new URL('../fixtures/composed/resolved-engagement.cmk', import.meta.url), 'utf8')
  const { status, body } = await post('/forme', { cmk, theme: 'leipzig' })
  assert.equal(status, 200)
  assert.equal(body.klass, 'composed')
  assert.ok(body.formes.length > 1)
  for (const forme of body.formes) assert.match(forme.html, new RegExp(`data-class="${forme.klass}"`))
})

test('POST /forme holds the theme to the allowlist', async () => {
  const { status } = await post('/forme', { cmk: '---\nclass: letter\n---\n\nHello.\n', theme: 'oxford' })
  assert.equal(status, 400)
})

test('POST /forme finds a theme in ALDINA_THEME_DIR', async () => {
  const { status, body } = await post('/forme', { cmk: LETTER, theme: 'shelf' })
  assert.equal(status, 200)
  assert.equal(body.theme, 'shelf')
  assert.match(body.formes[0].html, /Basel theme — LETTER grammar/)
})

test('POST /forme composes a sent theme as it composes the same theme by name', async () => {
  const named = await post('/forme', { cmk: LETTER, theme: 'basel' })
  const sent = await post('/forme', { cmk: LETTER, theme: { files: baselFiles() } })
  assert.equal(sent.status, 200)
  assert.deepEqual(sent.body, named.body)
})

test('POST /forme takes a sent theme whose name is not on the allowlist', async () => {
  const files = { ...baselFiles(), 'theme.yaml': 'name: mine\nclasses: [letter]\n' }
  const { status, body } = await post('/forme', { cmk: LETTER, theme: { files } })
  assert.equal(status, 200)
  assert.equal(body.theme, 'mine')
})

test('POST /forme refuses a sent theme that is not only a theme\'s files', async () => {
  const refused = async (files, why) => {
    const { status, body } = await post('/forme', { cmk: LETTER, theme: { files } })
    assert.equal(status, 400, body.error)
    assert.match(body.error, why)
  }
  const { 'theme.yaml': manifest, ...css } = baselFiles()
  await refused({ ...baselFiles(), '../letter.css': 'p{}' }, /not a theme file/)
  await refused({ ...baselFiles(), 'extra/letter.css': 'p{}' }, /not a theme file/)
  await refused({ ...baselFiles(), 'logo.png': 'x' }, /not a theme file/)
  await refused({ ...baselFiles(), 'tokens.css': 12 }, /must be text/)
  await refused(css, /needs its theme.yaml/)
  await refused({ ...css, 'theme.yaml': 'classes: [letter]\n' }, /declares no name/)
  await refused({ ...css, 'theme.yaml': manifest.replace('assets: {}', 'assets: { logo: logo.svg }') }, /cannot carry assets/)
  assert.equal((await post('/forme', { cmk: LETTER, theme: { files: [] } })).status, 400)
  assert.equal((await post('/forme', { cmk: LETTER, theme: {} })).status, 400)
})

test('POST /forme refuses a sent theme the way it refuses a theme directory', async () => {
  const { 'letter.css': letter, ...rest } = baselFiles()
  const missing = await post('/forme', { cmk: LETTER, theme: { files: rest } })
  assert.equal(missing.status, 422)
  assert.match(missing.body.error, /has no 'letter.css'/)

  const breakout = await post('/forme', { cmk: LETTER, theme: { files: { ...rest, 'letter.css': letter + '</style><p>x</p>' } } })
  assert.equal(breakout.status, 422)
  assert.match(breakout.body.error, /<\/style>/)

  for (const theme of ['shelf', { files: { ...baselFiles(), 'theme.yaml': 'name: mine\nclasses: [letter]\n' } }]) {
    const uncovered = await post('/forme', { cmk: '---\nclass: deck\n---\n\n:::slide\n# One\n:::\n', theme })
    assert.equal(uncovered.status, 422)
    assert.match(uncovered.body.error, /does not cover class 'deck'/)
  }
})
