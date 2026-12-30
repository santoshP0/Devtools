// The slice of JSON Schema the tools need. Clients read it, `check` enforces it.
export interface Prop {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array'
  description?: string
  enum?: readonly string[]
  items?: Prop
  minimum?: number
  maximum?: number
  default?: unknown
}
export interface Schema { type: 'object'; properties: Record<string, Prop>; required: string[]; additionalProperties: false }

function checkValue(v: unknown, p: Prop, at: string): void {
  const kind = Array.isArray(v) ? 'array' : typeof v
  const want = p.type === 'integer' ? 'number' : p.type
  if (kind !== want || (want === 'number' && !Number.isFinite(v)) || (p.type === 'integer' && !Number.isInteger(v))) {
    throw new Error(`"${at}" must be ${p.type === 'array' || p.type === 'integer' ? 'an' : 'a'} ${p.type}`)
  }
  if (p.enum && !p.enum.includes(v as string)) throw new Error(`"${at}" must be one of: ${p.enum.join(', ')}`)
  if (p.minimum !== undefined && (v as number) < p.minimum) throw new Error(`"${at}" must be at least ${p.minimum}`)
  if (p.maximum !== undefined && (v as number) > p.maximum) throw new Error(`"${at}" must be at most ${p.maximum}`)
  if (p.items) (v as unknown[]).forEach((x, i) => checkValue(x, p.items!, `${at}[${i}]`))
}

/** Checks arguments and fills in defaults. Throws a message the caller can act on. */
export function check(args: unknown, schema: Schema): Record<string, unknown> {
  const given = (args ?? {}) as Record<string, unknown>
  if (typeof given !== 'object' || Array.isArray(given)) throw new Error('Arguments must be an object')
  for (const k of Object.keys(given)) {
    if (!Object.hasOwn(schema.properties, k)) throw new Error(`Unknown argument "${k}". Expected: ${Object.keys(schema.properties).join(', ') || 'none'}`)
  }
  const out: Record<string, unknown> = {}
  for (const [k, p] of Object.entries(schema.properties)) {
    const v = given[k] ?? p.default
    if (v === undefined) {
      if (schema.required.includes(k)) throw new Error(`"${k}" is required`)
    } else { checkValue(v, p, k); out[k] = v }
  }
  return out
}
