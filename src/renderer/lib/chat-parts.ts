import type { AiMessageRecord, AiStreamEvent } from '@shared/types'

// โครงของแชทบนจอ: แต่ละข้อความเป็นลำดับของ "ชิ้น" (ข้อความ / เครื่องมือ / แจ้งเตือน) ตามเวลาที่เกิดจริง
// (เดิมเก็บข้อความก้อนเดียวกับ tools แยก → ข้อความทุกขั้นกองรวมกันข้างบน คำสั่งไปกองข้างล่าง อ่านไม่รู้เรื่อง)

export type ToolStatus = 'running' | 'ok' | 'failed' | 'suggested' | 'blocked' | 'rejected' | 'cancelled'

export interface ToolPart {
  type: 'tool'
  id: string
  name: string
  args: Record<string, unknown>
  status: ToolStatus
  output?: string
  exitCode?: number | null
  cwd?: string
  /** เหตุผลที่ guard บล็อค / คำเตือนของคำสั่งที่แนะนำ */
  reasons?: string[]
  startedAt?: number
  ms?: number
}

export type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'notice'; tone: 'error' | 'info'; text: string }
  | ToolPart

export interface ChatItem {
  role: 'user' | 'assistant'
  parts: ChatPart[]
}

const OUTPUT_MAX = 20_000

/** แกะผลดิบที่ส่งให้โมเดล (exit_code=…/cwd=…/[rejected …]) เป็นสถานะที่โชว์คนได้ */
export function parseToolResult(
  raw: string
): Pick<ToolPart, 'status' | 'output' | 'exitCode' | 'cwd' | 'reasons'> {
  if (raw.startsWith('[suggest mode]')) {
    const danger = /^\[suggest mode\] \[danger: (.+?)\] Command/.exec(raw)?.[1]
    return { status: 'suggested', reasons: danger ? [danger] : undefined }
  }
  if (raw.startsWith('[blocked by guard]')) return { status: 'blocked' }
  if (raw.startsWith('[rejected by user]')) return { status: 'rejected' }
  if (raw.startsWith('[cancelled by user]')) {
    return { status: 'cancelled', output: raw.split('Partial output:\n')[1]?.trim() || undefined }
  }
  const m = /^exit_code=(-?\d+|null)\n(?:cwd=(.*)\n)?/.exec(raw)
  if (m) {
    const exitCode = m[1] === 'null' ? null : Number(m[1])
    return {
      status: exitCode === 0 ? 'ok' : 'failed',
      exitCode,
      cwd: m[2] || undefined,
      output: clip(raw.slice(m[0].length))
    }
  }
  const t = raw.indexOf('\nTerminal output:\n')
  if (raw.startsWith('Command sent to the interactive terminal') && t !== -1) {
    return { status: 'ok', output: clip(raw.slice(t + '\nTerminal output:\n'.length)) }
  }
  return { status: raw.startsWith('Error:') ? 'failed' : 'ok', output: clip(raw) }
}

function clip(s: string): string {
  const t = s.replace(/\s+$/, '')
  return t.length > OUTPUT_MAX ? `…\n${t.slice(-OUTPUT_MAX)}` : t
}

/** ใส่ event หนึ่งตัวลงในข้อความ assistant ที่กำลังทำอยู่ */
export function applyEvent(parts: ChatPart[], ev: AiStreamEvent, now = Date.now()): ChatPart[] {
  switch (ev.type) {
    case 'text': {
      const last = parts[parts.length - 1]
      if (last?.type === 'text') return [...parts.slice(0, -1), { type: 'text', text: last.text + ev.delta }]
      const text = ev.delta.replace(/^\s+/, '') // บรรทัดว่างคั่นขั้น — ไม่จำเป็นแล้วเมื่อขึ้นชิ้นใหม่
      return text ? [...parts, { type: 'text', text }] : parts
    }
    case 'tool_call':
      return [
        ...parts,
        {
          type: 'tool',
          id: ev.call.id,
          name: ev.call.name,
          args: ev.call.arguments,
          status: 'running',
          startedAt: now
        }
      ]
    case 'guard_blocked':
      return patchTool(parts, ev.callId, (t) => ({ ...t, status: 'blocked', reasons: ev.reasons }))
    case 'tool_result':
      return patchTool(parts, ev.callId, (t) => ({
        ...t,
        ...parseToolResult(ev.result),
        ms: t.startedAt ? now - t.startedAt : undefined
      }))
    case 'error':
      return [...parts, { type: 'notice', tone: 'error', text: ev.message }]
    default:
      return parts
  }
}

/** จับคู่ด้วย id เสมอ — หลายเครื่องมือทำงานซ้อนกันได้ ผลต้องไม่ไปโผล่ผิดกล่อง */
function patchTool(parts: ChatPart[], id: string, fn: (t: ToolPart) => ToolPart): ChatPart[] {
  return parts.map((p) => (p.type === 'tool' && p.id === id ? fn(p) : p))
}

/** จบรอบแล้ว (หยุด/พัง) แต่ยังมีเครื่องมือหมุนค้าง → ปิดให้เรียบร้อย */
export function settle(parts: ChatPart[]): ChatPart[] {
  return parts.map((p) => (p.type === 'tool' && p.status === 'running' ? { ...p, status: 'cancelled' } : p))
}

/** ประวัติจาก DB → รายการบนจอ · assistant หลายขั้นติดกันรวมเป็นข้อความเดียวโดยคงลำดับ */
export function itemsFromHistory(records: AiMessageRecord[]): ChatItem[] {
  const items: ChatItem[] = []
  for (const r of records) {
    if (r.role === 'user') {
      items.push({ role: 'user', parts: [{ type: 'text', text: r.content }] })
      continue
    }
    if (r.role !== 'assistant') continue
    let last = items[items.length - 1]
    if (!last || last.role !== 'assistant') {
      last = { role: 'assistant', parts: [] }
      items.push(last)
    }
    if (r.content.trim()) last.parts.push({ type: 'text', text: r.content })
    for (const t of r.toolCalls ?? []) {
      last.parts.push({
        type: 'tool',
        id: t.id,
        name: t.name,
        args: t.arguments,
        ...(t.result === undefined ? { status: 'cancelled' as const } : parseToolResult(t.result))
      })
    }
  }
  return items
}

/** คำสั่ง shell ของเครื่องมือนี้ (null = ไม่ใช่เครื่องมือรันคำสั่ง) */
export function commandOf(p: ToolPart): string | null {
  return p.name === 'run_command' || p.name === 'run_in_terminal' ? String(p.args.command ?? '') : null
}
