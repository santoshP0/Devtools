import { useState } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyButton from '../components/CopyButton'
import { decodeJwt } from '../lib/logic/jwt'

export default function JwtDecoder() {
  const [token, setToken] = useState('')
  const [result, setResult] = useState<{ header: object; payload: object; signature: string } | null>(null)
  const [error, setError] = useState('')

  const decode = () => {
    setError('')
    setResult(null)
    try { setResult(decodeJwt(token)) } catch (e) { setError((e as Error).message) }
  }

  const expiry = result?.payload && 'exp' in (result.payload as Record<string, unknown>)
    ? new Date((result.payload as Record<string, number>).exp * 1000)
    : null

  const isExpired = expiry ? expiry < new Date() : null

  return (
    <ToolLayout title="JWT Decoder" description="Decode and inspect JSON Web Token headers and payloads.">
      <div className="space-y-4">
        <div>
          <label className="label">JWT Token</label>
          <textarea
            value={token}
            onChange={e => setToken(e.target.value)}
            placeholder="Paste your JWT here…"
            className="tool-textarea h-28"
            spellCheck={false}
          />
        </div>
        <button onClick={decode} className="btn-primary">Decode</button>

        {error && <div className="text-red-600 text-sm bg-red-50 border border-red-200 rounded-lg p-3">✗ {error}</div>}

        {result && (
          <div className="space-y-4">
            {expiry && (
              <div className={`text-sm rounded-lg p-3 border ${isExpired ? 'bg-red-950/40 border-red-800 text-red-400' : 'bg-emerald-950/40 border-emerald-800 text-emerald-400'}`}>
                {isExpired ? '✗ Token expired' : '✓ Token valid'} — expires {expiry.toLocaleString()}
              </div>
            )}

            {(['header', 'payload'] as const).map(part => (
              <div key={part}>
                <div className="flex justify-between items-center mb-1">
                  <label className="label capitalize">{part}</label>
                  <CopyButton text={JSON.stringify(result[part], null, 2)} />
                </div>
                <pre className="bg-white border border-slate-200 rounded-lg p-3 text-xs font-mono overflow-x-auto text-slate-700">
                  {JSON.stringify(result[part], null, 2)}
                </pre>
              </div>
            ))}

            <div>
              <label className="label">Signature (encoded)</label>
              <p className="bg-white border border-slate-200 rounded-lg p-3 text-xs font-mono break-all text-slate-500">
                {result.signature}
              </p>
            </div>

            <p className="text-xs text-slate-400">Note: this tool only decodes the token — it does not verify the signature.</p>
          </div>
        )}
      </div>
    </ToolLayout>
  )
}
