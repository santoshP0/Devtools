import { useState, useCallback } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyButton from '../components/CopyButton'
import { hexToRgb, rgbToHex, rgbToHsl, hslToRgb, isValidHex } from '../lib/logic/color'

export default function ColorConverter() {
  const [hex, setHex] = useState('#2563eb')
  const [rgb, setRgb] = useState<[number, number, number]>([37, 99, 235])
  const [hsl, setHsl] = useState<[number, number, number]>([221, 83, 53])

  const fromHex = useCallback((h: string) => {
    if (!isValidHex(h)) return
    const r = hexToRgb(h)
    setRgb(r)
    setHsl(rgbToHsl(...r))
    setHex(h)
  }, [])

  const fromRgb = useCallback((r: [number, number, number]) => {
    setRgb(r)
    setHex(rgbToHex(...r))
    setHsl(rgbToHsl(...r))
  }, [])

  const fromHsl = useCallback((h: [number, number, number]) => {
    setHsl(h)
    const r = hslToRgb(...h)
    setRgb(r)
    setHex(rgbToHex(...r))
  }, [])

  const hexStr = hex
  const rgbStr = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`
  const hslStr = `hsl(${hsl[0]}, ${hsl[1]}%, ${hsl[2]}%)`

  return (
    <ToolLayout title="Color Converter" description="Convert colors between HEX, RGB, and HSL formats.">
      <div className="space-y-4">
        <div className="flex items-center justify-center">
          <div className="w-32 h-32 rounded-2xl shadow-md border border-slate-200 transition-colors" style={{ backgroundColor: hex }} />
        </div>

        <div className="space-y-3">
          {/* HEX */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-semibold text-slate-500">HEX</span>
              <CopyButton text={hexStr} />
            </div>
            <div className="flex items-center gap-3">
              <input type="color" value={hex} onChange={e => fromHex(e.target.value)} className="h-9 w-12 rounded border border-slate-200 cursor-pointer" />
              <input
                type="text"
                value={hex}
                onChange={e => fromHex(e.target.value)}
                maxLength={7}
                className="tool-input font-mono uppercase"
                placeholder="#000000"
              />
            </div>
          </div>

          {/* RGB */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-semibold text-slate-500">RGB</span>
              <CopyButton text={rgbStr} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(['R', 'G', 'B'] as const).map((c, i) => (
                <div key={c}>
                  <label className="text-xs text-slate-500 mb-1 block">{c} (0–255)</label>
                  <input
                    type="number" min={0} max={255}
                    value={rgb[i]}
                    onChange={e => { const next = [...rgb] as [number, number, number]; next[i] = Math.min(255, Math.max(0, Number(e.target.value))); fromRgb(next) }}
                    className="tool-input font-mono"
                  />
                </div>
              ))}
            </div>
            <p className="text-xs font-mono text-slate-500 mt-2">{rgbStr}</p>
          </div>

          {/* HSL */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-semibold text-slate-500">HSL</span>
              <CopyButton text={hslStr} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[['H', 0, 360], ['S', 0, 100], ['L', 0, 100]] .map(([c, min, max], i) => (
                <div key={c as string}>
                  <label className="text-xs text-slate-500 mb-1 block">{c} ({min}–{max}{c !== 'H' ? '%' : '°'})</label>
                  <input
                    type="number" min={min} max={max}
                    value={hsl[i]}
                    onChange={e => { const next = [...hsl] as [number, number, number]; next[i] = Math.min(max as number, Math.max(min as number, Number(e.target.value))); fromHsl(next) }}
                    className="tool-input font-mono"
                  />
                </div>
              ))}
            </div>
            <p className="text-xs font-mono text-slate-500 mt-2">{hslStr}</p>
          </div>
        </div>
      </div>
    </ToolLayout>
  )
}
