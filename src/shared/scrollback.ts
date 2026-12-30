// เก็บ output ล่าสุดของแต่ละ session ไว้ใน main — ใช้เล่นซ้ำเมื่อ renderer ต่อกลับ
// (เช่นหลังกด refresh) จะได้ไม่เห็นจอเปล่า ๆ ทั้งที่ shell ยังทำงานอยู่

/** เก็บย้อนหลังกี่ตัวอักษรต่อ session */
export const SCROLLBACK_MAX = 256 * 1024

/**
 * ต่อ output ใหม่เข้าไป แล้วตัดของเก่าทิ้งถ้าเกินโควตา
 * ตัดที่ท้ายบรรทัดเสมอ — ถ้าตัดกลางบรรทัดอาจไปตัดกลาง escape sequence
 * ทำให้ตอนเล่นซ้ำมีอักขระขยะโผล่หรือสีเพี้ยนทั้งจอ
 */
export function appendScrollback(buf: string, chunk: string, max = SCROLLBACK_MAX): string {
  const next = buf + chunk
  if (next.length <= max) return next

  const cut = next.slice(next.length - max)
  const nl = cut.indexOf('\n')
  // ถ้าทั้งก้อนไม่มีขึ้นบรรทัดใหม่เลย (เช่น progress bar ยาว ๆ) ก็ตัดตรง ๆ
  return nl === -1 ? cut : cut.slice(nl + 1)
}

/**
 * ส่วนของ output สดที่ยังไม่ได้แสดง
 *
 * ตอนต่อกลับ buffer ที่เล่นซ้ำกับ output สดมาคนละช่อง IPC ลำดับสลับกันได้ — ก้อนที่อยู่ใน buffer แล้ว
 * อาจตามมาทีหลัง จึงเทียบด้วยตำแหน่งนับจากต้น session (end = ตำแหน่งท้ายก้อน) ไม่ใช่เทียบข้อความ
 */
export function unseenPart(data: string, end: number, shownUpTo: number): string {
  const fresh = end - shownUpTo
  if (fresh <= 0) return ''
  return fresh >= data.length ? data : data.slice(-fresh)
}
