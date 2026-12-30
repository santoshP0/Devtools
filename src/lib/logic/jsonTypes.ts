const typeName = (name: string) => {
  const n = name.replace(/[^a-zA-Z0-9]/g, '').replace(/^\d/, '_$&') || 'Type'
  return n.charAt(0).toUpperCase() + n.slice(1)
}
const singular = (s: string) =>
  s.replace(/ies$/, 'y').replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1')

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** TypeScript interfaces for a JSON document. Items of an array share one interface. */
export function jsonToTypescript(json: string, rootName = 'Root'): string {
  const value: unknown = JSON.parse(json)
  const root = typeName(rootName)

  const shapes = new Map<string, Obj[]>()
  const collect = (v: unknown, name: string) => {
    if (Array.isArray(v)) v.forEach(x => collect(x, singular(name)))
    else if (isObj(v)) {
      const key = typeName(name)
      if (!shapes.has(key)) shapes.set(key, [])
      shapes.get(key)!.push(v)
      Object.entries(v).forEach(([k, x]) => collect(x, k))
    }
  }
  if (Array.isArray(value)) value.forEach(x => collect(x, root))
  else collect(value, root)

  const typeOf = (values: unknown[], name: string): string => {
    const types = new Set<string>()
    const arrays = values.filter(Array.isArray)
    for (const v of values) {
      if (v === null) types.add('null')
      else if (isObj(v)) types.add(typeName(name))
      else if (!Array.isArray(v)) types.add(typeof v)
    }
    if (arrays.length) {
      const inner = typeOf(arrays.flat(), singular(name)) || 'unknown'
      types.add(inner.includes(' | ') ? `(${inner})[]` : `${inner}[]`)
    }
    return [...types].join(' | ')
  }

  if (!shapes.size) return `export type ${root} = ${typeOf([value], root)};`
  return [...shapes].map(([name, samples]) => {
    const keys = [...new Set(samples.flatMap(s => Object.keys(s)))]
    const fields = keys.map(k => {
      const having = samples.filter(s => Object.hasOwn(s, k))
      const safe = /^[a-zA-Z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)
      return `  ${safe}${having.length < samples.length ? '?' : ''}: ${typeOf(having.map(s => s[k]), k)};`
    })
    return `export interface ${name} {\n${fields.join('\n')}\n}`
  }).join('\n\n')
}
