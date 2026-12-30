import { execFile } from 'child_process'
import { accessSync, constants, mkdirSync } from 'fs'
import { homedir, platform } from 'os'
import { join } from 'path'
import { app } from 'electron'
import type { AiCliStatus, AiProvider } from '@shared/types'
import { providerMeta } from '@shared/ai-providers'
import { buildEnv } from '../terminal/pty-session'
import { isCliEnabled } from '../db/repos/settings-repo'

// ตรวจ CLI ของ subscription (codex / claude) ที่ผู้ใช้ติดตั้งเอง — ถามสถานะผ่านคำสั่งของ CLI เท่านั้น
// ไม่อ่านไฟล์ credential / token ของ CLI เด็ดขาด (login ต้องจบในโปรแกรมของเจ้าของเท่านั้น)

/**
 * env ให้ CLI — ตัดตัวแปรที่ทำให้ CLI ไม่ใช้แพ็กของผู้ใช้
 * (เช่น ANTHROPIC_API_KEY ใน shell → claude จะคิดเงินผ่าน API แทน โดยผู้ใช้ไม่รู้ตัว)
 */
export function cliEnv(bin: 'codex' | 'claude'): Record<string, string> {
  const env = buildEnv()
  // ตัวที่ผู้ใช้ตั้งใจตั้งเองสำหรับแพ็ก/ที่เก็บค่า — ต้องคงไว้
  const keep = new Set(['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN', 'CODEX_HOME'])
  const drop = bin === 'claude' ? /^(ANTHROPIC_|CLAUDE)/ : /^(OPENAI_|CODEX_)/
  for (const k of Object.keys(env)) if (drop.test(k) && !keep.has(k)) delete env[k]
  if (bin === 'claude') {
    env.MCP_TOOL_TIMEOUT = '1800000' // รออนุมัติ/คำสั่งยาว ๆ ได้
    env.ENABLE_TOOL_SEARCH = 'false' // โหลดเครื่องมือของ Perms ครบตั้งแต่ต้น
  }
  return env
}

/** โฟลเดอร์ว่างให้ CLI ใช้เป็น cwd — กันไปโหลด CLAUDE.md/AGENTS.md ของโปรเจกต์อื่นเข้ามา */
export function cliWorkDir(): string {
  const dir = join(app.getPath('userData'), 'ai-cli')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function run(
  file: string,
  args: string[],
  opts: { env?: Record<string, string>; timeout?: number } = {}
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { env: opts.env ?? buildEnv(), timeout: opts.timeout ?? 10_000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : null) : 0
      resolve({ code, stdout: String(stdout), stderr: String(stderr) })
    })
  })
}

function isExecutable(p: string): boolean {
  try {
    accessSync(p, constants.X_OK)
    return true
  } catch {
    return false
  }
}

const binCache = new Map<string, string | null>()

/** หา path ของโปรแกรมผ่าน PATH ของ login shell (แอปที่เปิดจาก Finder ได้ PATH สั้น) */
export async function resolveBin(bin: 'codex' | 'claude'): Promise<string | null> {
  if (binCache.get(bin)) return binCache.get(bin) ?? null
  let found: string | null = null
  if (platform() === 'win32') {
    const r = await run('where', [bin])
    found = r.code === 0 ? r.stdout.split(/\r?\n/)[0]?.trim() || null : null
  } else {
    const r = await run('/bin/sh', ['-c', `command -v ${bin}`])
    found = r.code === 0 ? r.stdout.trim() || null : null
  }
  // ติดตั้งไว้ที่มาตรฐานแต่ไม่อยู่ใน PATH ของ login shell (เช่นตั้ง PATH ไว้แค่ใน .zshrc)
  if (!found && platform() !== 'win32') {
    const home = homedir()
    found =
      [`${home}/.local/bin/${bin}`, `${home}/.claude/local/${bin}`, `/opt/homebrew/bin/${bin}`, `/usr/local/bin/${bin}`].find(
        isExecutable
      ) ?? null
  }
  binCache.set(bin, found)
  return found
}

export async function cliStatus(provider: AiProvider): Promise<AiCliStatus> {
  const meta = providerMeta(provider)
  const enabled = isCliEnabled(provider)
  const base: AiCliStatus = { installed: false, version: null, loggedIn: false, authMethod: null, enabled }
  if (!meta.cli) return { ...base, error: 'not a CLI provider' }
  binCache.delete(meta.cli.bin) // กดตรวจใหม่ = หาใหม่ (เผื่อเพิ่งติดตั้ง)
  const bin = await resolveBin(meta.cli.bin)
  if (!bin) return base
  const env = cliEnv(meta.cli.bin)
  const ver = await run(bin, ['--version'], { env })
  const version = ver.stdout.trim().split('\n')[0] || null

  if (meta.cli.bin === 'claude') {
    const r = await run(bin, ['auth', 'status', '--json'], { env })
    try {
      const j = JSON.parse(r.stdout) as { loggedIn?: boolean; authMethod?: string }
      return { ...base, installed: true, version, loggedIn: !!j.loggedIn, authMethod: j.authMethod ?? null }
    } catch {
      return { ...base, installed: true, version, error: (r.stderr || r.stdout).trim().slice(0, 300) }
    }
  }

  // codex: "Logged in using ChatGPT" / "Logged in using an API key" / exit≠0 เมื่อยังไม่ login
  const r = await run(bin, ['login', 'status'], { env })
  const text = `${r.stdout}\n${r.stderr}`.trim()
  const m = text.match(/Logged in using (?:an? )?(.+)/i)
  return {
    ...base,
    installed: true,
    version,
    loggedIn: r.code === 0 && !!m,
    authMethod: m ? m[1].trim() : null
  }
}
