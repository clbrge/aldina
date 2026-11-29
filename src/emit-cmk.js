// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Christophe Le Bars
// Serialize a resolved role model → a resolved ChoirMark (.cmk) string, the input the `choirmark`
// package renders to the HTML pivot. This is the border: Aldina's inference produces the model;
// ChoirMark owns model-text → pivot. A block with no role, and a directive the author wrote, are
// emitted verbatim; only an inferred role becomes a `:::role` block.

import { stringify } from 'yaml'

export function frontMatterBlock (klass, meta = {}) {
  const { class: declared, ...rest } = meta
  return `---\n${stringify({ class: klass, ...rest }, { lineWidth: 0 })}---`
}

export function modelToCmk (model, klass = 'letter', meta = {}) {
  const blocks = model.map(o => {
    if (o.role === null || o.by === 'explicit') return o.raw
    const content = (Array.isArray(o.content) ? o.content : [o.content]).filter(x => x != null)
    return `:::${o.role}\n${content.join('\\\n')}\n:::`
  })
  return `${frontMatterBlock(klass, meta)}\n\n${blocks.join('\n\n')}\n`
}
