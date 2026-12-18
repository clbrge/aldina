// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveTheme } from '../src/cli/config.js'
import { discoverThemes, BUILTIN } from '../src/cli/themes.js'

test('with no --theme and no config, the theme covers every class', () => {
  const name = resolveTheme(null, 'folio', {})
  const theme = discoverThemes([BUILTIN]).find(t => t.name === name)
  assert.deepEqual([...theme.classes].sort(), ['brief', 'deck', 'folio', 'ledger', 'letter'])
})

test('--theme wins over the theme for the class, which wins over the default', () => {
  const config = { default: 'ulm', themes: { folio: 'parma' } }
  assert.equal(resolveTheme('siena', 'folio', config), 'siena')
  assert.equal(resolveTheme(null, 'folio', config), 'parma')
  assert.equal(resolveTheme(null, 'letter', config), 'ulm')
})
