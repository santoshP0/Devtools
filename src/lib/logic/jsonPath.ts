// Minimal JSONPath evaluator — supports $, .key, [n], [*], ..key
export function jsonPath(obj: unknown, path: string): unknown[] {
  const results: unknown[] = []

  function get(node: unknown, tokens: string[]): void {
    if (tokens.length === 0) { results.push(node); return }
    const [tok, ...rest] = tokens

    if (tok === '$') { get(node, rest); return }

    if (tok === '**') {
      // recursive descent — apply rest to node and all descendants
      get(node, rest)
      if (Array.isArray(node)) node.forEach(item => get(item, tokens))
      else if (typeof node === 'object' && node !== null)
        Object.values(node as Record<string, unknown>).forEach(v => get(v, tokens))
      return
    }

    if (tok === '*') {
      if (Array.isArray(node)) node.forEach(item => get(item, rest))
      else if (typeof node === 'object' && node !== null)
        Object.values(node as Record<string, unknown>).forEach(v => get(v, rest))
      return
    }

    const numIdx = Number(tok)
    if (!isNaN(numIdx) && Array.isArray(node)) {
      const item = node[numIdx < 0 ? node.length + numIdx : numIdx]
      if (item !== undefined) get(item, rest)
      return
    }

    if (tok === 'length' && Array.isArray(node)) { results.push(node.length); return }

    if (typeof node === 'object' && node !== null && !Array.isArray(node)) {
      const val = (node as Record<string, unknown>)[tok]
      if (val !== undefined) get(val, rest)
    }
  }

  function tokenize(expr: string): string[] {
    const tokens: string[] = []
    let i = 0
    while (i < expr.length) {
      if (expr[i] === '$') { tokens.push('$'); i++; continue }
      if (expr.slice(i, i + 2) === '..') {
        tokens.push('**'); i += 2
        // capture key after ..
        let key = ''
        while (i < expr.length && expr[i] !== '.' && expr[i] !== '[') key += expr[i++]
        if (key) tokens.push(key)
        continue
      }
      if (expr[i] === '.') {
        i++
        if (expr[i] === '*') { tokens.push('*'); i++; continue }
        let key = ''
        while (i < expr.length && expr[i] !== '.' && expr[i] !== '[') key += expr[i++]
        if (key) tokens.push(key)
        continue
      }
      if (expr[i] === '[') {
        i++
        let inner = ''
        while (i < expr.length && expr[i] !== ']') inner += expr[i++]
        i++ // skip ]
        const quoted = /^\s*['"]/.test(inner)
        inner = inner.trim().replace(/^['"]|['"]$/g, '')
        if (/^\?|^\(|[:,]/.test(inner) && !quoted) throw new Error(`[${inner}] is not supported. Use .key, [n], [*] and ..key`)
        tokens.push(inner === '*' ? '*' : inner)
        continue
      }
      i++
    }
    return tokens
  }

  const p = path.trim()
  get(obj, tokenize(/^[$.[]/.test(p) ? p : `.${p}`))   // `users[0]` reads as `$.users[0]`
  return results
}
