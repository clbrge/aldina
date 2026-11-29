// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { runMake } from '../src/cli/make.js'

const fixture = fileURLToPath(new URL('../fixtures/briefs/resolved-tideline.cmk', import.meta.url))

test('make refuses an option it does not know, before reading anything', async () => {
  await assert.rejects(() => runMake(['missing.cmk', '--theem', 'leipzig']), /unknown option '--theem'/)
})

test('make --json refuses stdout as the destination, where the report goes', async () => {
  await assert.rejects(() => runMake([fixture, '--json', '--pdf', '-']), /needs a file destination/)
})
