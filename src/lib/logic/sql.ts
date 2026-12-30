import { mask } from './mask'

export const SQL_KEYWORDS = ['SELECT','FROM','WHERE','AND','OR','NOT','IN','BETWEEN','LIKE','IS','NULL','JOIN','LEFT','RIGHT','INNER','OUTER','FULL','CROSS','ON','AS','ORDER','BY','GROUP','HAVING','LIMIT','OFFSET','INSERT','INTO','VALUES','UPDATE','SET','DELETE','CREATE','TABLE','DROP','ALTER','ADD','COLUMN','PRIMARY','KEY','FOREIGN','REFERENCES','UNIQUE','INDEX','VIEW','CASE','WHEN','THEN','ELSE','END','UNION','ALL','DISTINCT','TOP','EXISTS','WITH']

export function formatSQL(sql: string) {
  // Strings, quoted names and comments are set aside first, so keywords and
  // spaces inside them survive. A `--` comment would swallow the rest of its
  // line once lines are joined, so it becomes a block comment.
  const { masked, restore } = mask(sql, /'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\//g,
    m => m.startsWith('--') ? `/* ${m.slice(2).trim().replace(/\*\//g, '')} */` : m)
  let s = masked.replace(/\s+/g, ' ').trim()
  const BREAKS_BEFORE = ['SELECT','FROM','WHERE','AND','OR','JOIN','LEFT JOIN','RIGHT JOIN','INNER JOIN','OUTER JOIN','ON','ORDER BY','GROUP BY','HAVING','LIMIT','OFFSET','UNION','INSERT INTO','VALUES','UPDATE','SET','DELETE FROM']
  const breaks = [...BREAKS_BEFORE].sort((x, y) => y.length - x.length).join('|')   // longest first: LEFT JOIN before JOIN
  s = s.replace(new RegExp(`\\b(?:${breaks})\\b`, 'gi'), kw => `\n${kw}`)
  SQL_KEYWORDS.forEach(kw => {
    const re = new RegExp(`\\b${kw}\\b`, 'gi')
    s = s.replace(re, kw)
  })
  const lines = s.split('\n').map(l => l.trim()).filter(Boolean)
  return restore(lines.map(line => {
    if (/^(SELECT|FROM|WHERE|ORDER BY|GROUP BY|HAVING|LIMIT|OFFSET|UNION|INSERT|UPDATE|DELETE|SET|VALUES)/.test(line)) return line
    if (/^(AND|OR|ON)/.test(line)) return '  ' + line
    if (/^(LEFT|RIGHT|INNER|OUTER|FULL|CROSS|JOIN)/.test(line)) return line
    return '  ' + line
  }).join('\n'))
}
