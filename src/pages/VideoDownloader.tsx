import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import { downloadDir } from '@tauri-apps/api/path'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import ToolLayout from '../components/ToolLayout'
import { useToast } from '../components/Toast'
import { queueForRoute } from '../lib/openWith'

const RELEASES_URL = 'https://github.com/santoshP0/Devtools/releases/latest'
const DEST_KEY = 'dt-download-dir'

interface Quality { id: string; width: number; height: number; fps: number; codec: string; hdr: boolean; size: number | null; hasAudio: boolean }
interface Info { title: string; uploader: string; duration: number | null; thumbnail: string; live: boolean; fromPlaylist: boolean; hasAudio: boolean; qualities: Quality[] }
interface Progress { stage: 'download' | 'convert'; done: number; total: number; speed: number; eta: number }
type Choice = { kind: 'video'; format: string } | { kind: 'mp3' } | { kind: 'm4a' }
interface Job { id: string; title: string; label: string; state: 'running' | 'done' | 'failed'; progress?: Progress; path?: string; error?: string }

const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`)
const clock = (s: number) => {
  const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, p = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${p(m)}:${p(t % 60)}` : `${m}:${p(t % 60)}`
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
// "1080p" means the short side, so a vertical 1080x1920 clip is 1080p as well
const lines = (q: Quality) => (q.width ? Math.min(q.width, q.height) : q.height)
const qualityLabel = (q: Quality) => `${lines(q)}p${q.fps > 30 ? q.fps : ''}${q.hdr ? ' HDR' : ''}`
const parseChoice = (v: string): Choice => (v === 'mp3' || v === 'm4a' ? { kind: v } : { kind: 'video', format: v.slice(2) })

export default function VideoDownloader() {
  if (!isTauri()) {
    return (
      <ToolLayout title="Video Downloader" description="Save a video from a link, in the quality you choose. Desktop app exclusive.">
        <div className="panel" style={{ maxWidth: 560, margin: '40px auto', padding: 32, textAlign: 'center' }}>
          <h2 style={{ fontSize: 20, marginBottom: 10 }}>Available in the desktop app</h2>
          <p style={{ fontSize: 14, color: 'var(--text-dim)', lineHeight: 1.7, marginBottom: 20 }}>
            Browsers can't download from video sites directly. The desktop app does it on your own computer.
          </p>
          <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="btn-primary" style={{ display: 'inline-block', padding: '10px 24px' }}>Download Desktop App</a>
        </div>
      </ToolLayout>
    )
  }
  return <Downloader />
}

function Downloader() {
  const [version, setVersion] = useState('')   // empty until the downloader is ready
  const [setup, setSetup] = useState<{ name: string; done: number; total: number } | null>(null)
  const [setupError, setSetupError] = useState('')
  const [url, setUrl] = useState('')
  const [probing, setProbing] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState<(Info & { url: string }) | null>(null)
  const [choice, setChoice] = useState('')
  const [dest, setDest] = useState('')
  const [jobs, setJobs] = useState<Job[]>([])
  const probeId = useRef(0)
  const navigate = useNavigate()
  const toast = useToast()

  const prepare = () => {
    setSetupError('')
    invoke<string>('dl_prepare').then(setVersion).catch(e => setSetupError(message(e)))
  }

  useEffect(() => {
    prepare()
    let saved: string | null = null
    try { saved = localStorage.getItem(DEST_KEY) } catch { /* blocked */ }
    if (saved) setDest(saved)
    else downloadDir().then(setDest).catch(() => {})

    const subs = [
      listen<{ name: string; done: number; total: number }>('dl-setup', e => setSetup(e.payload)),
      listen<{ id: string; progress: Progress }>('dl-progress', e =>
        setJobs(js => js.map(j => (j.id === e.payload.id ? { ...j, progress: e.payload.progress } : j)))),
    ]
    return () => { subs.forEach(s => s.then(un => un())) }
  }, [])

  const probe = async () => {
    const link = url.trim()
    if (!link) return
    const id = ++probeId.current
    setProbing(true); setError(''); setInfo(null)
    try {
      const r = await invoke<Info>('dl_probe', { url: link }).catch(async e => {
        // Sites change often and break older versions, so try once more if there is a newer one
        const now = await invoke<string>('dl_update').catch(() => version)
        if (now === version) throw e
        setVersion(now)
        return invoke<Info>('dl_probe', { url: link })
      })
      if (id !== probeId.current) return
      setInfo({ ...r, url: link })
      // H.264 up to 1080p plays everywhere, including the Video Editor
      const start = r.qualities.find(q => q.codec === 'H.264' && lines(q) <= 1080) ?? r.qualities[0]
      setChoice(start ? `v:${start.id}` : 'mp3')
    } catch (e) { if (id === probeId.current) setError(message(e)) }
    finally { if (id === probeId.current) setProbing(false) }
  }

  const pickDest = async () => {
    const d = await open({ directory: true, multiple: false, defaultPath: dest || undefined })
    if (typeof d !== 'string') return
    setDest(d)
    try { localStorage.setItem(DEST_KEY, d) } catch { /* blocked */ }
  }

  const start = async () => {
    if (!info || !dest) return
    const id = crypto.randomUUID(), c = parseChoice(choice)
    const q = c.kind === 'video' ? info.qualities.find(x => x.id === c.format) : undefined
    const update = (p: Partial<Job>) => setJobs(js => js.map(j => (j.id === id ? { ...j, ...p } : j)))
    setJobs(js => [{ id, title: info.title, label: q ? `${qualityLabel(q)} ${q.codec}` : c.kind.toUpperCase(), state: 'running' }, ...js])
    try {
      const path = await invoke<string>('dl_download', { id, url: info.url, choice: c, dest })
      update({ state: 'done', path })
    } catch (e) { update({ state: 'failed', error: message(e) }) }
  }

  const edit = (path: string) => { queueForRoute('/video-editor', path); navigate('/video-editor') }

  // two parts of about the same size, shown as one bar
  const part = setup?.total ? setup.done / setup.total : 0
  const percent = Math.floor(((setup?.name === 'yt-dlp' ? 1 : 0) + part) * 50)

  return (
    <ToolLayout title="Video Downloader" description="Save a video from a link, in the quality you choose.">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 820, width: '100%', margin: '0 auto' }}>
        {!version && (setupError
          ? (
            <div role="alert" className="panel" style={{ padding: 28, textAlign: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: 15 }}>Could not get the downloader ready</div>
              <div style={{ fontSize: 13, color: 'var(--text-dim)', margin: '6px 0 16px', overflowWrap: 'anywhere' }}>{setupError}</div>
              <button className="btn-primary" onClick={prepare} style={{ padding: '8px 20px' }}>Try again</button>
            </div>
          )
          : setup && (
            <div className="panel" role="status" style={{ padding: 28, textAlign: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{percent < 100 ? 'Getting the downloader ready' : 'Almost there'}</div>
              <progress aria-label="Setup progress" max={100} value={percent < 100 ? percent : undefined} style={{ width: '100%', maxWidth: 420, height: 10, display: 'block', margin: '16px auto 10px', accentColor: 'var(--sketch-text)' }} />
              <div style={{ fontSize: 12.5, color: 'var(--text-dim)', fontVariantNumeric: 'tabular-nums' }}>{percent < 100 ? `${percent}% · only needed the first time` : 'Checking that everything works'}</div>
            </div>
          ))}

        {version && (
          <>
            <form onSubmit={e => { e.preventDefault(); probe() }} style={{ display: 'flex', gap: 8 }}>
              <input className="tool-input" type="url" autoFocus value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste a video link" aria-label="Video link" style={{ flex: 1 }} />
              <button className="btn-primary" disabled={probing || !url.trim()} style={{ padding: '8px 20px' }}>{probing ? 'Looking…' : 'Get video'}</button>
            </form>

            {info && (
              <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', gap: 14 }}>
                  {info.thumbnail && <img src={info.thumbnail} alt="" referrerPolicy="no-referrer" style={{ width: 176, aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 6, background: '#000', flexShrink: 0 }} />}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{info.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>{[info.uploader, info.duration ? clock(info.duration) : ''].filter(Boolean).join(' · ')}</div>
                    {info.fromPlaylist && <div style={{ fontSize: 12, marginTop: 6 }}>This link holds several videos. Only the first one is downloaded.</div>}
                    {info.live && <div style={{ fontSize: 12, marginTop: 6, color: '#ef4444' }}>This is live now. Download it after the stream ends.</div>}
                  </div>
                </div>

                <div role="radiogroup" aria-labelledby="dl-quality">
                  <div id="dl-quality" className="label">Quality</div>
                  <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
                    {[
                      ...info.qualities.map(q => ({ value: `v:${q.id}`, main: qualityLabel(q), detail: q.codec, size: q.size })),
                      ...(info.hasAudio ? [{ value: 'mp3', main: 'Audio only', detail: 'MP3', size: null }, { value: 'm4a', main: 'Audio only', detail: 'M4A', size: null }] : []),
                    ].map(o => (
                      <label key={o.value} style={{ display: 'grid', gridTemplateColumns: '20px 130px 1fr auto', gap: 8, alignItems: 'center', padding: '7px 12px', margin: 0, textTransform: 'none', fontSize: 13, cursor: 'pointer', borderBottom: '1px solid var(--border)', background: choice === o.value ? 'color-mix(in srgb, var(--accent) 16%, transparent)' : undefined }}>
                        <input type="radio" name="quality" checked={choice === o.value} onChange={() => setChoice(o.value)} />
                        <span style={{ fontWeight: 700 }}>{o.main}</span>
                        <span style={{ color: 'var(--text-dim)' }}>{o.detail}</span>
                        <span style={{ color: 'var(--text-dim)', fontVariantNumeric: 'tabular-nums' }}>{o.size ? `about ${mb(o.size)}` : ''}</span>
                      </label>
                    ))}
                  </div>
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '6px 0 0' }}>H.264 plays everywhere. VP9 and AV1 are smaller, but some players and the Video Editor preview may not show them.</p>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={dest}>Save to: {dest || 'choose a folder'}</span>
                  <button type="button" className="copy-btn" onClick={pickDest}>Change</button>
                  <button type="button" className="btn-primary" disabled={!dest || !choice || info.live} onClick={start} style={{ padding: '8px 20px' }}>Download</button>
                </div>
              </div>
            )}
          </>
        )}

        {error && <div role="alert" className="panel" style={{ padding: 14, fontSize: 13, color: '#ef4444', overflowWrap: 'anywhere' }}>{error}</div>}

        {jobs.map(j => {
          const p = j.progress, known = p && p.total > 0
          return (
            <div key={j.id} className="panel" style={{ padding: 14, fontSize: 13 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><b>{j.title}</b> · {j.label}</span>
                {j.state === 'running' && <button className="copy-btn" onClick={() => invoke('dl_cancel', { id: j.id })}>Cancel</button>}
                {j.state === 'done' && j.path && (
                  <>
                    <button className="copy-btn" onClick={() => revealItemInDir(j.path!).catch(e => toast.show(message(e)))}>Show in folder</button>
                    {!/\.(mp3|m4a)$/i.test(j.path) && <button className="copy-btn" onClick={() => edit(j.path!)}>Edit video</button>}
                  </>
                )}
                {j.state !== 'running' && <button className="copy-btn" onClick={() => setJobs(js => js.filter(x => x.id !== j.id))}>Clear</button>}
              </div>
              {j.state === 'running' && (
                <div style={{ marginTop: 8 }}>
                  <progress style={{ width: '100%', display: 'block' }} max={known ? p.total : undefined} value={known ? p.done : undefined} />
                  <div style={{ fontSize: 11.5, color: 'var(--text-dim)', marginTop: 4 }}>
                    {!p ? 'Starting…' : p.stage === 'convert' ? 'Converting…' : [`${mb(p.done)}${known ? ` of ${mb(p.total)}` : ''}`, p.speed ? `${mb(p.speed)}/s` : '', p.eta ? `${clock(p.eta)} left` : ''].filter(Boolean).join(' · ')}
                  </div>
                </div>
              )}
              {j.state === 'failed' && <div style={{ color: j.error === 'Cancelled' ? 'var(--text-dim)' : '#ef4444', marginTop: 6, overflowWrap: 'anywhere' }}>{j.error}</div>}
            </div>
          )
        })}
      </div>
    </ToolLayout>
  )
}
