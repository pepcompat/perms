import { describe, it, expect } from 'vitest'
import { appendScrollback, unseenPart } from './scrollback'

describe('appendScrollback', () => {
  it('ยังไม่เต็มโควตา → ต่อท้ายเฉย ๆ', () => {
    expect(appendScrollback('abc', 'def', 100)).toBe('abcdef')
  })

  it('เกินโควตา → ตัดของเก่าทิ้ง เหลือไม่เกินที่กำหนด', () => {
    const out = appendScrollback('a\nb\nc\n', 'd\ne\n', 6)
    expect(out.length).toBeLessThanOrEqual(6)
    expect(out.endsWith('e\n')).toBe(true)
  })

  it('ตัดที่ท้ายบรรทัด ไม่ตัดกลางบรรทัด (กัน escape sequence ขาด)', () => {
    const buf = 'บรรทัดหนึ่ง\nบรรทัดสอง\nบรรทัดสาม\n'
    const out = appendScrollback(buf, '', 20)
    // ต้องไม่ขึ้นต้นด้วยเศษของบรรทัดที่ถูกตัด
    expect(out.startsWith('บรรทัด')).toBe(true)
  })

  it('ไม่มีขึ้นบรรทัดใหม่เลย (progress bar ยาว ๆ) → ตัดตรง ๆ ไม่ทิ้งทั้งหมด', () => {
    const out = appendScrollback('x'.repeat(50), 'y'.repeat(50), 10)
    expect(out).toBe('y'.repeat(10))
  })

  it('ข้อความว่าง ไม่พัง', () => {
    expect(appendScrollback('', '', 10)).toBe('')
  })
})

describe('unseenPart', () => {
  it('อยู่ใน buffer ที่เล่นซ้ำไปแล้วทั้งก้อน (มาช้ากว่า) → ไม่แสดงซ้ำ', () => {
    expect(unseenPart('banner', 6, 6)).toBe('')
    expect(unseenPart('banner', 6, 20)).toBe('')
  })

  it('คาบเกี่ยว → เหลือเฉพาะส่วนใหม่', () => {
    expect(unseenPart('abcdef', 10, 7)).toBe('def')
  })

  it('ใหม่ทั้งก้อน → ครบเหมือนเดิม แม้ข้อความจะเหมือนของเก่า', () => {
    expect(unseenPart('$ ', 12, 10)).toBe('$ ')
    expect(unseenPart('$ ', 2, 0)).toBe('$ ')
  })
})
