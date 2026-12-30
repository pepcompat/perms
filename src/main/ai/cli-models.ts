import { spawn } from 'child_process'
import type { AiCliModel, AiProvider } from '@shared/types'
import { providerMeta } from '@shared/ai-providers'
import { cliEnv, cliWorkDir, resolveBin, run } from './cli-status'

// รายชื่อโมเดลที่ CLI ของผู้ใช้รองรับ "ตอนนี้" — ถามจาก CLI เอง จะได้ไม่ต้องไล่แก้ลิสต์ในโค้ด
// ทุกครั้งที่มีรุ่นใหม่ · ถามไม่ได้ (CLI เก่า/ไม่ได้ติดตั้ง) → ใช้ลิสต์สำรองใน ai-providers.ts

const TTL = 10 * 60_000
const cache = new Map<AiProvider, { at: number; models: AiCliModel[] }>()

interface CodexModel {
  slug: string
  display_name?: string
  description?: string
  visibility?: string
  priority?: number
}

/** ผลของ `codex debug models` → เฉพาะตัวที่ codex โชว์ให้ผู้ใช้เลือก */
export function parseCodexModels(json: string): AiCliModel[] {
  const list = (JSON.parse(json) as { models?: CodexModel[] }).models ?? []
  return list
    .filter((m) => m.slug && m.visibility === 'list')
    .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
    .map((m) => ({ id: m.slug, label: m.display_name || m.slug, description: m.description }))
}

interface ClaudeModel {
  value: string
  displayName?: string
  description?: string
}

/** ผลของ control request `initialize` · ตัดราคาต่อ token ออก (ใช้แพ็ก ไม่ได้จ่ายตาม token) */
export function parseClaudeModels(list: ClaudeModel[]): AiCliModel[] {
  return list
    .filter((m) => m.value)
    .map((m) => ({
      id: m.value,
      label: m.displayName || m.value,
      description: m.description?.replace(/\s*·\s*\$.*$/, '')
    }))
}

async function codexModels(bin: string): Promise<AiCliModel[]> {
  const r = await run(bin, ['debug', 'models'], { env: cliEnv('codex'), timeout: 15_000 })
  return r.code === 0 ? parseCodexModels(r.stdout) : []
}

/** ถาม claude ผ่าน stream-json — แค่ handshake ไม่ได้ส่งข้อความหาโมเดล จึงไม่กินโควตา */
function claudeModels(bin: string): Promise<AiCliModel[]> {
  return new Promise((resolve) => {
    const child = spawn(
      bin,
      [
        '-p',
        '--input-format',
        'stream-json',
        '--output-format',
        'stream-json',
        '--verbose',
        '--tools',
        '',
        '--strict-mcp-config',
        '--setting-sources',
        ''
      ],
      { cwd: cliWorkDir(), env: cliEnv('claude'), stdio: ['pipe', 'pipe', 'ignore'] }
    )
    let buf = ''
    const finish = (models: AiCliModel[]): void => {
      clearTimeout(timer)
      child.kill('SIGTERM')
      resolve(models)
    }
    const timer = setTimeout(() => finish([]), 15_000)
    child.on('error', () => finish([]))
    child.on('close', () => finish([]))
    child.stdin.on('error', () => {})
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (d: string) => {
      buf += d
      let nl: number
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        try {
          const ev = JSON.parse(line)
          if (ev.type === 'control_response') return finish(parseClaudeModels(ev.response?.response?.models ?? []))
        } catch {
          /* ไม่ใช่ JSON — ข้าม */
        }
      }
    })
    child.stdin.write(
      JSON.stringify({ type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } }) + '\n'
    )
  })
}

export async function cliModels(provider: AiProvider): Promise<AiCliModel[]> {
  const meta = providerMeta(provider)
  const fallback = meta.models.map((id) => ({ id, label: id }))
  if (!meta.cli) return fallback
  const hit = cache.get(provider)
  if (hit && Date.now() - hit.at < TTL) return hit.models
  try {
    const bin = await resolveBin(meta.cli.bin)
    const live = !bin ? [] : meta.cli.bin === 'codex' ? await codexModels(bin) : await claudeModels(bin)
    if (!live.length) return fallback
    const models = live.some((m) => m.id === 'default') ? live : [{ id: 'default', label: 'Default' }, ...live]
    cache.set(provider, { at: Date.now(), models })
    return models
  } catch {
    return fallback
  }
}
