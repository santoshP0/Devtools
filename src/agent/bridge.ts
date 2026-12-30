import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { runTool, toolList } from './run'

let started: Promise<unknown> | undefined

/** Answers calls the local server passes on. Safe to call more than once. */
export function startAgentBridge() {
  started ??= listen<{ id: string; name: string; args: unknown }>('agent-call', async ({ payload: { id, name, args } }) => {
    let ok = true, text: string
    try { text = await runTool(name, args) } catch (e) { ok = false; text = e instanceof Error ? e.message : String(e) }
    invoke('agent_result', { id, ok, text }).catch(() => {})
  })
  return started.then(() => invoke('agent_register', { tools: toolList }))
}
