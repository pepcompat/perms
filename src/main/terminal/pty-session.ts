import { spawn as ptySpawn, type IPty } from 'node-pty'
import { exec as cpExec, execFile, execFileSync, spawn } from 'child_process'
import { readlink } from 'fs/promises'
import { platform } from 'os'
import type { TermSession, ExecResult } from './types'

function defaultShell(override?: string | null): string {
  if (override) return override
  if (platform() === 'win32') return process.env.COMSPEC || 'powershell.exe'
  if (process.env.SHELL) return process.env.SHELL
  return platform() === 'darwin' ? '/bin/zsh' : '/bin/bash'
}

/**
 * args ของ shell — เปิดเป็น **login shell** บน mac/linux ให้ได้ PATH/alias/ฟังก์ชัน
 * เหมือน Terminal.app (source /etc/zprofile → path_helper + ~/.zprofile/~/.zshrc)
 */
function shellArgs(): string[] {
  return platform() === 'win32' ? [] : ['-l']
}

/**
 * แอปที่เปิดจาก Finder/Dock ได้ PATH สั้น ๆ (ไม่รวม /usr/local/bin, /opt/homebrew/bin,
 * ~/.docker/bin ...) ทำให้ docker/brew/node หา command ไม่เจอ. ดึง PATH จริงจาก login shell
 * มาแทน แล้ว cache ไว้ครั้งเดียว. (คืน null บน win32 หรือถ้าดึงไม่ได้ → ใช้ process.env.PATH)
 */
let cachedPath: string | null | undefined
function loginPath(): string | null {
  if (cachedPath !== undefined) return cachedPath
  cachedPath = null
  if (platform() === 'win32') return null
  try {
    const marker = '__PERMS_PATH__'
    // ใช้ ${PATH} มีวงเล็บ (escaped ใน JS เป็น \${PATH}) — ถ้าใช้ $PATH เฉย ๆ shell จะกลืน
    // marker ที่ขึ้นต้นด้วย _ เป็นส่วนของชื่อตัวแปร → ได้ค่าว่าง
    const out = execFileSync(
      defaultShell(),
      ['-lc', `command printf '%s' "${marker}\${PATH}${marker}"`],
      { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }
    )
    const m = out.match(new RegExp(`${marker}(.*)${marker}`, 's'))
    const p = m?.[1]?.trim()
    if (p) cachedPath = p
  } catch {
    /* ดึงไม่ได้ (เช่น shell ล้ม/timeout) — ใช้ค่า fallback */
  }
  return cachedPath
}

/**
 * env สำหรับ pty — ใส่ PATH จริงจาก login shell + บังคับ locale เป็น UTF-8 ถ้ายังไม่ตั้ง
 * (แอปที่เปิดจาก Finder/dock มักไม่มี LANG ทำให้ ls แสดงชื่อไฟล์ไทยเป็น ?)
 */
export function buildEnv(): Record<string, string> {
  const env = { ...process.env } as Record<string, string>
  if (platform() !== 'win32') {
    const p = loginPath()
    if (p) env.PATH = p
    const hasUtf8 =
      /utf-?8/i.test(env.LC_ALL || '') ||
      /utf-?8/i.test(env.LC_CTYPE || '') ||
      /utf-?8/i.test(env.LANG || '')
    if (!hasUtf8) {
      // ตั้งแค่ LANG (ขับ LC_CTYPE ให้เอง) — เลี่ยง warning locale ที่ไม่มีบน Linux
      env.LANG = 'en_US.UTF-8'
    }
  }
  return env
}

export class PtySession implements TermSession {
  readonly kind = 'local' as const
  /** null จนกว่าจะรู้ขนาดจอจริง (ดู start) */
  private pty: IPty | null = null
  private pending = ''
  private disposed = false
  private startTimer: ReturnType<typeof setTimeout>
  private dataCbs: ((data: string) => void)[] = []
  private exitCbs: ((code: number | null) => void)[] = []

  constructor(
    readonly id: string,
    cols: number,
    rows: number,
    private readonly shellOverride?: string | null
  ) {
    // รอขนาดจอจริงจาก renderer (resize ครั้งแรก) ก่อนค่อยเปิด shell — ถ้าเปิดที่ 80 ช่องแล้วจอจริงแคบกว่า
    // zsh จะวาด prompt แรกเพี้ยน (prompt ซ้ำ เคอร์เซอร์อยู่ผิดบรรทัด) · ไม่มา resize สักที → เปิดด้วยค่าเดิม
    this.startTimer = setTimeout(() => this.start(cols, rows, shellOverride), 1000)
  }

  private start(cols: number, rows: number, shellOverride?: string | null): void {
    clearTimeout(this.startTimer)
    if (this.pty || this.disposed) return
    try {
      this.pty = ptySpawn(defaultShell(shellOverride), shellArgs(), {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: process.env.HOME || process.cwd(),
        env: buildEnv()
      })
    } catch (err) {
      this.dataCbs.forEach((cb) => cb(`${err instanceof Error ? err.message : String(err)}\r\n`))
      this.exitCbs.forEach((cb) => cb(1))
      return
    }
    this.pty.onData((d) => this.dataCbs.forEach((cb) => cb(d)))
    this.pty.onExit(({ exitCode }) => this.exitCbs.forEach((cb) => cb(exitCode)))
    if (this.pending) this.pty.write(this.pending)
    this.pending = ''
  }

  write(data: string): void {
    if (this.pty) this.pty.write(data)
    else this.pending += data
  }

  resize(cols: number, rows: number): void {
    if (!this.pty) return this.start(cols, rows, this.shellOverride)
    try {
      this.pty.resize(cols, rows)
    } catch {
      /* ignore resize on dead pty */
    }
  }

  onData(cb: (data: string) => void): void {
    this.dataCbs.push(cb)
  }

  onExit(cb: (code: number | null) => void): void {
    this.exitCbs.push(cb)
  }

  exec(command: string, signal?: AbortSignal): Promise<ExecResult> {
    if (signal) return this.execAbortable(command, signal)
    return new Promise((resolve) => {
      cpExec(
        command,
        { maxBuffer: 1024 * 1024 * 8, shell: defaultShell(), env: buildEnv() },
        (err, stdout, stderr) => {
          const output = (stdout || '') + (stderr || '')
          const exitCode = err && typeof (err as { code?: number }).code === 'number'
            ? (err as { code: number }).code
            : err
            ? 1
            : 0
          resolve({ output, exitCode })
        }
      )
    })
  }

  /** exec ที่กดหยุดได้ — ฆ่าทั้ง process group (ฆ่าแค่ shell ลูกอย่าง `tail -f` จะค้างอยู่เบื้องหลัง) */
  private execAbortable(command: string, signal: AbortSignal): Promise<ExecResult> {
    return new Promise((resolve) => {
      const group = platform() !== 'win32'
      const child = spawn(command, {
        shell: defaultShell(),
        env: buildEnv(),
        detached: group,
        stdio: ['ignore', 'pipe', 'pipe'] // ไม่มี stdin — โปรแกรมที่รอพิมพ์จะจบเอง ไม่ค้าง
      })
      let output = ''
      const add = (d: string): void => {
        if (output.length < 8 * 1024 * 1024) output += d
      }
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', add)
      child.stderr.on('data', add)
      const stop = (): void => {
        try {
          if (group && child.pid) process.kill(-child.pid, 'SIGTERM')
          else child.kill()
        } catch {
          /* จบไปแล้ว */
        }
        done(null)
      }
      const done = (code: number | null): void => {
        signal.removeEventListener('abort', stop)
        resolve({ output, exitCode: code })
      }
      child.on('error', (err) => {
        output += err.message
        done(1)
      })
      child.on('close', done)
      if (signal.aborted) stop()
      else signal.addEventListener('abort', stop, { once: true })
    })
  }

  async getCwd(): Promise<string | null> {
    if (!this.pty) return null
    const pid = this.pty.pid
    if (platform() === 'linux') return readlink(`/proc/${pid}/cwd`).catch(() => null)
    if (platform() !== 'darwin') return null
    // macOS ไม่มี /proc — ถาม lsof (บรรทัดที่ขึ้นต้นด้วย n = path)
    return new Promise((resolve) => {
      execFile('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { timeout: 3000 }, (err, out) => {
        if (err) return resolve(null)
        const line = out.split('\n').find((l) => l.startsWith('n/'))
        resolve(line ? line.slice(1) : null)
      })
    })
  }

  dispose(): void {
    this.disposed = true
    clearTimeout(this.startTimer)
    try {
      this.pty?.kill()
    } catch {
      /* already dead */
    }
  }
}
