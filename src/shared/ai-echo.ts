// แสดงคำสั่งที่ AI รันเบื้องหลังให้เห็นใน terminal โดยไม่ทำให้หน้าจอของผู้ใช้เพี้ยน
// (prompt ต้องกลับมาเหมือนเดิม · โปรแกรมเต็มจออย่าง vim/htop ต้องไม่ถูกเขียนทับ)

/** terminal อยู่ใน alternate screen ไหม (vim, htop, less ฯลฯ) — ดูจาก escape ล่าสุดที่เปิด/ปิด */
export function inAltScreen(scrollback: string): boolean {
  // eslint-disable-next-line no-control-regex
  const all = scrollback.match(/\x1b\[\?(?:1049|1047|47)[hl]/g)
  return !!all && all[all.length - 1].endsWith('h')
}

/**
 * บรรทัดที่เคอร์เซอร์อยู่ตอนนี้ (ปกติ = prompt + สิ่งที่พิมพ์ค้างไว้) แบบดิบพร้อมสี — เขียนซ้ำเพื่อคืน prompt ได้
 * null = มีการย้ายเคอร์เซอร์ข้ามบรรทัด/ยาวผิดปกติ เขียนซ้ำแล้วเสี่ยงเพี้ยน
 */
export function promptTail(scrollback: string): string | null {
  let tail = scrollback.slice(scrollback.lastIndexOf('\n') + 1)
  // zsh/bash วาด prompt ใหม่ทั้งบรรทัดหลังเปลี่ยนขนาดจอ (\r + ลบถึงท้าย) — ใช้เฉพาะครั้งล่าสุด
  // eslint-disable-next-line no-control-regex
  const redraw = [...tail.matchAll(/\r(?:\x1b\[[\d;]*m)*\x1b\[0?[JK]/g)].pop()
  if (redraw) tail = tail.slice(redraw.index + 1)
  if (tail.length > 4000) return null
  // eslint-disable-next-line no-control-regex
  if (/\x1b\[[\d;]*[ABEFHfST]|\x1b[78M]|\x1b\[[su]/.test(tail)) return null
  return tail
}

/** หัวบรรทัดของคำสั่ง AI — แทนที่บรรทัด prompt เดิม (จะพิมพ์คืนให้หลังรันจบ) */
export function echoCommand(command: string, tail: string | null): string {
  const start = tail === null ? '\r\n' : '\r\x1b[2K'
  return `${start}\x1b[36m✦ $ ${toCrlf(command)}\x1b[0m\r\n`
}

/** output + คืน prompt · typed = สิ่งที่ shell พิมพ์ออกมาระหว่างที่ AI รัน (เช่นผู้ใช้พิมพ์ต่อ) */
export function echoResult(output: string, tail: string | null, typed: string): string {
  let out = toCrlf(output)
  if (out && !out.endsWith('\n')) out += '\r\n'
  if (tail === null) return out
  // ผู้ใช้กด Enter/มี output ใหม่ระหว่างนั้น → shell พิมพ์ prompt ใหม่เองแล้ว
  if (typed.includes('\n')) return out
  return `${out}\x1b[0m${tail}${typed}`
}

function toCrlf(s: string): string {
  return s.replace(/\r?\n/g, '\r\n')
}
