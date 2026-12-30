import { useState, useEffect } from 'react'
import ToolLayout from '../components/ToolLayout'
import { parseCron, getNextRuns } from '../lib/logic/cron'

const PRESETS = [
  { label:'Every minute',        expr:'* * * * *'     },
  { label:'Every 5 minutes',     expr:'*/5 * * * *'   },
  { label:'Every hour',          expr:'0 * * * *'     },
  { label:'Daily at midnight',   expr:'0 0 * * *'     },
  { label:'Daily at noon',       expr:'0 12 * * *'    },
  { label:'Every weekday 9am',   expr:'0 9 * * 1-5'   },
  { label:'Weekly Sunday',       expr:'0 0 * * 0'     },
  { label:'Monthly 1st',         expr:'0 0 1 * *'     },
]

export default function CronParser() {
  const [expr, setExpr] = useState('*/5 * * * *')
  const [description, setDescription] = useState('')
  const [nextRuns, setNextRuns] = useState<Date[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    try { setDescription(parseCron(expr)); setNextRuns(getNextRuns(expr)); setError('') }
    catch(e: any) { setError(e.message); setDescription(''); setNextRuns([]) }
  }, [expr])

  return (
    <ToolLayout title="Cron Expression Parser" description="Parse cron expressions and preview next scheduled run times.">
      <div className="one-col">
        <div>
          <label>Cron Expression <span style={{ fontSize:12, color:'var(--text-muted)' }}>(min hour day month weekday)</span></label>
          <input type="text" value={expr} onChange={e => setExpr(e.target.value)}
            style={{ fontFamily:'var(--font-mono)', fontSize:18, letterSpacing:'0.06em' }} placeholder="* * * * *" />
        </div>
        {error && <div className="error-msg">⚠ {error}</div>}
        <div>
          <div className="section-label">Quick Presets</div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {PRESETS.map(p => (
              <button key={p.expr} onClick={() => setExpr(p.expr)} style={{
                padding:'6px 14px', borderRadius:100, border:'1px solid',
                background: expr===p.expr ? 'var(--accent-bg)' : 'transparent',
                color: expr===p.expr ? 'var(--accent)' : 'var(--text-dim)',
                borderColor: expr===p.expr ? 'var(--accent-dim)' : 'var(--border)',
                fontSize:12, fontWeight:500, cursor:'pointer', fontFamily:'var(--font-sans)', transition:'all 0.15s',
              }}>{p.label}</button>
            ))}
          </div>
        </div>
        {description && (
          <div className="two-col">
            <div>
              <div className="section-label">Human Readable</div>
              <pre style={{ fontFamily:'var(--font-mono)', fontSize:13, color:'var(--text)', lineHeight:2, background:'var(--bg)', border:'1px solid var(--border)', borderRadius:10, padding:'14px 16px' }}>{description}</pre>
            </div>
            <div>
              <div className="section-label">Next {nextRuns.length} Runs</div>
              <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                {nextRuns.map((d,i) => (
                  <div key={i} style={{ display:'flex', gap:12, alignItems:'center', background:'var(--bg)', border:'1px solid var(--border)', borderRadius:8, padding:'9px 14px' }}>
                    <span style={{ color:'var(--accent)', fontFamily:'var(--font-mono)', fontSize:11, minWidth:22 }}>#{i+1}</span>
                    <span style={{ fontFamily:'var(--font-mono)', fontSize:12, flex:1 }}>{d.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </ToolLayout>
  )
}
