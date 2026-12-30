import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bot, Info, MonitorDown, SlidersHorizontal, Timer } from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import { useSettings } from '../lib/settings'
import { appVersion, inDesktopApp } from '../lib/updater'
import { NAV_H, NATIVE_SHELL } from '../lib/shell'
import { useIsDark } from '../hooks/useIsDark'
import { switchTheme } from '../lib/theme'
import { playBeep } from '../lib/beep'
import CopyButton from '../components/CopyButton'

const REPO_URL = 'https://github.com/santoshP0/Devtools'
const RELEASES_URL = `${REPO_URL}/releases/latest`
const BUY_ME_A_COFFEE_URL = 'https://buymeacoffee.com/santosh.pk'
const BUY_ME_A_COFFEE_LOGO = 'https://cdn.buymeacoffee.com/buttons/bmc-new-btn-logo.svg'

interface Asset { os: 'mac' | 'windows' | 'linux'; label: string; url: string }
function assetInfo(name: string): { os: Asset['os']; label: string } | null {
  if (name.endsWith('.dmg')) {
    if (name.includes('universal')) return { os: 'mac', label: 'macOS (Universal)' }
    if (name.includes('aarch64') || name.includes('arm64')) return { os: 'mac', label: 'macOS (Apple chip)' }
    if (name.includes('x64') || name.includes('x86_64') || name.includes('intel')) return { os: 'mac', label: 'macOS (Intel)' }
    return { os: 'mac', label: 'macOS' }
  }
  if (name.endsWith('.exe')) return { os: 'windows', label: 'Windows' }
  if (name.endsWith('.AppImage')) return { os: 'linux', label: 'Linux (AppImage)' }
  if (name.endsWith('.deb')) return { os: 'linux', label: 'Linux (deb)' }
  return null
}

const TABS = [
  { id: 'general', label: 'General', Icon: SlidersHorizontal },
  { id: 'time', label: 'Time Tracker', Icon: Timer },
  ...(inDesktopApp ? [{ id: 'agents', label: 'Agent access', Icon: Bot }] : []),
  { id: 'app', label: inDesktopApp ? 'Updates' : 'Get the app', Icon: MonitorDown },
  { id: 'about', label: 'About', Icon: Info },
]

export default function Settings() {
  const { settings, setSetting } = useSettings()
  const dark = useIsDark()
  const [params] = useSearchParams()
  const tab = TABS.find(t => t.id === params.get('tab'))?.id ?? 'general'
  const [version, setVersion] = useState('')
  const [assets, setAssets] = useState<Asset[] | null>(null)

  useEffect(() => { appVersion().then(setVersion) }, [])
  useEffect(() => {
    if (inDesktopApp) return
    fetch(`https://api.github.com/repos/santoshP0/Devtools/releases/latest`)
      .then(r => r.json())
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .then(j => setAssets(((j.assets ?? []) as any[])
        .map(a => { const i = assetInfo(a.name); return i && { ...i, url: a.browser_download_url as string } })
        .filter((a): a is Asset => Boolean(a))))
      .catch(() => setAssets([]))
  }, [])

  return (
    <div style={{
      // the desktop shell already sits below the navbar
      minHeight: NATIVE_SHELL ? undefined : `calc(100vh - ${NAV_H}px)`, marginTop: NATIVE_SHELL ? 0 : NAV_H,
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      padding: '24px 24px 40px', color: 'var(--sketch-text)',
      fontFamily: "'Architects Daughter', var(--font-sans)",
    }}>
      <div style={{ width: '100%', maxWidth: 960 }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 28, fontWeight: 700 }}>Settings</h1>
        <p style={{ margin: '0 0 18px', fontSize: 14, opacity: 0.7 }}>
          Preferences are saved on this device only.
        </p>

        {/* The menu sits beside the section, and moves above it when space is tight */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <nav aria-label="Settings sections" style={{ flex: '1 0 200px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {TABS.map(({ id, label, Icon }) => (
            <Link
              key={id} to={`/settings?tab=${id}`} replace aria-current={id === tab ? 'page' : undefined}
              style={{
                flex: '1 1 150px', display: 'flex', alignItems: 'center', gap: 10,
                padding: '9px 12px', borderRadius: 8, border: '2px solid', textDecoration: 'none',
                fontSize: 15, fontWeight: 700,
                borderColor: id === tab ? 'var(--sketch-text)' : 'transparent',
                background: id === tab ? 'var(--sketch-text)' : 'transparent',
                color: id === tab ? 'var(--sketch-bg)' : 'var(--sketch-text)',
              }}
            >
              <Icon size={17} aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        <div style={{ flex: '999 1 440px', minWidth: 0 }}>
        {tab === 'general' && (
        <Section title="General">
          <Row title="Theme" desc="Light or dark — applies everywhere instantly.">
            <Segmented
              value={dark ? 'dark' : 'light'}
              onChange={(v, origin) => switchTheme(v as 'light' | 'dark', origin)}
              options={[{ v: 'light', label: '☀ Light' }, { v: 'dark', label: '☾ Dark' }]}
            />
          </Row>
          <ToggleRow
            title="Quick-access favourites"
            desc="Show your starred tools at the top of the home page and in the tool switcher."
            checked={settings.favoritesQuickAccess}
            onChange={v => setSetting('favoritesQuickAccess', v)}
          />
        </Section>
        )}

        {tab === 'time' && (
        <Section title="Time Tracker">
          <Row title="Show running timer in" desc="Where a running timer stays visible. The menu-bar tray is desktop-only.">
            <Segmented
              value={settings.timerIndicator}
              onChange={v => setSetting('timerIndicator', v as 'both' | 'bar' | 'tray')}
              options={[{ v: 'both', label: 'Both' }, { v: 'bar', label: 'Top bar' }, { v: 'tray', label: 'Menu-bar' }]}
            />
          </Row>
          <ToggleRow
            title="Notify when a countdown ends"
            desc="Show a desktop notification the moment a countdown reaches its target, even if the app is in the background."
            checked={settings.timerNotify}
            onChange={v => setSetting('timerNotify', v)}
          />
          <ToggleRow
            title="Beep when a countdown ends"
            desc="Play a short sound the moment a countdown reaches its target."
            checked={settings.timerBeep}
            onChange={v => setSetting('timerBeep', v)}
          />
          <Row title="Beep volume" desc="How loud the finish beep is.">
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="range" min={0} max={100}
                value={Math.round(settings.timerVolume * 100)}
                disabled={!settings.timerBeep}
                onChange={e => setSetting('timerVolume', Number(e.target.value) / 100)}
                style={{ width: 120, accentColor: 'var(--sketch-text)', opacity: settings.timerBeep ? 1 : 0.4 }}
              />
              <button
                onClick={() => playBeep(settings.timerVolume)}
                disabled={!settings.timerBeep}
                style={{ ...linkBtn, background: 'var(--surface)', color: 'var(--sketch-text)', cursor: settings.timerBeep ? 'pointer' : 'not-allowed', opacity: settings.timerBeep ? 1 : 0.4 }}
              >
                Test
              </button>
            </span>
          </Row>
        </Section>
        )}

        {tab === 'agents' && <AgentAccess />}

        {/* ── Get the app / Desktop app — differentiated ── */}
        {tab === 'app' && (inDesktopApp ? (
          <Section title="Updates">
            <Row title="Version" desc="The installed DevToolbox build.">
              <span style={{ fontSize: 13, fontFamily: 'var(--font-mono)', opacity: 0.8 }}>{version || '…'}</span>
            </Row>
            <ToggleRow
              title="Check automatically"
              desc="Look for a new version on launch and offer it. Nothing downloads until you accept."
              checked={settings.autoUpdate}
              onChange={v => setSetting('autoUpdate', v)}
            />
            <Row title="Check now" desc="Look for a new version and install it.">
              <Link to="/about" style={linkBtn}>Check</Link>
            </Row>
          </Section>
        ) : (
          <Section title="Get the app">
            <div style={{ padding: '11px 0', borderTop: '1px dashed var(--sketch-text)' }}>
              <p style={{ fontSize: 13.5, opacity: 0.8, lineHeight: 1.6, margin: '0 0 12px' }}>
                The desktop app adds native tools — FFmpeg media compression — and works offline.
              </p>
              {assets === null && <span style={{ fontSize: 13, opacity: 0.6 }}>loading downloads…</span>}
              {assets && assets.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {assets.map(a => (
                    <a key={a.url} href={a.url} style={{ ...linkBtn, background: 'var(--surface)', color: 'var(--sketch-text)' }}>⬇ {a.label}</a>
                  ))}
                </div>
              )}
              {assets && assets.length === 0 && (
                <a href={RELEASES_URL} target="_blank" rel="noreferrer" style={linkBtn}>See all downloads →</a>
              )}
            </div>
          </Section>
        ))}

        {tab === 'about' && (
        <>
        {/* ── About ── */}
        <Section title="About">
          <Row title="DevToolbox" desc="A fast, local-first box of developer tools — everything runs in your browser, nothing is uploaded.">
            {version && <span style={{ fontSize: 12.5, fontFamily: 'var(--font-mono)', opacity: 0.7 }}>v{version.replace(/^v/, '')}</span>}
          </Row>
          <Row title="Links">
            <span style={{ display: 'flex', gap: 8 }}>
              <a href={REPO_URL} target="_blank" rel="noreferrer" style={{ ...linkBtn, background: 'var(--surface)', color: 'var(--sketch-text)' }}>GitHub</a>
              <Link to="/about" style={linkBtn}>Full about →</Link>
            </span>
          </Row>
        </Section>

        {/* ── Support — desktop only; the web app uses the floating widget ── */}
        {inDesktopApp && (
          <Section title="Buy me a coffee">
            <div style={{
              display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 14,
              padding: '11px 0', borderTop: '1px dashed var(--sketch-text)',
            }}>
              <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>A small request</div>
                <div style={{ fontSize: 13, opacity: 0.7, marginTop: 2, lineHeight: 1.5, fontFamily: 'var(--font-sans)' }}>
                  DevToolbox is free and independently maintained. If it saves you time, buying me a coffee would mean a lot and help me keep improving it. No pressure — thank you for using the app.
                </div>
              </div>
              <a
                href={BUY_ME_A_COFFEE_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Support DevToolbox on Buy Me a Coffee"
                style={{
                  ...linkBtn,
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  background: '#FFDD00', color: '#111', whiteSpace: 'nowrap',
                }}
              >
                <img
                  src={BUY_ME_A_COFFEE_LOGO}
                  alt=""
                  aria-hidden="true"
                  width="14"
                  height="20"
                  style={{ display: 'block', width: 14, height: 20, objectFit: 'contain' }}
                />
                Buy me a coffee
              </a>
            </div>
          </Section>
        )}
        </>
        )}
        </div>
        </div>
      </div>
    </div>
  )
}

interface AgentStatus {
  enabled: boolean; running: boolean; port: number; token: string; folder: string
  error: string | null; recent: { tool: string; ok: boolean; ms: number; at: number }[]
}

function AgentAccess() {
  const [s, setS] = useState<AgentStatus | null>(null)
  const [port, setPort] = useState('')
  const [error, setError] = useState('')
  const [confirmToken, setConfirmToken] = useState(false)

  const refresh = () => invoke<AgentStatus>('agent_status').then(setS).catch(e => setError(String(e)))
  useEffect(() => {
    refresh()
    const id = setInterval(refresh, 2000)   // keeps the call list current while this page is open
    return () => clearInterval(id)
  }, [])

  const change = async (c: { enabled?: boolean; port?: number; folder?: string; newToken?: boolean }) => {
    setError('')
    try {
      await invoke('agent_configure', c)
      if (c.enabled) await (await import('../agent/bridge')).startAgentBridge()
    } catch (e) { setError(String(e)) }
    await refresh()
  }
  const savePort = () => {
    const n = Number(port)
    if (port && n !== s?.port) {
      if (Number.isInteger(n) && n >= 1024 && n <= 65535) change({ port: n })
      else setError('Use a port from 1024 to 65535')
    }
    setPort('')
  }
  const pickFolder = async () => {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const folder = await open({ directory: true, defaultPath: s?.folder })
    if (typeof folder === 'string') change({ folder })
  }

  const plain: CSSProperties = { ...linkBtn, background: 'var(--surface)', color: 'var(--sketch-text)', cursor: 'pointer' }
  const url = `http://127.0.0.1:${s?.port}/mcp`
  const setups = s ? [
    { name: 'Claude Code', desc: 'Run this once in a terminal.', text: `claude mcp add --scope user --transport http devtoolbox ${url} --header "Authorization: Bearer ${s.token}"` },
    { name: 'Cursor', desc: 'Add this to ~/.cursor/mcp.json.', text: JSON.stringify({ mcpServers: { devtoolbox: { url, headers: { Authorization: `Bearer ${s.token}` } } } }, null, 2) },
    { name: 'Plain HTTP', desc: 'For scripts and other agents. GET /v1/tools lists every tool.', text: `curl -X POST http://127.0.0.1:${s.port}/v1/tools/slugify -H "Authorization: Bearer ${s.token}" -H "Content-Type: application/json" -d '{"text":"Hello World"}'` },
  ] : []

  return (
    <Section title="Agent access">
      <ToggleRow
        title="Let AI agents use these tools"
        desc="Runs a server that only programs on this computer can reach. An agent with your token can open any file you can, and saves results to the output folder. The app must be open or in the tray."
        checked={s?.enabled ?? false}
        onChange={v => change({ enabled: v })}
      />
      {(error || s?.error) && <div role="alert" className="error-msg" style={{ marginBottom: 14 }}>{error || s?.error}</div>}
      {s?.enabled && (
        <>
          {setups.map(x => (
            <Row key={x.name} title={x.name} desc={x.desc}><CopyButton text={x.text} /></Row>
          ))}
          <Row title="Output folder" desc={s.folder}>
            <button onClick={pickFolder} style={plain}>Change</button>
          </Row>
          <Row title="Port" desc="Agents need the new setup text after a change.">
            <input
              aria-label="Port" inputMode="numeric" value={port || String(s.port)}
              onChange={e => setPort(e.target.value.replace(/\D/g, ''))}
              onBlur={savePort} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
              style={{ width: 90, padding: '6px 10px', border: '2px solid var(--sketch-text)', borderRadius: 6, background: 'var(--surface)', color: 'var(--sketch-text)', fontFamily: 'var(--font-mono)' }}
            />
          </Row>
          <Row title="Access token" desc={confirmToken ? 'Agents you already set up will stop working until you give them the new token.' : 'Replace it if someone else may have seen it.'}>
            <span style={{ display: 'flex', gap: 8 }}>
              {confirmToken && <button onClick={() => setConfirmToken(false)} style={plain}>Cancel</button>}
              <button onClick={() => { if (confirmToken) change({ newToken: true }); setConfirmToken(!confirmToken) }} style={plain}>
                {confirmToken ? 'Replace' : 'New token'}
              </button>
            </span>
          </Row>
          <div style={{ padding: '11px 0', borderTop: '1px dashed var(--sketch-text)' }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Recent calls</div>
            {s.recent.length === 0
              ? <div style={{ fontSize: 13, opacity: 0.7, marginTop: 2, fontFamily: 'var(--font-sans)' }}>None since the app started.</div>
              : (
                <div style={{ maxHeight: 180, overflowY: 'auto', marginTop: 6, fontSize: 12.5, fontFamily: 'var(--font-mono)' }}>
                  {s.recent.map((r, i) => (
                    <div key={i} style={{ display: 'flex', gap: 12, padding: '3px 0' }}>
                      <span style={{ opacity: 0.6 }}>{new Date(r.at).toLocaleTimeString()}</span>
                      <span style={{ flex: 1 }}>{r.tool}</span>
                      <span>{r.ok ? 'ok' : 'failed'}</span>
                      <span style={{ opacity: 0.6 }}>{r.ms} ms</span>
                    </div>
                  ))}
                </div>
              )}
          </div>
        </>
      )}
    </Section>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{
      background: 'var(--surface)', border: '2px solid var(--sketch-text)',
      boxShadow: '4px 4px 0px var(--sketch-text)', borderRadius: 10,
      padding: '2px 20px', marginBottom: 18,
    }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', opacity: 0.6, padding: '10px 0 4px' }}>
        {title}
      </div>
      {children}
    </div>
  )
}

function Row({ title, desc, children }: { title: string; desc?: string; children?: ReactNode }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 16,
      padding: '11px 0', borderTop: '1px dashed var(--sketch-text)',
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{title}</div>
        {desc && <div style={{ fontSize: 13, opacity: 0.7, marginTop: 2, lineHeight: 1.45, fontFamily: 'var(--font-sans)' }}>{desc}</div>}
      </div>
      {children && <div style={{ flexShrink: 0 }}>{children}</div>}
    </div>
  )
}

function ToggleRow({ title, desc, checked, onChange }: {
  title: string; desc?: string; checked: boolean; onChange: (v: boolean) => void
}) {
  return (
    <Row title={title} desc={desc}>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </Row>
  )
}

// Native-feeling switch. A span (not a checkbox/button) so the global sketch
// form chrome doesn't reshape it; the sketch look is kept via border + shadow.
function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span
      role="switch"
      aria-checked={checked}
      aria-label={label}
      tabIndex={0}
      onClick={() => onChange(!checked)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChange(!checked) } }}
      style={{
        display: 'inline-flex', alignItems: 'center',
        width: 46, height: 26, borderRadius: 999, padding: 2,
        border: '2px solid var(--sketch-text)',
        background: checked ? 'var(--sketch-text)' : 'var(--surface2)',
        boxShadow: '2px 2px 0px var(--sketch-text)',
        cursor: 'pointer', transition: 'background 0.2s ease',
        justifyContent: 'flex-start',
      }}
    >
      <span style={{
        width: 18, height: 18, borderRadius: '50%',
        background: checked ? 'var(--sketch-bg)' : 'var(--sketch-text)',
        transform: checked ? 'translateX(20px)' : 'translateX(0)',
        transition: 'transform 0.2s cubic-bezier(0.22,1,0.36,1), background 0.2s ease',
      }} />
    </span>
  )
}

function Segmented({ value, onChange, options }: { value: string; onChange: (v: string, origin?: { x: number; y: number }) => void; options: { v: string; label: string }[] }) {
  return (
    <span style={{ display: 'inline-flex', border: '2px solid var(--sketch-text)', borderRadius: 8, overflow: 'hidden', boxShadow: '2px 2px 0px var(--sketch-text)' }}>
      {options.map((o, i) => {
        const active = value === o.v
        return (
          <span
            key={o.v}
            role="button"
            tabIndex={0}
            onClick={e => onChange(o.v, { x: e.clientX, y: e.clientY })}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChange(o.v) } }}
            style={{
              padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
              fontFamily: "'Architects Daughter', var(--font-sans)",
              borderLeft: i ? '2px solid var(--sketch-text)' : 'none',
              background: active ? 'var(--sketch-text)' : 'var(--surface)',
              color: active ? 'var(--sketch-bg)' : 'var(--sketch-text)',
            }}
          >
            {o.label}
          </span>
        )
      })}
    </span>
  )
}

const linkBtn: CSSProperties = {
  display: 'inline-block', padding: '6px 14px', borderRadius: 6,
  background: 'var(--sketch-text)', color: 'var(--sketch-bg)',
  border: '2px solid var(--sketch-text)', fontSize: 13, fontWeight: 700,
  textDecoration: 'none', fontFamily: "'Architects Daughter', var(--font-sans)",
}
