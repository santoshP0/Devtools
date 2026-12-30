// One shared Mermaid setup for every page that draws diagrams.
//
// Labels are real SVG text (htmlLabels off) in a system font, so an exported
// file looks the same outside the app and can be rasterized to PNG: a canvas
// refuses SVGs that embed HTML, and an <img> cannot load the app's web font.

const FONT = 'Helvetica, Arial, sans-serif'
const CACHE_MAX = 60

const cache = new Map<string, string>()
let queue: Promise<unknown> = Promise.resolve()
let counter = 0

export const cachedMermaid = (code: string, dark: boolean) => cache.get(`${dark}|${code}`)

const HEADER = /^(?:(?:flowchart|graph)(?:[ \t]+(?:TB|TD|BT|RL|LR))[ \t]*;?|(?:sequenceDiagram|classDiagram|stateDiagram|erDiagram|gitGraph|requirementDiagram|quadrantChart)\S*)[ \t]*\n\s*\S/
// These are ordinary words too, so the next line must be indented like a diagram
const WORD_HEADER = /^(?:gantt|mindmap|timeline|journey|pie(?:[ \t]+showData)?(?:[ \t]+title[^\n]*)?)[ \t]*\n+[ \t]+\S/

/** Whether a whole document is one diagram pasted without its ```mermaid fence. */
export function isBareMermaid(text: string): boolean {
  if (/^(?:```|~~~|#{1,6} )/m.test(text)) return false   // has Markdown of its own
  const t = text.replace(/\r\n/g, '\n').replace(/^(?:\s*%%[^\n]*\n)+/, '').trimStart()
  return HEADER.test(t) || WORD_HEADER.test(t)
}

/** Render diagram source to an SVG string. Throws with Mermaid's message on bad syntax. */
export function renderMermaid(code: string, dark: boolean): Promise<string> {
  const key = `${dark}|${code}`
  const hit = cache.get(key)
  if (hit) return Promise.resolve(hit)
  // Mermaid's config is global, so renders run one at a time: otherwise a theme
  // change could apply to a diagram that is still being drawn.
  const job = queue.then(async () => {
    const { default: mermaid } = await import('mermaid')
    mermaid.initialize({
      startOnLoad: false,
      theme: dark ? 'dark' : 'default',
      // diagrams come from opened files: no scripts, no click handlers
      securityLevel: 'strict',
      suppressErrorRendering: true,
      fontFamily: FONT,
      htmlLabels: false,
      flowchart: { htmlLabels: false, useMaxWidth: true },
    })
    const { svg } = await mermaid.render(`mmd-${counter++}`, code)
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!)
    const out = readableLabels(svg)
    cache.set(key, out)
    return out
  })
  queue = job.catch(() => {})
  return job
}

// `style A fill:#f9f` sets a box colour but keeps the theme's text colour, which
// leaves pale text on a pale box in dark mode. Pick black or white per box.
function readableLabels(svg: string): string {
  if (!svg.includes('fill:')) return svg
  const host = document.createElement('div')
  host.innerHTML = svg
  let changed = false
  for (const node of host.querySelectorAll<SVGGElement>('g.node')) {
    const shape = [...node.querySelectorAll<SVGElement>('rect, polygon, path, circle, ellipse')].find(el => el.style.fill && el.style.fill !== 'none')
    const rgb = shape?.style.fill.match(/\d+(\.\d+)?/g)?.map(Number)
    if (!rgb || rgb.length < 3) continue
    const ink = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 140 ? '#1a1a1a' : '#ffffff'
    for (const t of node.querySelectorAll<SVGElement>('text, tspan')) {
      if (t.style.fill || t.closest<SVGElement>('.label')?.style.color) continue   // author chose a colour
      t.style.setProperty('fill', ink, 'important')
      changed = true
    }
  }
  return changed ? new XMLSerializer().serializeToString(host.firstElementChild!) : svg
}

/** Natural size of a Mermaid SVG, from its viewBox. */
export function svgSize(svg: string): { w: number; h: number } {
  const m = svg.match(/viewBox="[-\d.e]+ [-\d.e]+ ([\d.e]+) ([\d.e]+)"/)
  return m ? { w: Number(m[1]), h: Number(m[2]) } : { w: 800, h: 600 }
}

/** Give the SVG a fixed pixel size (Mermaid emits width="100%"), for export. */
export function sizedSvg(svg: string): string {
  const { w, h } = svgSize(svg)
  return svg.replace(/<svg\b[^>]*>/, tag =>
    tag
      .replace(/\s(width|height)="[^"]*"/g, '')
      .replace(/max-width:\s*[^;"]+;?/, '')
      .replace('<svg', `<svg width="${Math.ceil(w)}" height="${Math.ceil(h)}"`))
}
