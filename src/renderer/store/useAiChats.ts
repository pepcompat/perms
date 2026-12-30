import { create } from 'zustand'
import type { AiMode, AiProvider, AiStreamEvent } from '@shared/types'
import type { PayloadPreview } from '@shared/ai-guard'
import { applyEvent, itemsFromHistory, settle, type ChatItem } from '../lib/chat-parts'

export interface ChatThread {
  items: ChatItem[]
  input: string
  running: boolean
  requestId: string | null
  approval: {
    callId: string
    command: string
    danger?: string | null
    preview?: PayloadPreview
  } | null
  // ค่าตั้งต่อ session (undefined = ใช้ค่า default จาก settings)
  provider?: AiProvider
  mode?: AiMode
  model?: string
  webSearch?: boolean
  /** โหลดประวัติจาก DB แล้ว (กันโหลดซ้ำ) */
  hydrated?: boolean
}

export type ChatConfig = Pick<ChatThread, 'provider' | 'mode' | 'model' | 'webSearch'>

/** thread ว่างแบบ stable reference — ใช้เป็น default ตอนยังไม่มี thread (กัน re-render loop) */
export const EMPTY_THREAD: ChatThread = {
  items: [],
  input: '',
  running: false,
  requestId: null,
  approval: null
}

interface SendOpts {
  provider: AiProvider
  model?: string
  mode: AiMode
  webSearch?: boolean
}

interface State {
  threads: Record<string, ChatThread>
  setInput: (key: string, input: string) => void
  appendInput: (key: string, text: string) => void
  setConfig: (key: string, patch: ChatConfig) => void
  clear: (key: string, sessionId: string | null) => void
  hydrate: (key: string, sessionId: string | null) => Promise<void>
  send: (key: string, sessionId: string | null, opts: SendOpts) => Promise<void>
  approve: (key: string, approved: boolean) => void
  cancel: (key: string) => void
}

// unsubscribe ของแต่ละ thread (เก็บนอก state เพราะไม่ใช่ค่าที่ต้อง render)
const offs = new Map<string, () => void>()

function updateLast(items: ChatItem[], fn: (a: ChatItem) => ChatItem): ChatItem[] {
  if (!items.length) return items
  const next = [...items]
  const last = next[next.length - 1]
  if (last.role === 'assistant') next[next.length - 1] = fn(last)
  return next
}

export const useAiChats = create<State>((set, get) => {
  const patch = (key: string, fn: (t: ChatThread) => ChatThread): void =>
    set((s) => ({ threads: { ...s.threads, [key]: fn(s.threads[key] ?? EMPTY_THREAD) } }))

  const finish = (key: string): void => {
    offs.get(key)?.()
    offs.delete(key)
    patch(key, (t) => ({
      ...t,
      running: false,
      approval: null,
      items: updateLast(t.items, (a) => ({ ...a, parts: settle(a.parts) }))
    }))
  }

  const handleEvent = (key: string, ev: AiStreamEvent): void => {
    if (ev.type === 'approval_request') {
      patch(key, (t) => ({
        ...t,
        approval: { callId: ev.callId, command: ev.command, danger: ev.danger, preview: ev.preview }
      }))
      return
    }
    if (ev.type !== 'done') {
      patch(key, (t) => ({
        ...t,
        // call นี้จบไปแล้ว (เช่น CLI เลิกรอ) → การ์ดอนุมัติของมันใช้ไม่ได้อีก
        approval: ev.type === 'tool_result' && t.approval?.callId === ev.callId ? null : t.approval,
        items: updateLast(t.items, (a) => ({ ...a, parts: applyEvent(a.parts, ev) }))
      }))
    }
    if (ev.type === 'done' || ev.type === 'error') finish(key)
  }

  return {
    threads: {},
    setInput: (key, input) => patch(key, (t) => ({ ...t, input })),
    appendInput: (key, text) =>
      patch(key, (t) => ({ ...t, input: t.input ? t.input + '\n' + text : text })),
    setConfig: (key, cfg) => patch(key, (t) => ({ ...t, ...cfg })),
    clear: (key, sessionId) => {
      const rid = get().threads[key]?.requestId
      if (get().threads[key]?.running && rid) window.api.ai.cancel(rid)
      offs.get(key)?.()
      offs.delete(key)
      // ล้างความจำฝั่ง main ด้วย — ไม่งั้นจอว่างแต่ AI ยังจำของเก่าอยู่
      void window.api.ai.clear(sessionId)
      // เก็บค่าตั้ง (provider/mode/model/webSearch) ไว้ ล้างแค่บทสนทนา
      patch(key, (t) => ({
        ...EMPTY_THREAD,
        provider: t.provider,
        mode: t.mode,
        model: t.model,
        webSearch: t.webSearch,
        hydrated: true
      }))
    },
    hydrate: async (key, sessionId) => {
      if (get().threads[key]?.hydrated) return
      patch(key, (t) => ({ ...t, hydrated: true }))
      try {
        const records = await window.api.ai.history(sessionId)
        if (!records.length) return
        // ระหว่างรอ ผู้ใช้อาจเริ่มพิมพ์ส่งไปแล้ว — เติมเฉพาะตอนจอยังว่าง
        patch(key, (t) => (t.items.length ? t : { ...t, items: itemsFromHistory(records) }))
      } catch {
        /* โหลดไม่ได้ก็เริ่มแชทว่างได้ */
      }
    },
    approve: (key, approved) => {
      const a = get().threads[key]?.approval
      if (a) {
        window.api.ai.approve(a.callId, approved)
        patch(key, (t) => ({ ...t, approval: null }))
      }
    },
    cancel: (key) => {
      const rid = get().threads[key]?.requestId
      if (rid) window.api.ai.cancel(rid)
      finish(key) // รวมถึงปิดการ์ดอนุมัติที่ค้างอยู่
    },
    send: async (key, sessionId, opts) => {
      const cur = get().threads[key] ?? EMPTY_THREAD
      const message = cur.input.trim()
      if (!message || cur.running) return
      const requestId = crypto.randomUUID()
      patch(key, (t) => ({
        ...t,
        input: '',
        running: true,
        requestId,
        approval: null,
        items: [...t.items, { role: 'user', parts: [{ type: 'text', text: message }] }, { role: 'assistant', parts: [] }]
      }))
      const off = window.api.ai.onStream(requestId, (ev) => handleEvent(key, ev))
      offs.set(key, off)
      try {
        await window.api.ai.chat({
        requestId,
        sessionId,
        provider: opts.provider,
        model: opts.model,
        mode: opts.mode,
        webSearch: opts.webSearch,
          message
        })
      } catch (e) {
        // ส่งไม่ถึง main เลย → อย่าปล่อยให้หมุนค้าง
        handleEvent(key, { type: 'error', message: e instanceof Error ? e.message : String(e) })
      }
    }
  }
})
