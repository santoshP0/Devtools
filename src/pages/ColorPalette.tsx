import { useState } from 'react'
import ToolLayout from '../components/ToolLayout'
import { useClipboardCopy } from '../hooks/useClipboardCopy'
import { hexToHsl, textColor, generatePalette, type PaletteType } from '../lib/logic/palette'

const PALETTE_TYPES: { key: PaletteType; label: string }[] = [
  { key: 'complementary', label: 'Complementary' },
  { key: 'triadic', label: 'Triadic' },
  { key: 'analogous', label: 'Analogous' },
  { key: 'split', label: 'Split' },
  { key: 'tetradic', label: 'Tetradic' },
  { key: 'tints', label: 'Tints' },
  { key: 'shades', label: 'Shades' },
]

export default function ColorPalette() {
  const [color, setColor] = useState('#3b82f6')
  const [type, setType] = useState<PaletteType>('complementary')
  const { copied, copy } = useClipboardCopy()

  const palette = generatePalette(color, type)
  const [h, s, l] = hexToHsl(color)

  return (
    <ToolLayout title="Color Palette Generator" description="Generate complementary, triadic, analogous and more palettes from any color.">
      <div className="flex flex-col gap-6 flex-1">
        <div className="tool-panel flex flex-wrap gap-6 items-start">
          <div>
            <label className="label">Base Color</label>
            <div className="flex items-center gap-3">
              <input type="color" value={color} onChange={e => setColor(e.target.value)} className="h-10 w-16 rounded-lg border border-slate-200 cursor-pointer" />
              <input
                type="text"
                value={color}
                onChange={e => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && setColor(e.target.value)}
                className="tool-input w-28 font-mono"
                maxLength={7}
              />
              <span className="text-sm text-slate-500 font-mono">hsl({h}, {s}%, {l}%)</span>
            </div>
          </div>

          <div>
            <label className="label">Palette Type</label>
            <div className="flex flex-wrap gap-2">
              {PALETTE_TYPES.map(({ key, label }) => (
                <button key={key} onClick={() => setType(key)} className={type === key ? 'btn-toggle btn-toggle-active' : 'btn-toggle'}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))' }}>
          {palette.map(({ hex, label }) => (
            <div key={hex + label} className="flex flex-col gap-2">
              <button
                onClick={() => copy(hex, hex)}
                className="w-full rounded-xl aspect-square flex flex-col items-center justify-center gap-1 shadow-sm border border-black/10 transition-transform hover:scale-105 active:scale-95"
                style={{ backgroundColor: hex }}
              >
                <span className="text-xs font-semibold font-mono" style={{ color: textColor(hex) }}>
                  {copied === hex ? '✓' : hex.toUpperCase()}
                </span>
              </button>
              <div className="text-center text-xs text-slate-500">{label}</div>
            </div>
          ))}
        </div>

        <div className="tool-panel">
          <div className="text-xs text-slate-500 font-semibold uppercase tracking-wide mb-3">All Hex Values</div>
          <div className="flex flex-wrap gap-2">
            {palette.map(({ hex, label }) => (
              <button key={hex + label} onClick={() => copy(hex, hex)} className="flex items-center gap-2 bg-slate-50 hover:bg-slate-100 rounded-lg px-3 py-2 text-sm font-mono transition-colors border border-slate-200">
                <span className="w-4 h-4 rounded-sm border border-black/10 inline-block flex-shrink-0" style={{ backgroundColor: hex }} />
                {hex.toUpperCase()}
                <span className="text-slate-400 text-xs">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </ToolLayout>
  )
}
