import { Trash2, Plus } from 'lucide-react'
import type { Cue } from '../lib/subtitles'

interface Props {
  cues: Cue[]
  /** Playhead, on the cues' own clock. */
  now: number
  onEditStart: () => void
  onChange: (cues: Cue[]) => void
  onSeek: (t: number) => void
}

const num: React.CSSProperties = { width: 66, padding: '2px 5px', fontSize: 11 }

/** Editable cue list. Off-screen rows skip layout, so long files stay smooth. */
export default function SubtitleCues({ cues, now, onEditStart, onChange, onSeek }: Props) {
  const set = (i: number, p: Partial<Cue>) => onChange(cues.map((c, j) => (j === i ? { ...c, ...p } : c)))
  const add = () => {
    onEditStart()
    const start = Math.max(0, now)
    onChange([...cues, { start, end: start + 2, text: 'New subtitle' }].sort((a, b) => a.start - b.start))
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
        <span>{cues.length} {cues.length === 1 ? 'line' : 'lines'}</span>
        <button type="button" className="btn-ghost" onClick={add} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}><Plus size={12} /> Add at playhead</button>
      </div>
      <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {cues.map((c, i) => {
          const live = now >= c.start && now < c.end
          return (
            <div key={i} style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 84px', flexShrink: 0, padding: 6, borderRadius: 6, border: `1px solid ${live ? 'var(--accent)' : 'var(--border)'}` } as React.CSSProperties}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                <input type="number" aria-label="Start (seconds)" step={0.1} min={0} value={Number(c.start.toFixed(2))} onFocus={onEditStart} onChange={e => set(i, { start: Math.min(Math.max(0, Number(e.target.value) || 0), c.end - 0.05) })} className="tool-input" style={num} />
                <input type="number" aria-label="End (seconds)" step={0.1} min={0} value={Number(c.end.toFixed(2))} onFocus={onEditStart} onChange={e => set(i, { end: Math.max(c.start + 0.05, Number(e.target.value) || 0) })} className="tool-input" style={num} />
                <button type="button" className="btn-ghost" style={{ fontSize: 10, padding: '2px 5px' }} onClick={() => onSeek(c.start)}>Go</button>
                <button type="button" aria-label="Delete line" className="btn-ghost" style={{ padding: '3px 4px', marginLeft: 'auto', display: 'flex' }} onClick={() => { onEditStart(); onChange(cues.filter((_, j) => j !== i)) }}><Trash2 size={12} /></button>
              </div>
              <textarea aria-label="Subtitle text" rows={2} maxLength={1000} value={c.text} onFocus={onEditStart} onChange={e => set(i, { text: e.target.value })} className="tool-input" style={{ width: '100%', fontSize: 12, resize: 'vertical' }} />
            </div>
          )
        })}
      </div>
    </div>
  )
}
