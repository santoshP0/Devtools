import { invoke } from '@tauri-apps/api/core'
import { check, type Schema } from './schema'
import { save, textToBase64, tools } from './registry'

/** Clients give up on slow calls, so past this a call turns into a job to ask about. */
const PATIENCE_MS = 45_000
/** Longer results go to a file: a huge reply would fill the agent's context. */
const MAX_TEXT = 100_000

interface Job { tool: string; done: boolean; work: Promise<string> }
const jobs = new Map<string, Job>()

const jobArg = { job_id: { type: 'string' as const, description: 'The id a slow call returned.' } }
const jobSchema: Schema = { type: 'object', properties: jobArg, required: ['job_id'], additionalProperties: false }

export const toolList = [
  ...tools.map(({ name, description, inputSchema, writes }) => ({ name, description, inputSchema, annotations: { readOnlyHint: !writes, destructiveHint: false } })),
  { name: 'job_status', description: 'Wait for a slow call and return its result. If it is still running, call this again.', inputSchema: jobSchema, annotations: { readOnlyHint: true, destructiveHint: false } },
  { name: 'cancel_download', description: 'Stop a running download_video job.', inputSchema: jobSchema, annotations: { readOnlyHint: false, destructiveHint: false } },
]

async function settle(id: string, patience: number): Promise<string> {
  const job = jobs.get(id)
  if (!job) throw new Error('No job with that id. Results are handed out once, and jobs end when the app closes.')
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>(r => { timer = setTimeout(() => r(null), patience) })
  try {
    const text = await Promise.race([job.work, late])
    if (text === null) return JSON.stringify({ job_id: id, status: 'running', tool: job.tool, next: 'Call job_status with this job_id.' })
    return text
  } finally {
    clearTimeout(timer)
    if (job.done) jobs.delete(id)
  }
}

async function toText(tool: string, value: unknown): Promise<string> {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  if (text.length <= MAX_TEXT) return text
  return JSON.stringify({ note: `The result has ${text.length} characters, so it was saved to a file.`, path: await save(`${tool}.txt`, textToBase64(text)) })
}

export async function runTool(name: string, args: unknown, patience = PATIENCE_MS): Promise<string> {
  if (name === 'job_status') return settle(check(args, jobSchema).job_id as string, patience)
  if (name === 'cancel_download') {
    const id = check(args, jobSchema).job_id as string
    if (jobs.get(id)?.tool !== 'download_video') throw new Error('No download with that id')
    await invoke('dl_cancel', { id })
    return 'Stopping. job_status will report it as cancelled.'
  }
  const tool = tools.find(t => t.name === name)
  if (!tool) throw new Error(`There is no tool named "${name}"`)
  const clean = check(args, tool.inputSchema)

  const id = crypto.randomUUID()
  const job: Job = { tool: name, done: false, work: Promise.resolve('') }
  job.work = (async () => toText(name, await tool.run(clean, id)))().finally(() => { job.done = true })
  job.work.catch(() => {})   // a failure is reported by settle; this only avoids an unhandled rejection
  jobs.set(id, job)
  return settle(id, patience)
}
