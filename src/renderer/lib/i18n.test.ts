import { describe, it, expect } from 'vitest'
import { translate, translateReason } from './i18n'
import { DANGER_REASONS } from '@shared/dangerous-commands'

describe('translate', () => {
  it('ภาษาไทย → คืนข้อความเดิมเสมอ (UI ไทยไม่เปลี่ยน)', () => {
    expect(translate('บันทึก', 'th')).toBe('บันทึก')
    expect(translate('ข้อความที่ไม่มีในดิกชันนารี', 'th')).toBe('ข้อความที่ไม่มีในดิกชันนารี')
  })
  it('ภาษาอังกฤษ → แปลตามดิกชันนารี', () => {
    expect(translate('บันทึก', 'en')).toBe('Save')
    expect(translate('ยกเลิก', 'en')).toBe('Cancel')
    expect(translate('ดาวน์โหลด', 'en')).toBe('Download')
  })
  it('ไม่มีคำแปล → fallback เป็นไทย (ไม่โชว์ค่าว่าง)', () => {
    const s = 'ข้อความที่ยังไม่ได้แปล ๆๆ'
    expect(translate(s, 'en')).toBe(s)
  })
})

const THAI = /[\u0E00-\u0E7F]/

describe('translateReason', () => {
  it('เหตุผลของคำสั่งอันตรายมีคำแปลครบทุกข้อ', () => {
    for (const r of DANGER_REASONS) expect(translateReason(r, 'en')).not.toMatch(THAI)
  })

  it('เหตุผลที่มีค่าแทรก — คงค่าไว้', () => {
    expect(translateReason('เกินขีดจำกัด 25 คำสั่งต่อรอบ', 'en')).toBe('Over the limit of 25 commands per run')
    expect(translateReason('ตรงกับรูปแบบที่ห้ามไว้: drop\\s+table', 'en')).toBe('Matches a blocked pattern: drop\\s+table')
  })

  it('UI ไทย → ไม่แตะ', () => {
    expect(translateReason('fork bomb', 'th')).toBe('fork bomb')
    expect(translateReason('ปิด/รีบูตเครื่อง', 'th')).toBe('ปิด/รีบูตเครื่อง')
  })
})
