import { mask } from './mask'

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')
// Quoted text and url(data:...;base64,...) hold `;`, `:` and spaces that are not CSS syntax
const LITERALS = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)"']*\)/g

export function formatCSS(css: string): string {
  const { masked, restore } = mask(stripComments(css), LITERALS)
  let out = '', indent = 0
  for (const token of masked.split(/([{};])/)) {
    const t = token.trim()
    if (!t) continue
    if (t === '{') { out = out.trimEnd() + ' {\n'; indent++ }
    else if (t === '}') {
      out = out.trimEnd()
      if (!/[;{}]$/.test(out)) out += ';'   // the last declaration may have none
      indent = Math.max(0, indent - 1)
      out += '\n' + '  '.repeat(indent) + '}\n\n'
    }
    else if (t === ';') out = out.trimEnd() + ';\n'
    else out += '  '.repeat(indent) + t
  }
  return restore(out.trim())
}

export function minifyCSS(css: string): string {
  const { masked, restore } = mask(stripComments(css), LITERALS)
  return restore(masked
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/:\s+/g, ':')   // not before the colon: `a :hover` differs from `a:hover`
    .trim())
}
