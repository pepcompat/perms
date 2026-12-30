import { describe, it, expect } from 'vitest'
import type { AiMessageRecord, AiStreamEvent } from '../../shared/types'
import { applyEvent, itemsFromHistory, parseToolResult, settle, type ChatPart } from './chat-parts'

const call = (id: string, command: string): AiStreamEvent => ({
  type: 'tool_call',
  call: { id, name: 'run_command', arguments: { command } }
})
const play = (evs: AiStreamEvent[]): ChatPart[] => evs.reduce<ChatPart[]>((p, e) => applyEvent(p, e, 1000), [])

describe('chat-parts', () => {
  it('ข้อความกับคำสั่งเรียงตามลำดับที่เกิดจริง', () => {
    const parts = play([
      { type: 'text', delta: 'จะสร้าง' },
      { type: 'text', delta: 'โฟลเดอร์' },
      call('a', 'mkdir x'),
      { type: 'tool_result', callId: 'a', result: 'exit_code=0\ncwd=/tmp\n' },
      { type: 'text', delta: '\n\nเสร็จแล้ว' }
    ])
    expect(parts.map((p) => (p.type === 'text' ? p.text : p.type))).toEqual(['จะสร้างโฟลเดอร์', 'tool', 'เสร็จแล้ว'])
  })

  it('เครื่องมือซ้อนกัน → ผลเข้ากล่องของตัวเอง', () => {
    const parts = play([
      call('a', 'one'),
      call('b', 'two'),
      { type: 'tool_result', callId: 'a', result: 'exit_code=0\nA' },
      { type: 'tool_result', callId: 'b', result: 'exit_code=2\nB' }
    ])
    expect(parts).toMatchObject([
      { status: 'ok', output: 'A' },
      { status: 'failed', exitCode: 2, output: 'B' }
    ])
  })

  it('โหมดแนะนำ → เป็น "คำสั่งที่แนะนำ" ไม่ใช่ถูกบล็อค', () => {
    const parts = play([
      call('a', 'ls'),
      { type: 'guard_blocked', callId: 'a', command: 'ls', reasons: ['suggest'] },
      { type: 'tool_result', callId: 'a', result: '[suggest mode] Command not executed. Proposed command: ls' }
    ])
    expect(parts[0]).toMatchObject({ status: 'suggested' })
  })

  it('หยุดกลางทาง → ไม่มีเครื่องมือหมุนค้าง', () => {
    expect(settle(play([call('a', 'sleep 99')]))[0]).toMatchObject({ status: 'cancelled' })
  })

  it('แกะผลของ run_in_terminal และ output หลายบรรทัด', () => {
    expect(
      parseToolResult('Command sent to the interactive terminal; output went quiet.\nTerminal output:\nhi\nyo\n').output
    ).toBe('hi\nyo')
  })

  it('โหลดจาก DB แล้วลำดับเหมือนตอนสด', () => {
    const rec = (r: Partial<AiMessageRecord>): AiMessageRecord => ({
      id: '', sessionId: 's', provider: 'openai', model: 'm', role: 'assistant', content: '', toolCalls: null, createdAt: 0, ...r
    })
    const items = itemsFromHistory([
      rec({ role: 'user', content: 'ทำ' }),
      rec({ content: 'ก่อน', toolCalls: [{ id: 'a', name: 'run_command', arguments: { command: 'ls' }, result: 'exit_code=0\nx' }] }),
      rec({ content: 'หลัง' })
    ])
    expect(items).toHaveLength(2)
    expect(items[1].parts.map((p) => p.type)).toEqual(['text', 'tool', 'text'])
  })

  it('คำสั่งที่แนะนำ: มีคำเตือนเมื่ออันตราย', () => {
    expect(parseToolResult('[suggest mode] Command not executed. Proposed command: ls').reasons).toBeUndefined()
    expect(
      parseToolResult('[suggest mode] [danger: ลบแบบ recursive + force (rm -rf)] Command not executed. Proposed command: rm -rf x')
    ).toEqual({ status: 'suggested', reasons: ['ลบแบบ recursive + force (rm -rf)'] })
  })
})
