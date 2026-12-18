#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars
// Draws docs/readme.png: the first document of README.md beside the pages three themes make of it.
//   usage:  node scripts/readme-image.js
//   needs:  chromium (as the gate) and pdftocairo

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { run } from '../src/run.js'
import { launch } from '../src/harness/chromium.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const THEMES = ['leipzig', 'ulm', 'siena']
const WIDTH = 1040
const SCALE = 2

const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
const block = /```markdown\n([\s\S]*?)```/.exec(readme)
if (!block) throw new Error('README.md holds no ```markdown block to set')
const source = block[1]

const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const work = mkdtempSync(join(tmpdir(), 'aldina-readme-'))
const cards = [`<figure><pre>${escape(source)}</pre><figcaption>report.cmk</figcaption></figure>`]

try {
  for (const theme of THEMES) {
    const { res, pdf } = await run(source, { theme })
    if (!res.passed) throw new Error(`${theme} rejects the README document — ${res.findings.filter(f => f.status === 'fail').map(f => f.detail).join('; ')}`)
    const file = join(work, `${theme}.pdf`)
    writeFileSync(file, pdf)
    execFileSync('pdftocairo', ['-svg', '-f', '1', '-l', '1', file, `${file}.svg`])
    const page = readFileSync(`${file}.svg`).toString('base64')
    cards.push(`<figure><div><img src="data:image/svg+xml;base64,${page}"></div><figcaption>--theme ${theme}</figcaption></figure>`)
  }
} finally {
  rmSync(work, { recursive: true })
}

const html = `<!doctype html><meta charset="utf-8"><style>
  html, body { margin: 0; background: transparent; }
  body { width: ${WIDTH}px; display: grid; grid-template-columns: repeat(${cards.length}, 1fr); gap: 16px; padding: 2px; box-sizing: border-box; }
  figure { margin: 0; min-width: 0; }
  figure > pre, figure > div { margin: 0; aspect-ratio: 210 / 186; overflow: hidden; background: #fff; outline: 1px solid #8b9490; box-sizing: border-box; }
  pre { padding: 12px 12px; font: 6.5px/1.42 ui-monospace, 'DejaVu Sans Mono', monospace; color: #1c2420; white-space: pre-wrap; }
  img { display: block; width: 100%; }
  figcaption { padding-top: 8px; font: 11px/1.3 ui-monospace, 'DejaVu Sans Mono', monospace; color: #7d8782; }
</style>${cards.join('')}`

const cx = await launch({ sandbox: process.env.ALDINA_NO_SANDBOX !== '1' })
try {
  await cx.send('Page.enable')
  await cx.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 600, deviceScaleFactor: SCALE, mobile: false })
  await cx.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  const { frameTree } = await cx.send('Page.getFrameTree')
  await cx.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html })
  const { result } = await cx.send('Runtime.evaluate', {
    expression: 'Promise.all([...document.images].map(i => i.decode())).then(() => document.body.getBoundingClientRect().height)',
    awaitPromise: true,
    returnByValue: true
  })
  const { data } = await cx.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: WIDTH, height: Math.ceil(result.value), scale: 1 } })
  writeFileSync(join(ROOT, 'docs/readme.png'), Buffer.from(data, 'base64'))
} finally {
  await cx.close()
}
