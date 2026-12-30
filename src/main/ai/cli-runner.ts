import { spawn } from 'child_process'
import { cliEnv, cliWorkDir, resolveBin } from './cli-status'
import { cliModels } from './cli-models'

// รัน CLI ของ subscription แบบ headless หนึ่งรอบ — CLI ทำ agent loop เอง
// เครื่องมือในตัวของ CLI ถูกปิด เหลือแค่เครื่องมือของ Perms ผ่าน MCP (mcpUrl)

/** ชื่อ env ที่ CLI ใช้อ่าน token ของ MCP */
const TOKEN_ENV = 'PERMS_MCP_TOKEN'

export interface CliRunParams {
  bin: 'codex' | 'claude'
  /** 'default' = ใช้โมเดลตามที่ตั้งไว้ใน CLI */
  model: string
  /** system prompt (claude: --system-prompt · codex: developer_instructions) */
  system: string
  prompt: string
  mcpUrl: string
  /** token ของ mcpUrl — ส่งผ่าน env เท่านั้น ห้ามใส่ใน argv */
  mcpToken: string
  /** session ของ CLI ที่จะทำต่อ (ความจำของบทสนทนา) */
  resumeId: string | null
  webSearch: boolean
  signal: AbortSignal
  onText: (text: string) => void
}

export interface CliRunResult {
  text: string
  /** session id ของ CLI สำหรับรอบถัดไป */
  sessionId: string | null
}

function claudeArgs(p: CliRunParams): string[] {
  const args = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages', // ข้อความไหลทีละนิด ไม่ใช่โผล่ทีเดียวทั้งก้อน
    // ปิดเครื่องมือในตัว (Bash/Read/Edit/…) — ใช้ได้เฉพาะเครื่องมือของ Perms + ค้นเว็บเมื่อผู้ใช้เปิด
    '--tools',
    p.webSearch ? 'WebSearch' : '',
    // ไม่โหลด hooks/plugins/CLAUDE.md ส่วนตัวของผู้ใช้ — เป็นของงานเขียนโค้ด ไม่เกี่ยวกับแชทนี้
    '--setting-sources',
    '',
    '--disable-slash-commands',
    '--strict-mcp-config',
    '--mcp-config',
    JSON.stringify({
      mcpServers: {
        perms: { type: 'http', url: p.mcpUrl, headers: { Authorization: `Bearer \${${TOKEN_ENV}}` } }
      }
    }),
    '--allowedTools',
    p.webSearch ? 'mcp__perms,WebSearch' : 'mcp__perms',
    '--system-prompt',
    p.system
  ]
  if (p.model && p.model !== 'default') args.push('--model', p.model)
  if (p.resumeId) args.push('--resume', p.resumeId)
  return args
}

const CODEX_DISABLED = [
  'shell_tool',
  'unified_exec',
  'apps',
  'browser_use',
  'computer_use',
  'in_app_browser',
  'image_generation',
  'plugins',
  'hooks',
  'multi_agent',
  'goals',
  'skill_search'
]

const CODEX_NOTE = `The Perms tools have the user's full read/write access in that terminal session. The local read-only
sandbox only applies to built-in tools such as apply_patch — never use those; do everything, including
creating and editing files, through the Perms tools.`

function codexArgs(p: CliRunParams): string[] {
  const args = [
    'exec',
    '--json',
    '--skip-git-repo-check',
    // ไม่โหลด config/กฎส่วนตัวของผู้ใช้: MCP server อื่นจะปนเข้ามา และโมเดลที่ตั้งไว้อาจใช้กับแพ็กไม่ได้
    // (login ยังใช้ของเดิมตามปกติ)
    '--ignore-user-config',
    '--ignore-rules',
    // shell ของ codex รันบนเครื่องนี้ ไม่ใช่ session ที่ผู้ใช้เปิด — ปิดทิ้ง + sandbox อ่านอย่างเดียวกันพลาด
    '--sandbox',
    'read-only',
    ...CODEX_DISABLED.flatMap((f) => ['--disable', f]),
    '-c',
    `developer_instructions=${JSON.stringify(`${p.system}\n\n${CODEX_NOTE}`)}`,
    // ข้อความ "sandbox อ่านอย่างเดียว" ของ codex ทำให้บางโมเดลเชื่อว่าแก้อะไรไม่ได้ แล้วไม่เรียกเครื่องมือของ Perms
    '-c',
    'include_permissions_instructions=false',
    // skills ในเครื่องผู้ใช้อ้างไฟล์ local — ใช้กับ server ปลายทางไม่ได้
    '-c',
    'skills.include_instructions=false',
    '-c',
    'approval_policy="never"',
    '-c',
    `web_search="${p.webSearch ? 'live' : 'disabled'}"`,
    '-c',
    `mcp_servers.perms.url="${p.mcpUrl}"`,
    '-c',
    `mcp_servers.perms.bearer_token_env_var="${TOKEN_ENV}"`,
    '-c',
    // รออนุมัติ/คำสั่งยาว ๆ ได้ (ค่าเริ่มต้น 60 วิ สั้นเกิน)
    'mcp_servers.perms.tool_timeout_sec=1800',
    '-c',
    'mcp_servers.perms.startup_timeout_sec=30',
    '-c',
    // ไม่ให้ codex ถามอนุมัติเครื่องมือของ Perms เอง — Perms มี guard/ปุ่มอนุมัติของตัวเองอยู่แล้ว
    'mcp_servers.perms.default_tools_approval_mode="approve"',
    '-C',
    cliWorkDir()
  ]
  if (p.model && p.model !== 'default') args.push('-m', p.model)
  if (p.resumeId) args.push('resume', p.resumeId)
  args.push('-') // prompt จาก stdin
  return args
}

/** codex บางทีส่ง error ของ API มาเป็น JSON ทั้งก้อน — แกะเอาแต่ข้อความ + บอกทางแก้ที่พบบ่อย */
function readableError(raw: string, bin: 'codex' | 'claude'): string {
  let msg = raw
  try {
    const j = JSON.parse(raw) as { error?: { message?: string }; message?: string }
    msg = j.error?.message ?? j.message ?? raw
  } catch {
    /* ไม่ใช่ JSON */
  }
  if (/not logged in|please run \/login|invalid authentication|oauth token|\b401\b/i.test(msg)) {
    return `ยังไม่ได้ login ${bin === 'claude' ? 'Claude' : 'ChatGPT'} หรือ login หมดอายุ — ไปที่ Settings → AI แล้วกด Login (${msg.slice(0, 200)})`
  }
  if (/model is not supported|model.*not (?:found|available)/i.test(msg)) {
    msg += ' — เลือกโมเดลอื่นจากเมนูโมเดลของแชท'
  }
  return msg
}

/** ดึงข้อความ error ที่อ่านรู้เรื่องจาก stderr (ตัด log ยาว ๆ) */
function tailOf(s: string): string {
  return s.trim().split('\n').slice(-6).join('\n').slice(-800)
}

/** โมเดลที่ใช้แทน 'default' ของ codex เมื่อค่าใน config.toml ใช้กับแพ็ก ChatGPT ไม่ได้ (จำไว้ ไม่ต้องลองพลาดซ้ำ) */
let codexDefault: string | null = null

export async function runCli(p: CliRunParams): Promise<CliRunResult> {
  const isDefault = p.bin === 'codex' && (!p.model || p.model === 'default')
  if (!isDefault) return runOnce(p)
  if (codexDefault) return runOnce({ ...p, model: codexDefault })
  try {
    return await runOnce(p)
  } catch (err) {
    if (!/model is not supported/i.test(String(err))) throw err
    const usable = (await cliModels('codex-cli')).find((m) => m.id !== 'default')
    if (!usable) throw err
    codexDefault = usable.id
    return runOnce({ ...p, model: usable.id })
  }
}

async function runOnce(p: CliRunParams): Promise<CliRunResult> {
  const bin = await resolveBin(p.bin)
  if (!bin) {
    throw new Error(
      p.bin === 'codex'
        ? 'ไม่พบ Codex CLI ในเครื่อง — ติดตั้ง (npm i -g @openai/codex) แล้ว login ด้วย "codex login" หรือใช้ API key แทน'
        : 'ไม่พบ Claude Code CLI ในเครื่อง — ติดตั้งแล้ว login ด้วย "claude auth login" หรือใช้ API key แทน'
    )
  }
  // กดหยุดระหว่างเตรียมตัว (หา CLI / โหลดรายชื่อโมเดล) → ไม่ต้องเปิด CLI เลย
  if (p.signal.aborted) throw new Error('Request was aborted.')
  const args = p.bin === 'claude' ? claudeArgs(p) : codexArgs(p)

  return new Promise<CliRunResult>((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: cliWorkDir(),
      env: { ...cliEnv(p.bin), [TOKEN_ENV]: p.mcpToken },
      stdio: ['pipe', 'pipe', 'pipe']
    })
    let stdoutBuf = ''
    let stderr = ''
    let text = ''
    let sessionId: string | null = p.resumeId
    let failure: string | null = null
    let finalText: string | null = null
    let lastError: string | null = null // codex: error ชั่วคราว (เช่นกำลังต่อใหม่) — นับเมื่อจบไม่สำเร็จเท่านั้น
    let sawStream = false // claude: CLI ส่ง stream_event มา → ไม่ต้องอ่านข้อความซ้ำจาก event 'assistant'
    let streamed = false // claude: อยู่กลาง text block เดิม (ไม่ต้องขึ้นย่อหน้าใหม่)

    const addText = (t: string): void => {
      if (!t) return
      const piece = text ? `\n\n${t}` : t
      text += piece
      p.onText(piece)
    }

    const onLine = (line: string): void => {
      if (!line.trim()) return
      let ev: Record<string, unknown>
      try {
        ev = JSON.parse(line)
      } catch {
        return // บรรทัดที่ไม่ใช่ JSON (log) — ข้าม
      }
      if (p.bin === 'claude') {
        if (typeof ev.session_id === 'string') sessionId = ev.session_id
        if (ev.type === 'system' && ev.subtype === 'init') {
          const servers = (ev.mcp_servers as { name: string; status: string }[] | undefined) ?? []
          const perms = servers.find((s) => s.name === 'perms')
          // http MCP อาจยัง 'pending' ตอน init (กำลังต่อ) — ถือว่าพังเฉพาะ failed/needs-auth
          if (perms && /fail|auth/i.test(perms.status)) {
            failure = `Claude CLI ต่อเครื่องมือของ Perms ไม่ได้ (MCP: ${perms.status})`
          }
        } else if (ev.type === 'stream_event') {
          const e = ev.event as { type?: string; delta?: { type?: string; text?: string } } | undefined
          if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) {
            if (streamed) {
              text += e.delta.text
              p.onText(e.delta.text)
            } else {
              streamed = true
              addText(e.delta.text)
            }
          } else if (e?.type === 'content_block_start') streamed = false
          else if (e?.type === 'message_start') sawStream = true
        } else if (ev.type === 'assistant') {
          const msg = ev.message as { model?: string; content?: { type: string; text?: string }[] } | undefined
          // '<synthetic>' = ข้อความ error ที่ CLI แต่งเอง — จะมาอีกทีใน result อยู่แล้ว
          if (!sawStream && msg?.model !== '<synthetic>') {
            for (const b of msg?.content ?? []) if (b.type === 'text') addText(b.text ?? '')
          }
        } else if (ev.type === 'result') {
          if (ev.is_error) failure = String(ev.result ?? ev.subtype ?? 'Claude CLI error')
          else finalText = typeof ev.result === 'string' ? ev.result : null
        }
      } else {
        if (ev.type === 'thread.started' && typeof ev.thread_id === 'string') sessionId = ev.thread_id
        else if (ev.type === 'item.completed') {
          const item = ev.item as { type?: string; text?: string } | undefined
          if (item?.type === 'agent_message') addText(item.text ?? '')
        } else if (ev.type === 'turn.failed') {
          failure = String((ev.error as { message?: string })?.message ?? 'Codex turn failed')
        } else if (ev.type === 'error') {
          lastError = String(ev.message ?? 'Codex error')
        }
      }
    }

    // setEncoding: ตัวอักษรไทย (3 ไบต์) ที่ถูกตัดคาบเกี่ยว chunk ต้องไม่กลายเป็น �
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (d: string) => {
      stdoutBuf += d
      let nl: number
      while ((nl = stdoutBuf.indexOf('\n')) !== -1) {
        onLine(stdoutBuf.slice(0, nl))
        stdoutBuf = stdoutBuf.slice(nl + 1)
      }
    })
    child.stderr.on('data', (d: string) => {
      stderr = (stderr + d).slice(-20_000)
    })

    let killTimer: ReturnType<typeof setTimeout> | undefined
    const onAbort = (): void => {
      child.kill('SIGTERM')
      killTimer = setTimeout(() => child.kill('SIGKILL'), 4000) // ไม่ยอมจบเอง
    }
    p.signal.addEventListener('abort', onAbort, { once: true })

    child.on('error', (err) => {
      p.signal.removeEventListener('abort', onAbort)
      reject(err)
    })
    child.on('close', (code) => {
      clearTimeout(killTimer)
      p.signal.removeEventListener('abort', onAbort)
      onLine(stdoutBuf)
      if (p.signal.aborted) return reject(new Error('Request was aborted.'))
      if (failure) return reject(new Error(readableError(failure, p.bin)))
      if (code !== 0) {
        if (lastError) return reject(new Error(readableError(lastError, p.bin)))
        return reject(new Error(`${p.bin} ออกด้วย exit code ${code}${stderr ? `\n${tailOf(stderr)}` : ''}`))
      }
      // claude: ถ้าไม่ได้ข้อความระหว่างทาง ใช้ผลสรุปท้ายสุด
      if (!text && finalText) addText(finalText)
      resolve({ text, sessionId })
    })

    child.stdin.on('error', () => {}) // CLI ตายก่อนอ่าน prompt จบ — สาเหตุจริงรายงานตอน close
    child.stdin.end(p.prompt)
  })
}
