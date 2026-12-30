// ให้ AI ใช้ cd ข้ามหลายคำสั่งได้ — exec แต่ละครั้งเป็น shell ใหม่ ปกติสถานะ cd จะหาย
// วิธี: ห่อคำสั่งให้เริ่มที่ cwd ที่จำไว้ แล้วพิมพ์ cwd สุดท้ายต่อท้าย output (marker) ให้แกะกลับมา
import { shQuote } from './shell-quote'

const CWD_MARK = '__PERMS_CWD__'
const NO_CWD_MARK = '__PERMS_NO_CWD__'

/** ห่อคำสั่ง (POSIX shell) — cwd null = home · exit code เดิมของคำสั่งยังอยู่ */
export function wrapWithCwd(command: string, cwd: string | null): string {
  // '~/x' (อ่านจาก prompt ของ SSH) ต้องให้ shell ปลายทางแปลง ~ เอง — ใส่ใน quote แล้วจะหาไม่เจอ
  const target = !cwd || cwd === '~' ? null : cwd.startsWith('~/') ? `"$HOME"/${shQuote(cwd.slice(2))}` : shQuote(cwd)
  // เข้าโฟลเดอร์ที่ควรอยู่ไม่ได้ → ห้ามรัน (ถอยไป home แล้วรันต่อ = `rm *.log` ไปลบผิดที่)
  const enter = target ? `cd -- ${target} 2>/dev/null || { echo '${NO_CWD_MARK}'; exit 126; }` : 'cd'
  return `${enter}\n${command}\n__perms_rc=$?\nprintf '\\n%s%s\\n' '${CWD_MARK}' "$(pwd)"\nexit $__perms_rc`
}

/**
 * แกะ marker ออกจาก output → { output เดิม, cwd หลังรัน (null = ไม่เจอ marker เช่นคำสั่ง exit เอง) }
 * missing = เข้าโฟลเดอร์เริ่มต้นไม่ได้ คำสั่งจึงไม่ได้รันเลย
 */
export function splitCwdMarker(output: string): { output: string; cwd: string | null; missing?: boolean } {
  if (output.trimEnd().endsWith(NO_CWD_MARK)) return { output: '', cwd: null, missing: true }
  const at = output.lastIndexOf(CWD_MARK)
  if (at === -1) return { output, cwd: null }
  // path อยู่แค่บรรทัดเดียว — หลังจากนั้นคือ output ที่มาช้า (งานเบื้องหลัง / stderr คนละ stream)
  const [cwd, ...late] = output.slice(at + CWD_MARK.length).split('\n')
  const rest = late.join('\n').trimEnd()
  return {
    output: output.slice(0, at).replace(/\n$/, '') + (rest ? `\n${rest}` : ''),
    cwd: cwd.trim() || null
  }
}
