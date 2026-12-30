import { describe, it, expect } from 'vitest'
import { inAltScreen, promptTail, echoCommand, echoResult } from './ai-echo'

describe('ai-echo', () => {
  it('รู้ว่าอยู่ในโปรแกรมเต็มจอหรือออกมาแล้ว', () => {
    expect(inAltScreen('$ vim\r\n\x1b[?1049h~')).toBe(true)
    expect(inAltScreen('\x1b[?1049h~\x1b[?1049l$ ')).toBe(false)
    expect(inAltScreen('$ ')).toBe(false)
  })

  it('prompt เดิม (พร้อมสีและที่พิมพ์ค้าง) กลับมาหลัง output', () => {
    const tail = promptTail('old\r\n\x1b[32muser\x1b[0m % git st')
    expect(tail).toBe('\x1b[32muser\x1b[0m % git st')
    expect(echoResult('a\nb', tail, '')).toBe(`a\r\nb\r\n\x1b[0m${tail}`)
    expect(echoResult('', tail, 'atus')).toBe(`\x1b[0m${tail}atus`)
  })

  it('shell พิมพ์ prompt ใหม่เองระหว่างนั้น → ไม่พิมพ์ซ้ำ', () => {
    expect(echoResult('a\n', '% ', '\r\nfoo\r\n% ')).toBe('a\r\n')
  })

  it('zsh วาด prompt ใหม่หลังเปลี่ยนขนาดจอ → คืนเฉพาะ prompt ล่าสุด', () => {
    const redraw = '\x1b[0m\x1b[27m\x1b[24m\x1b[Ju@mac:~$ '
    expect(promptTail(`x\r\n%   \r \r\r${redraw}\x1b[K\r\r\x1b[A${redraw}\r\r${redraw}`)).toBe(redraw)
  })

  it('prompt ที่ย้ายเคอร์เซอร์ข้ามบรรทัด → ไม่เขียนซ้ำ', () => {
    expect(promptTail('x\n\x1b[1A% ')).toBeNull()
    expect(echoCommand('ls', null).startsWith('\r\n')).toBe(true)
  })

  it('คำสั่งหลายบรรทัดไม่เยื้องเป็นขั้นบันได', () => {
    expect(echoCommand('a\nb', '% ')).toContain('a\r\nb')
  })
})
