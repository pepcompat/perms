import { KILL_LINE } from '@shared/line-edit'

// สะพานจากแผง AI ไป terminal ของ tab ที่เปิดอยู่

let size = { cols: 80, rows: 24 }

/** จำขนาดจอจริงล่าสุดไว้เปิด session ใหม่ — เปิดด้วยขนาดผิดแล้วค่อยปรับ prompt แรกจะขาด/ซ้ำ */
export function rememberTermSize(cols: number, rows: number): void {
  size = { cols, rows }
}

export function termSize(): { cols: number; rows: number } {
  return size
}

/** โฟกัส terminal ที่มองเห็นอยู่ (tab อื่นถูกซ่อนด้วย display:none) */
export function focusTerminal(): void {
  const all = document.querySelectorAll<HTMLTextAreaElement>('.xterm-helper-textarea')
  for (const el of all) {
    if (el.closest('.xterm')?.getClientRects().length) return el.focus()
  }
}

/** วางคำสั่งในบรรทัด prompt โดยยังไม่รัน — ผู้ใช้แก้/กด Enter เอง */
export function insertCommand(sessionId: string, command: string): void {
  window.api.terminal.write(sessionId, KILL_LINE + command)
  focusTerminal()
}

/**
 * คำสั่งบรรทัดเดียวจาก code block (ตัด "$ " นำหน้า) · null = หลายบรรทัด/ไม่ใช่ shell
 * หลายบรรทัดไม่ให้วาง เพราะ newline = กด Enter → จะรันทันทีโดยไม่ตั้งใจ
 */
export function singleCommand(code: string, lang: string | null): string | null {
  if (lang && !/^(bash|sh|zsh|shell|console|terminal|fish)$/i.test(lang)) return null
  const line = code.trim().replace(/^\$\s+/, '')
  return line && !/[\r\n]/.test(line) ? line : null
}
