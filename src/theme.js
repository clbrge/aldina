// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars

import { parse } from 'yaml'

export function parseManifest (text, where) {
  let doc
  try {
    doc = parse(text)
  } catch (e) {
    throw new Error(`theme: ${where} is not valid YAML — ${e.message}`)
  }
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) throw new Error(`theme: ${where} must be a mapping`)
  if (doc.classes !== undefined && !Array.isArray(doc.classes)) throw new Error(`theme: 'classes' in ${where} must be a list`)
  return { name: doc.name, description: doc.description || '', classes: doc.classes || [], assets: doc.assets }
}

const THEME_FILE = /^[^/\\]+\.css$/

export function sentTheme (files) {
  if (files === null || typeof files !== 'object' || Array.isArray(files)) throw new Error('theme: a sent theme is { files }, its files as text keyed by name')
  for (const [name, text] of Object.entries(files)) {
    if (name !== 'theme.yaml' && (!THEME_FILE.test(name) || name.includes('..'))) throw new Error(`theme: '${name}' is not a theme file — a sent theme holds theme.yaml and *.css, with no path`)
    if (typeof text !== 'string') throw new Error(`theme: '${name}' must be text`)
  }
  if (!Object.hasOwn(files, 'theme.yaml')) throw new Error('theme: a sent theme needs its theme.yaml')
  const manifest = parseManifest(files['theme.yaml'], 'the theme.yaml sent')
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) throw new Error('theme: the theme.yaml sent declares no name')
  if (manifest.assets != null && Object.keys(manifest.assets).length) throw new Error('theme: a sent theme cannot carry assets — put images in the CSS as data: URIs')
  return { name: manifest.name, description: manifest.description, classes: manifest.classes, files }
}
