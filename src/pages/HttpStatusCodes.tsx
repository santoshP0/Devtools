import { useState, useMemo } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyButton from '../components/CopyButton'
import { HTTP_CODES } from '../lib/logic/httpCodes'


const STATUS_COLORS: Record<number, string> = { 1:'var(--cat-utl)', 2:'var(--cat-gen)', 3:'var(--cat-txt)', 4:'var(--cat-sec)', 5:'oklch(0.72 0.16 25)' }
const STATUS_BG:     Record<number, string> = { 1:'var(--cat-utl-bg)', 2:'var(--cat-gen-bg)', 3:'var(--cat-txt-bg)', 4:'var(--cat-sec-bg)', 5:'oklch(0.17 0.05 25)' }

export default function HttpStatusCodesPage() {
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('All')
  const groups = ['All','1xx Info','2xx Success','3xx Redirect','4xx Client Error','5xx Server Error']

  const filtered = useMemo(() => {
    return HTTP_CODES.filter(c => {
      const gn = Math.floor(c.code / 100)
      const matchGroup = group === 'All' || group.startsWith(String(gn))
      const q = search.toLowerCase()
      const matchQ = !q || String(c.code).includes(q) || c.name.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q)
      return matchGroup && matchQ
    })
  }, [search, group])

  return (
    <ToolLayout title="HTTP Status Codes" description="Searchable reference for all HTTP 1xx–5xx status codes">
      <div className="one-col">
        <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by code or name…" style={{ flex:1, minWidth:200 }} />
        </div>
        <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
          {groups.map(g => (
            <button key={g} onClick={() => setGroup(g)} style={{
              padding:'6px 14px', borderRadius:100, fontSize:12, fontWeight:500,
              border:'1px solid', cursor:'pointer', fontFamily:'var(--font-sans)', transition:'all 0.15s',
              background: group===g ? (g==='All'?'var(--accent-bg)':STATUS_BG[+g.charAt(0)]||'var(--accent-bg)') : 'transparent',
              color: group===g ? (g==='All'?'var(--accent)':STATUS_COLORS[+g.charAt(0)]||'var(--accent)') : 'var(--text-dim)',
              borderColor: group===g ? 'currentColor' : 'var(--border)',
            }}>{g}</button>
          ))}
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(300px,1fr))', gap:10 }}>
          {filtered.map(c => {
            const g = Math.floor(c.code/100)
            return (
              <div key={c.code}
                style={{
                  display:'flex', gap:14, alignItems:'flex-start',
                  background:'var(--surface)', border:'1px solid var(--border)', borderRadius:10,
                  padding:'13px 16px', transition:'all 0.15s',
                }}
                onMouseEnter={e=>{(e.currentTarget as HTMLDivElement).style.borderColor=STATUS_COLORS[g]+'66';(e.currentTarget as HTMLDivElement).style.background='var(--surface2)'}}
                onMouseLeave={e=>{(e.currentTarget as HTMLDivElement).style.borderColor='var(--border)';(e.currentTarget as HTMLDivElement).style.background='var(--surface)'}}>
                <span style={{ fontFamily:'var(--font-mono)', fontWeight:700, fontSize:18, color: STATUS_COLORS[g], minWidth:44, flexShrink:0 }}>{c.code}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight:600, fontSize:14, marginBottom:3 }}>{c.name}</div>
                  <div style={{ fontSize:12, color:'var(--text-muted)', lineHeight:1.5 }}>{c.desc}</div>
                </div>
                <CopyButton
                  text={String(c.code)}
                  variant="icon"
                  toastMessage={`HTTP ${c.code} copied to clipboard`}
                  title={`Copy HTTP ${c.code}`}
                />
              </div>
            )
          })}
        </div>
      </div>
    </ToolLayout>
  )
}
