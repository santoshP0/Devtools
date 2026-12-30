import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { isTauri } from '@tauri-apps/api/core'
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-react'
import ToolLayout from '../components/ToolLayout'
import CodeEditor from '../components/CodeEditor'
import CopyButton from '../components/CopyButton'
import { useToast } from '../components/Toast'
import { useIsDark } from '../hooks/useIsDark'
import { renderMermaid, sizedSvg, svgSize } from '../lib/mermaid'
import { svgToPng, base64ToBytes } from '../lib/svgToPng'
import { saveFile } from '../lib/saveFile'
import { pickNativeFile } from '../lib/fileDialog'
import { MERMAID_TEMPLATES } from '../lib/mermaidTemplates'

const STORE_KEY = 'dt-mermaid-code'
const EXTS = ['mmd', 'mermaid', 'txt']
const MAX_PNG_SIDE = 8000
const clampZ = (z: number) => Math.min(8, Math.max(0.1, z))

const loadSaved = () => {
  try { return localStorage.getItem(STORE_KEY) } catch { return null }
}

export default function MermaidEditor() {
  const location = useLocation()
  const passed = (location.state as { code?: string } | null)?.code
  const [code, setCode] = useState(() => passed ?? loadSaved() ?? MERMAID_TEMPLATES[0].code)
  const [svg, setSvg] = useState('')
  const [error, setError] = useState('')
  const [view, setView] = useState({ x: 0, y: 0, z: 1 })
  const isDark = useIsDark()
  const toast = useToast()
  const paneRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const fitted = useRef(false)

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, code) } catch { /* storage full or blocked */ }
  }, [code])

  const fit = useCallback((source: string) => {
    const pane = paneRef.current
    if (!pane || !source) return
    const { w, h } = svgSize(source)
    const z = clampZ(Math.min((pane.clientWidth - 40) / w, (pane.clientHeight - 40) / h, 2))
    setView({ z, x: (pane.clientWidth - w * z) / 2, y: (pane.clientHeight - h * z) / 2 })
  }, [])

  // On a syntax error the last good diagram stays up, so typing doesn't blank it.
  useEffect(() => {
    if (!code.trim()) { setSvg(''); setError(''); return }
    let stale = false
    const t = setTimeout(() => {
      renderMermaid(code, isDark)
        .then(out => {
          if (stale) return
          setSvg(sizedSvg(out)); setError('')
          if (!fitted.current) { fitted.current = true; fit(out) }
        })
        .catch(e => { if (!stale) setError(e instanceof Error ? e.message : String(e)) })
    }, 250)
    return () => { stale = true; clearTimeout(t) }
  }, [code, isDark, fit])

  const replaceCode = (next: string) => { fitted.current = false; setCode(next) }

  // React attaches wheel passively, which would let the page scroll as well
  useEffect(() => {
    const pane = paneRef.current
    if (!pane) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = pane.getBoundingClientRect()
      const px = e.clientX - r.left, py = e.clientY - r.top
      setView(v => {
        const z = clampZ(v.z * Math.exp(-e.deltaY * 0.0015))
        return { z, x: px - (px - v.x) * (z / v.z), y: py - (py - v.y) * (z / v.z) }
      })
    }
    pane.addEventListener('wheel', onWheel, { passive: false })
    return () => pane.removeEventListener('wheel', onWheel)
  }, [])

  const zoomBy = (f: number) => {
    const pane = paneRef.current!
    const cx = pane.clientWidth / 2, cy = pane.clientHeight / 2
    setView(v => {
      const z = clampZ(v.z * f)
      return { z, x: cx - (cx - v.x) * (z / v.z), y: cy - (cy - v.y) * (z / v.z) }
    })
  }

  const startPan = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const sx = e.clientX - view.x, sy = e.clientY - view.y
    const move = (ev: PointerEvent) => setView(v => ({ ...v, x: ev.clientX - sx, y: ev.clientY - sy }))
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  const toPng = () => {
    const { w, h } = svgSize(svg)
    const k = Math.min(2, MAX_PNG_SIDE / Math.max(w, h))   // 2x for sharp text
    return svgToPng(svg, Math.round(w * k), Math.round(h * k), isDark ? '#1f2020' : '#ffffff')
  }

  const run = async (fn: () => Promise<unknown>) => {
    try { await fn() } catch (e) { toast.show(e instanceof Error ? e.message : String(e)) }
  }

  const copyPng = () => run(async () => {
    // Safari only allows this when the blob is passed as a promise
    const blob = toPng().then(b => new Blob([base64ToBytes(b)], { type: 'image/png' }))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    toast.show('PNG copied to clipboard')
  })

  const openFile = async () => {
    if (!isTauri()) { fileRef.current?.click(); return }
    const res = await pickNativeFile({ title: 'Open diagram', filterName: 'Mermaid', extensions: EXTS })
    if (res) replaceCode(res.text)
  }

  return (
    <ToolLayout title="Mermaid Editor" description="Write, preview and export Mermaid diagrams." fullWidth>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="tool-select" style={{ width: 'auto' }} value="" aria-label="Start from a template"
            onChange={e => { const t = MERMAID_TEMPLATES.find(x => x.name === e.target.value); if (t) replaceCode(t.code) }}
          >
            <option value="" disabled>New from template…</option>
            {MERMAID_TEMPLATES.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>
          <button className="copy-btn" onClick={openFile}>Open</button>
          <button className="copy-btn" onClick={() => run(() => saveFile('diagram.mmd', code, 'text/plain'))}>Save .mmd</button>
          <CopyButton text={code} label="Copy code" />
          <span style={{ flex: 1 }} />
          <CopyButton text={svg} label="Copy SVG" disabled={!svg} />
          <button className="copy-btn" disabled={!svg} onClick={copyPng}>Copy PNG</button>
          <button className="copy-btn" disabled={!svg} onClick={() => run(() => saveFile('diagram.svg', svg, 'image/svg+xml'))}>Save SVG</button>
          <button className="copy-btn" disabled={!svg} onClick={() => run(async () => saveFile('diagram.png', base64ToBytes(await toPng()), 'image/png'))}>Save PNG</button>
          <input
            ref={fileRef} type="file" accept={EXTS.map(x => `.${x}`).join(',')} style={{ display: 'none' }}
            onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) replaceCode(await f.text()) }}
          />
        </div>

        <div className="mermaid-split" style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
          <div style={{ flex: 2, minWidth: 0, minHeight: 240, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <CodeEditor language="plaintext" value={code} onChange={setCode} placeholder="flowchart LR&#10;  A --> B" />
            {error && (
              <pre role="alert" style={{ margin: 0, padding: 10, maxHeight: 130, overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap', color: '#f87171', border: '1px solid #f87171', borderRadius: 8 }}>{error}</pre>
            )}
          </div>
          <div
            ref={paneRef} onPointerDown={startPan}
            style={{ flex: 3, minWidth: 0, minHeight: 280, position: 'relative', overflow: 'hidden', border: '1px solid var(--border)', borderRadius: 10, background: isDark ? '#1f2020' : '#ffffff', cursor: 'grab', touchAction: 'none' }}
          >
            {/* Mermaid sanitizes its own output in strict mode */}
            <div
              style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, opacity: error ? 0.5 : 1, userSelect: 'none', WebkitUserSelect: 'none' }}
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <div className="ve-group" onPointerDown={e => e.stopPropagation()} style={{ position: 'absolute', right: 10, bottom: 10 }}>
              <button className="ve-btn" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / 1.25)}><ZoomOut size={15} /></button>
              <button className="ve-btn" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.25)}><ZoomIn size={15} /></button>
              <button className="ve-btn" aria-label="Fit to view" title="Fit to view" onClick={() => fit(svg)}><Maximize2 size={14} /></button>
            </div>
          </div>
        </div>
      </div>
    </ToolLayout>
  )
}
