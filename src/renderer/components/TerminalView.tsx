import { useEffect, useRef, useState, type ReactNode, type MouseEvent as ReactMouseEvent } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { SearchAddon } from '@xterm/addon-search'
import { WebglAddon } from '@xterm/addon-webgl'
import {
  Search,
  Copy,
  Eraser,
  AArrowUp,
  AArrowDown,
  X,
  ChevronUp,
  ChevronDown,
  Bot,
  TextSelect,
  ClipboardPaste,
  Sparkles,
  FolderSymlink,
  ServerCog,
  Waypoints,
  Activity,
  GitBranch
} from 'lucide-react'
import { Hint } from './ui/tooltip'
import { cn } from '../lib/utils'
import { redactSecrets } from '@shared/redact'
import { rankSuggestions, type CommandStat } from '@shared/suggest'
import { unseenPart } from '@shared/scrollback'
import { nextCwd, cwdFromPrompt } from '@shared/cwd-track'
import { KILL_LINE, moveCursorSeq, cellFromPoint, deleteSelectionSeq } from '@shared/line-edit'
import { useTabs } from '../store/useTabs'
import { useAiDraft } from '../store/useAiDraft'
import SftpBrowser from './SftpBrowser'
import DockerPanel from './DockerPanel'
import SystemdPanel from './SystemdPanel'
import TunnelPanel from './TunnelPanel'
import DockerIcon from './DockerIcon'
import ServerStatsModal from './ServerStatsModal'
import { useGitInfo } from './GitChip'
import { useT } from '../lib/i18n'
import { rememberTermSize, termSize } from '../lib/terminal-bridge'

// Catppuccin Mocha — palette ที่เข้ากับธีมม่วงของแอป ทำให้ output (ls, git, ฯลฯ) มีสีสวย
const THEME = {
  background: '#181825',
  foreground: '#cdd6f4',
  cursor: '#b4befe',
  cursorAccent: '#181825',
  selectionBackground: '#414458',
  black: '#45475a',
  brightBlack: '#585b70',
  red: '#f38ba8',
  brightRed: '#f38ba8',
  green: '#a6e3a1',
  brightGreen: '#a6e3a1',
  yellow: '#f9e2af',
  brightYellow: '#f9e2af',
  blue: '#89b4fa',
  brightBlue: '#89b4fa',
  magenta: '#cba6f7',
  brightMagenta: '#cba6f7',
  cyan: '#94e2d5',
  brightCyan: '#94e2d5',
  white: '#bac2de',
  brightWhite: '#a6adc8'
}

const MIN_FONT = 9
const MAX_FONT = 22

export default function TerminalView({
  sessionId,
  visible
}: {
  sessionId: string
  visible: boolean
}): JSX.Element {
  const t = useT()
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const searchRef = useRef<SearchAddon | null>(null)
  const webglRef = useRef<WebglAddon | null>(null)
  const disposedRef = useRef(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [fontSize, setFontSize] = useState(13)
  const [menu, setMenu] = useState<{ x: number; y: number; sel: string } | null>(null)
  // ghost text อินไลน์ตรงเคอร์เซอร์ (คำแนะนำจากประวัติ)
  const [ghost, setGhost] = useState<{
    text: string
    left: number
    top: number
    cw: number
    ch: number
  } | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchOpenRef = useRef(false)
  const removeTab = useTabs((s) => s.removeTab)
  const addTab = useTabs((s) => s.addTab)
  const sendToAi = useAiDraft((s) => s.send)
  const tabKind = useTabs((s) => s.tabs.find((t) => t.sessionId === sessionId)?.kind)
  const tabTitle = useTabs((s) => s.tabs.find((t) => t.sessionId === sessionId)?.title ?? '')
  const tabServerId = useTabs((s) => s.tabs.find((t) => t.sessionId === sessionId)?.serverId)
  const [sftpOpen, setSftpOpen] = useState(false)
  const [dockerOpen, setDockerOpen] = useState(false)
  const [dockerAvailable, setDockerAvailable] = useState(false)
  const [systemdOpen, setSystemdOpen] = useState(false)
  const [systemdAvailable, setSystemdAvailable] = useState(false)
  const [tunnelOpen, setTunnelOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)

  // --- autocomplete จากประวัติคำสั่ง (จัดอันดับด้วย frecency + server เดียวกัน) ---
  const statsRef = useRef<CommandStat[]>([])
  const lastCmdRef = useRef('') // คำสั่งล่าสุดที่พิมพ์ (ใช้ตอนถาม AI)
  const typedRef = useRef('') // บรรทัดที่ผู้ใช้พิมพ์อยู่ (best-effort)
  const trackingRef = useRef(true) // false เมื่อ desync (มี control/escape) → หยุดแนะนำจน Enter
  const suggRef = useRef<{ prefix: string; list: string[] } | null>(null)
  // cwd ของ shell (best-effort จาก cd) — เริ่มที่ home · null = ไม่มั่นใจ
  const cwdRef = useRef<string | null>('~')
  const [sftpInitial, setSftpInitial] = useState<string | null>(null)

  // ขนาด cell จริงของ xterm (ใช้วาง ghost ให้ตรงกริดตัวอักษร)
  const PAD_L = 12 // ตรงกับ px-3 ของ host
  const PAD_T = 8 // ตรงกับ pt-2 ของ host
  const cellDims = (): { w: number; h: number } => {
    const core = (
      termRef.current as unknown as {
        _core?: { _renderService?: { dimensions?: { css?: { cell?: { width: number; height: number } } } } }
      }
    )?._core
    const cell = core?._renderService?.dimensions?.css?.cell
    if (cell?.width && cell?.height) return { w: cell.width, h: cell.height }
    const fs = termRef.current?.options.fontSize ?? fontSize
    return { w: fs * 0.6, h: fs * 0.9 }
  }

  // วาง ghost ที่ตำแหน่งเคอร์เซอร์ปัจจุบัน (เรียกตอน suggestion เปลี่ยน + ตอนเคอร์เซอร์ขยับ = หลัง echo)
  const updateGhostPos = (): void => {
    const term = termRef.current
    const s = suggRef.current
    if (!term || !s || term.buffer.active.type === 'alternate') return setGhost(null)
    const buf = term.buffer.active
    const { w, h } = cellDims()
    setGhost({
      text: s.list[0].slice(s.prefix.length),
      left: PAD_L + buf.cursorX * w,
      top: PAD_T + buf.cursorY * h,
      cw: w,
      ch: h
    })
  }

  const setSuggestion = (s: { prefix: string; list: string[] } | null): void => {
    suggRef.current = s
    if (s) updateGhostPos()
    else setGhost(null)
  }

  const recomputeSugg = (): void => {
    const line = typedRef.current
    if (!trackingRef.current || line.length < 2) return setSuggestion(null)
    const list = rankSuggestions(line, statsRef.current, Date.now(), 3)
    setSuggestion(list.length ? { prefix: line, list } : null)
  }

  // ติดตามคีย์ที่ผู้ใช้พิมพ์เพื่อเดาคำสั่ง + บันทึกประวัติตอน Enter
  const handleTyped = (d: string): void => {
    // อยู่ใน full-screen app (vim/less/htop ใช้ alternate buffer) → ไม่แนะนำ
    if (termRef.current?.buffer.active.type === 'alternate') {
      typedRef.current = ''
      if (suggRef.current) setSuggestion(null)
      return
    }
    if (d === '\r' || d === '\n') {
      const line = typedRef.current
      if (trackingRef.current && line.trim()) {
        const cmd = line.trim()
        window.api.sessions.recordCommand(sessionId, cmd)
        lastCmdRef.current = cmd
        // ตาม cwd จากคำสั่ง cd → เปิด SFTP ที่โฟลเดอร์ปัจจุบันได้
        cwdRef.current = nextCwd(cwdRef.current, cmd)
        // อัปเดตสถิติในเครื่องทันที (ไม่ต้องรอโหลดใหม่) → แนะนำคำสั่งที่เพิ่งใช้ได้เลย
        const i = statsRef.current.findIndex((s) => s.command === cmd)
        if (i >= 0) {
          const prev = statsRef.current[i]
          statsRef.current[i] = { ...prev, count: prev.count + 1, lastRan: Date.now(), sameServer: 1 }
        } else {
          statsRef.current.unshift({ command: cmd, count: 1, lastRan: Date.now(), sameServer: 1 })
        }
      } else if (line.trim()) {
        // รันคำสั่งตอน desync (ใช้ประวัติ/ลูกศร) — เดา cwd ไม่ได้ ให้ SFTP กลับ home
        cwdRef.current = null
      }
      typedRef.current = ''
      trackingRef.current = true
      return setSuggestion(null)
    }
    if (d === '\x7f' || d === '\b') {
      typedRef.current = typedRef.current.slice(0, -1)
      return recomputeSugg()
    }
    if (d === '\x03' || d === '\x15' || d === '\x17') {
      // Ctrl-C / Ctrl-U / Ctrl-W → ล้างบรรทัด
      typedRef.current = ''
      trackingRef.current = true
      return setSuggestion(null)
    }
    if (/^[\x20-\x7e]+$/.test(d)) {
      typedRef.current += d
      return recomputeSugg()
    }
    // escape sequence / arrows / Tab(native) → desync, หยุดแนะนำจนกว่าจะ Enter
    trackingRef.current = false
    setSuggestion(null)
  }

  // อ่านบรรทัด prompt ปัจจุบันจาก buffer แล้วดึง cwd ออกมา (best-effort)
  const promptCwd = (): string | null => {
    const term = termRef.current
    const buf = term?.buffer.active
    if (!buf || buf.type === 'alternate') return null
    const line = buf.getLine(buf.baseY + buf.cursorY)?.translateToString(true) ?? ''
    return cwdFromPrompt(line)
  }

  // git badge (คล้าย RPROMPT ของ zsh) — โผล่บนบรรทัด prompt ปัจจุบัน ชิดขวา ไม่ทับ output
  const git = useGitInfo(sessionId, promptCwd, tabKind === 'ssh' && visible)
  const gitBadgeRef = useRef<HTMLDivElement>(null)
  const gitTopRef = useRef(PAD_T)
  // เลื่อน badge ให้อยู่แถวเดียวกับเคอร์เซอร์ (แถวที่กำลังพิมพ์คำสั่ง) — เขียน DOM ตรงๆ เลี่ยง re-render ถี่
  const updateGitPos = (): void => {
    const term = termRef.current
    const host = hostRef.current
    if (!term || !host) return
    const alt = term.buffer.active.type === 'alternate' // full-screen app (vim/htop) → ซ่อน
    // ความสูงต่อแถวคำนวณจากขนาดจริงของ .xterm-screen (= rows × cellH) → ไม่เพี้ยนสะสมเวลาลงแถวล่างๆ
    const screen = host.querySelector('.xterm-screen') as HTMLElement | null
    let rowTop: number
    let cellH: number
    if (screen && term.rows > 0) {
      const sRect = screen.getBoundingClientRect()
      cellH = sRect.height / term.rows
      rowTop = sRect.top - (containerRef.current ?? host).getBoundingClientRect().top + term.buffer.active.cursorY * cellH
    } else {
      cellH = cellDims().h
      rowTop = PAD_T + term.buffer.active.cursorY * cellH
    }
    const mid = rowTop + cellH / 2 // กึ่งกลางแถว (badge ใช้ -translate-y-1/2) → ตรงบรรทัด prompt เป๊ะ
    gitTopRef.current = mid
    const el = gitBadgeRef.current
    if (el) {
      el.style.display = alt ? 'none' : ''
      el.style.top = `${mid}px`
    }
  }

  const acceptSuggestion = (s: string): void => {
    const completion = s.slice(typedRef.current.length)
    if (completion) window.api.terminal.write(sessionId, completion)
    typedRef.current = s
    setSuggestion(null)
    termRef.current?.focus()
  }

  useEffect(() => {
    searchOpenRef.current = searchOpen
  }, [searchOpen])

  const refit = (): void => {
    fitRef.current?.fit()
    if (termRef.current) {
      window.api.terminal.resize(sessionId, termRef.current.cols, termRef.current.rows)
      rememberTermSize(termRef.current.cols, termRef.current.rows)
    }
  }

  useEffect(() => {
    if (!hostRef.current) return
    disposedRef.current = false
    const term = new Terminal({
      fontFamily:
        "'JetBrains Mono', 'Anuphan', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fontSize: 13,
      fontWeight: 400,
      fontWeightBold: 700,
      lineHeight: 1, // xterm รับต่ำสุด 1 (เดิม 0.9 ถูกปัดเป็น 1 พร้อม error ใน console ทุกครั้งที่เปิด tab)
      letterSpacing: 0,
      cursorBlink: true,
      cursorStyle: 'bar',
      cursorWidth: 2,
      scrollback: 12000,
      theme: THEME,
      allowProposedApi: true,
      macOptionIsMeta: true
    })
    const fit = new FitAddon()
    const search = new SearchAddon()
    term.loadAddon(fit)
    term.loadAddon(search)
    // คลิก URL ใน output → เปิดด้วย default browser (main จะกรองเฉพาะ http/https)
    term.loadAddon(new WebLinksAddon((_e, uri) => window.api.openExternal(uri)))
    term.open(hostRef.current)
    fit.fit()

    // WebGL ให้เรนเดอร์คมขึ้น (fallback เงียบ ๆ ถ้าเปิดไม่ได้)
    try {
      const webgl = new WebglAddon()
      webgl.onContextLoss(() => {
        try {
          webgl.dispose()
        } catch {
          /* noop */
        }
      })
      term.loadAddon(webgl)
      webglRef.current = webgl
    } catch {
      /* ใช้ canvas renderer ปกติ */
    }

    termRef.current = term
    fitRef.current = fit
    searchRef.current = search

    // เปิด search ด้วย Cmd/Ctrl+F, ปิดด้วย Esc — ไม่ส่งคีย์พวกนี้เข้า shell
    term.attachCustomKeyEventHandler((e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        if (e.type === 'keydown') {
          setSearchOpen(true)
          requestAnimationFrame(() => searchInputRef.current?.focus())
        }
        return false
      }
      if (e.key === 'Escape' && searchOpenRef.current) {
        if (e.type === 'keydown') setSearchOpen(false)
        return false
      }
      // แก้บรรทัดคำสั่งแบบ text editor — เฉพาะตอนไม่ได้อยู่ใน full-screen app (vim/less/htop)
      if (term.buffer.active.type !== 'alternate') {
        // Cmd/Ctrl+Backspace → ลบทั้งบรรทัด (เหมือนคีย์ลัดปกติของ text field)
        if ((e.metaKey || e.ctrlKey) && (e.key === 'Backspace' || e.key === 'Delete')) {
          if (e.type === 'keydown') {
            e.preventDefault() // กัน Electron เผลอ "ย้อนกลับ" หน้า
            window.api.terminal.write(sessionId, KILL_LINE)
            typedRef.current = ''
            trackingRef.current = true // บรรทัดว่าง = กลับมา sync แนะนำต่อได้เลย
            setSuggestion(null)
          }
          return false
        }
        // ลากคลุมข้อความบนบรรทัด prompt แล้วกด Backspace/Delete → ลบเฉพาะส่วนที่เลือก
        if ((e.key === 'Backspace' || e.key === 'Delete') && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const sel = term.getSelectionPosition()
          const buf = term.buffer.active
          const curAbs = buf.baseY + buf.cursorY
          const n = term.getSelection().length
          if (sel && n > 0 && sel.start.y === curAbs && sel.end.y === curAbs) {
            if (e.type === 'keydown') {
              e.preventDefault()
              window.api.terminal.write(sessionId, deleteSelectionSeq(buf.cursorX, sel.start.x, n))
              term.clearSelection()
              trackingRef.current = false // เคอร์เซอร์ไม่อยู่ท้ายบรรทัดแล้ว → หยุดแนะนำจน Enter
              setSuggestion(null)
            }
            return false
          }
        }
      }
      // Tab หรือ ลูกศรขวา → รับ suggestion จากประวัติ ถ้ามี
      // (Tab: ถ้าไม่มี suggestion ปล่อยให้ shell ทำ completion เอง)
      // ลูกศรขวาปลอดภัยเพราะถ้าเคยกดลูกศรมาก่อน เราจะ desync แล้วล้าง suggestion ทิ้ง
      // แปลว่าตอนที่ suggestion ยังอยู่ เคอร์เซอร์ต้องอยู่ท้ายบรรทัดเสมอ
      if (
        (e.key === 'Tab' || e.key === 'ArrowRight') &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        const s = suggRef.current
        if (s && trackingRef.current) {
          if (e.type === 'keydown') {
            // สำคัญ: xterm ไม่ preventDefault ให้ตอน handler คืน false → browser จะเลื่อน
            // focus ไปปุ่มถัดไป (ปุ่มค้นหา) ต้องกันเอง
            e.preventDefault()
            acceptSuggestion(s.list[0])
          }
          return false
        }
        return true
      }
      return true
    })

    // โหลดสถิติคำสั่งสำหรับ autocomplete (ความถี่ + ล่าสุด + เคยใช้บน server นี้ไหม)
    void window.api.sessions.commandStats(tabServerId ?? null).then((s) => {
      statsRef.current = s
    })

    const dataDisp = term.onData((d) => {
      window.api.terminal.write(sessionId, d)
      handleTyped(d)
    })
    // เคอร์เซอร์ขยับ (หลัง shell echo คำที่พิมพ์) → ขยับ ghost ให้ตรง
    const cursorDisp = term.onCursorMove(() => {
      if (suggRef.current) updateGhostPos()
      updateGitPos() // ตาม prompt ไปทุกแถว (ราคาถูก: เขียน style ตรงๆ)
    })
    // เล่น output ที่ค้างอยู่ใน main กลับมาก่อน (หลัง refresh จอจะได้ไม่ว่างเปล่า)
    // ระหว่างรอ buffer ให้พัก output สดไว้ในคิว — ไม่งั้นของใหม่จะไปโผล่ก่อนของเก่า
    const pending: { d: string; end: number }[] = []
    let shown: number | null = null // null = ยังรอ buffer
    const show = (d: string, end: number): void => {
      const fresh = unseenPart(d, end, shown ?? 0)
      shown = Math.max(shown ?? 0, end)
      if (fresh) term.write(fresh)
    }
    const offData = window.api.terminal.onData(sessionId, (d, end) => {
      if (disposedRef.current) return
      if (shown === null) pending.push({ d, end })
      else show(d, end)
    })
    void window.api.terminal.replay(sessionId).then((buf) => {
      if (disposedRef.current) return
      if (buf.data) term.write(buf.data)
      shown = buf.end
      for (const p of pending) show(p.d, p.end)
      pending.length = 0
    })
    const offExit = window.api.terminal.onExit(sessionId, () => {
      if (!disposedRef.current)
        term.write('\r\n\x1b[38;2;108;112;134m── session closed ──\x1b[0m\r\n')
      // ปิด tab อัตโนมัติเมื่อ session จบ (เช่นพิมพ์ exit)
      window.setTimeout(() => removeTab(sessionId), 600)
    })

    window.api.terminal.resize(sessionId, term.cols, term.rows)
    void document.fonts.ready.then(refit)

    // โฟกัสเข้า console ทันทีที่เปิด session ใหม่ — พิมพ์ได้เลยไม่ต้องคลิกก่อน
    requestAnimationFrame(() => {
      if (!disposedRef.current) term.focus()
    })

    const ro = new ResizeObserver(() => refit())
    ro.observe(hostRef.current)

    // คลิกวางเคอร์เซอร์ตรงไหนก็ได้บนบรรทัด prompt — ส่งลูกศร ←/→ ให้ shell ขยับเคอร์เซอร์ไปจุดนั้น
    const hostEl = hostRef.current
    const onHostClick = (e: MouseEvent): void => {
      const tm = termRef.current
      if (!tm || tm.buffer.active.type === 'alternate') return
      if (tm.getSelection()) return // มีการลากคลุมอยู่ = กำลังเลือกข้อความ ไม่ใช่คลิกวางเคอร์เซอร์
      const screen = hostEl.querySelector('.xterm-screen') as HTMLElement | null
      if (!screen) return
      const buf = tm.buffer.active
      const { col, row } = cellFromPoint(
        e.clientX,
        e.clientY,
        screen.getBoundingClientRect(),
        tm.cols,
        tm.rows
      )
      if (row !== buf.cursorY) return // คลิกได้เฉพาะบรรทัดที่เคอร์เซอร์อยู่ (คำสั่งบรรทัดเดียว)
      const seq = moveCursorSeq(buf.cursorX, col)
      if (!seq) return
      window.api.terminal.write(sessionId, seq)
      trackingRef.current = false // เคอร์เซอร์อาจไม่อยู่ท้ายบรรทัด → หยุดแนะนำจน Enter
      setSuggestion(null)
    }
    hostEl.addEventListener('click', onHostClick)

    return () => {
      disposedRef.current = true
      try {
        dataDisp.dispose()
        cursorDisp.dispose()
      } catch {
        /* noop */
      }
      offData()
      offExit()
      ro.disconnect()
      hostEl.removeEventListener('click', onHostClick)
      // dispose WebGL addon ก่อน term เสมอ — กัน exception ตอนปิด session
      try {
        webglRef.current?.dispose()
      } catch {
        /* noop */
      }
      webglRef.current = null
      try {
        term.dispose()
      } catch {
        /* noop */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  useEffect(() => {
    if (visible)
      requestAnimationFrame(() => {
        refit()
        termRef.current?.focus() // สลับมา tab นี้ → โฟกัส console เลย
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, sessionId])

  // จัด badge git ให้ตรงแถว prompt ทันทีที่โผล่/สลับ tab (ตอน idle เคอร์เซอร์ไม่ขยับ = onCursorMove ไม่ยิง)
  useEffect(() => {
    if (git && visible) requestAnimationFrame(() => updateGitPos())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [git, visible])

  // SSH: หลังต่อแล้ว เช็คว่ามี docker container ไหม → ถ้ามี โชว์ปุ่ม Docker
  useEffect(() => {
    if (tabKind !== 'ssh') return
    let cancelled = false
    window.api.docker
      .list(sessionId)
      .then((r) => {
        if (!cancelled) setDockerAvailable(r.available && r.containers.length > 0)
      })
      .catch(() => {
        /* ไม่มี docker / ไม่มีสิทธิ์ — ไม่โชว์ปุ่ม */
      })
    return () => {
      cancelled = true
    }
  }, [tabKind, sessionId])

  // SSH: เครื่องปลายทางใช้ systemd ไหม → ถ้าใช่ โชว์ปุ่มจัดการ service
  useEffect(() => {
    if (tabKind !== 'ssh') return
    let cancelled = false
    window.api.systemd
      .has(sessionId)
      .then((ok) => {
        if (!cancelled) setSystemdAvailable(ok)
      })
      .catch(() => {
        /* ไม่มี systemd (เช่น alpine/busybox) — ไม่โชว์ปุ่ม */
      })
    return () => {
      cancelled = true
    }
  }, [tabKind, sessionId])

  // ปรับขนาดฟอนต์
  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.fontSize = fontSize
      requestAnimationFrame(refit)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontSize])

  // ค้นหาเมื่อพิมพ์ (ไฮไลต์ทุก match)
  useEffect(() => {
    if (query)
      searchRef.current?.findNext(query, {
        decorations: {
          matchBackground: '#585b70',
          activeMatchBackground: '#b4befe',
          matchOverviewRuler: '#585b70',
          activeMatchColorOverviewRuler: '#b4befe'
        }
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const copySel = async (): Promise<void> => {
    const sel = termRef.current?.getSelection()
    if (sel) await navigator.clipboard.writeText(sel)
  }
  const clearTerm = (): void => termRef.current?.clear()
  const bumpFont = (d: number): void =>
    setFontSize((f) => Math.min(MAX_FONT, Math.max(MIN_FONT, f + d)))

  const containerRef = useRef<HTMLDivElement>(null)

  const openMenu = (e: ReactMouseEvent): void => {
    e.preventDefault()
    const rect = containerRef.current?.getBoundingClientRect()
    setMenu({
      x: e.clientX - (rect?.left ?? 0),
      y: e.clientY - (rect?.top ?? 0),
      sel: termRef.current?.getSelection() ?? ''
    })
  }
  const closeMenu = (): void => setMenu(null)

  const pasteClip = async (): Promise<void> => {
    const text = await navigator.clipboard.readText()
    if (text) window.api.terminal.write(sessionId, text)
  }

  // อ่าน output ล่าสุดจาก buffer (ท้าย ~N บรรทัด) สำหรับส่งให้ AI ดู
  const recentOutput = (lines = 40): string => {
    const term = termRef.current
    if (!term) return ''
    const buf = term.buffer.active
    const end = buf.baseY + buf.cursorY
    const start = Math.max(0, end - lines)
    const rows: string[] = []
    for (let i = start; i <= end; i++) {
      rows.push(buf.getLine(i)?.translateToString(true) ?? '')
    }
    return rows.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  }

  // ถาม AI ว่าทำไมพัง/ช่วยแก้ — ใช้ selection ถ้ามี ไม่งั้นเอาคำสั่งล่าสุด + output ล่าสุด
  // (redact ความลับก่อนส่งเสมอ)
  const askAiHelp = (selection?: string): void => {
    const sel = selection?.trim()
    let body: string
    if (sel) {
      body = sel
    } else {
      const lastCmd = lastCmdRef.current
      body = (lastCmd ? `$ ${lastCmd}\n` : '') + recentOutput(40)
    }
    body = redactSecrets(body).slice(0, 4000).trim()
    if (!body) return
    sendToAi(
      `${t('ช่วยดูให้หน่อยว่าเกิดอะไรขึ้นใน terminal นี้ ถ้ามี error บอกสาเหตุและวิธีแก้')}:\n\n\`\`\`\n${body}\n\`\`\``
    )
  }

  // เปิด terminal เข้า container: เปิด tab ใหม่ (server เดิม) แล้วรัน docker exec
  const openExec = async (c: { id: string; name: string }): Promise<void> => {
    if (!tabServerId) return
    try {
      const res = await window.api.terminal.open({ serverId: tabServerId, ...termSize() })
      addTab({ sessionId: res.sessionId, title: c.name || res.title, kind: res.kind, serverId: tabServerId })
      setDockerOpen(false)
      window.setTimeout(() => {
        window.api.terminal.write(
          res.sessionId,
          `docker exec -it ${c.id} sh -c 'command -v bash >/dev/null 2>&1 && exec bash || exec sh'\n`
        )
      }, 600)
    } catch (e) {
      alert(`เปิด terminal ไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <div
      ref={containerRef}
      className="group relative h-full w-full bg-[#181825]"
      style={{ display: visible ? 'block' : 'none' }}
      onContextMenu={openMenu}
    >
      {/* padding ต้องอยู่ชั้นนอก — FitAddon วัดขนาดจาก parent โดยไม่หัก padding ถ้าใส่ที่ hostRef ตัวอักษรขวาสุดจะโดนตัด */}
      <div className="h-full w-full px-3 pb-5 pt-2">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      {/* right-click context menu */}
      {menu && (
        <>
          <div className="fixed inset-0 z-40" onClick={closeMenu} onContextMenu={(e) => { e.preventDefault(); closeMenu() }} />
          <div
            className="absolute z-50 min-w-[200px] animate-fade-in overflow-hidden rounded-lg border border-border bg-popover p-1 text-sm shadow-xl"
            style={{ left: menu.x, top: menu.y }}
          >
            <MenuItem
              icon={<Sparkles className="size-3.5 text-primary" />}
              label={t("ถาม AI: ทำไมพัง / ช่วยแก้")}
              onClick={() => {
                askAiHelp(menu.sel)
                closeMenu()
              }}
            />
            <MenuItem
              icon={<Bot className="size-3.5 text-primary" />}
              label={t("ส่งที่เลือกให้ AI")}
              disabled={!menu.sel}
              onClick={() => {
                sendToAi('```\n' + redactSecrets(menu.sel.trim()) + '\n```')
                closeMenu()
              }}
            />
            <MenuItem
              icon={<Copy className="size-3.5" />}
              label={t("คัดลอกที่เลือก")}
              shortcut="⌘C"
              disabled={!menu.sel}
              onClick={() => {
                void copySel()
                closeMenu()
              }}
            />
            <MenuItem
              icon={<ClipboardPaste className="size-3.5" />}
              label={t("วาง")}
              shortcut="⌘V"
              onClick={() => {
                void pasteClip()
                closeMenu()
              }}
            />
            <div className="my-1 h-px bg-border" />
            <MenuItem
              icon={<TextSelect className="size-3.5" />}
              label={t("เลือกทั้งหมด")}
              onClick={() => {
                termRef.current?.selectAll()
                closeMenu()
              }}
            />
            <MenuItem
              icon={<Eraser className="size-3.5" />}
              label={t("ล้างหน้าจอ")}
              onClick={() => {
                clearTerm()
                closeMenu()
              }}
            />
          </div>
        </>
      )}

      {/* toolbar ลอยมุมขวาบน โผล่ตอน hover */}
      <div
        className={cn(
          'absolute right-3 top-2 z-40 flex items-center gap-0.5 rounded-lg border border-border/60 bg-card/80 p-0.5 shadow-lg backdrop-blur transition-opacity',
          searchOpen
            ? 'pointer-events-none opacity-0'
            : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100'
        )}
      >
        {tabKind === 'ssh' && (
          <>
            {dockerAvailable && (
              <ToolBtn title={t("จัดการ Docker containers")} onClick={() => setDockerOpen(true)}>
                <DockerIcon className="size-3.5 text-[#2496ED]" />
              </ToolBtn>
            )}
            {systemdAvailable && (
              <ToolBtn title={t("จัดการ service (systemd)")} onClick={() => setSystemdOpen(true)}>
                <ServerCog className="size-3.5 text-[hsl(var(--success))]" />
              </ToolBtn>
            )}
            <ToolBtn title={t("อุโมงค์ SSH (port forward)")} onClick={() => setTunnelOpen(true)}>
              <Waypoints className="size-3.5" />
            </ToolBtn>
            <ToolBtn
              title={t("ไฟล์ (SFTP)")}
              onClick={() => {
                // อ่าน cwd จาก prompt ปัจจุบันก่อน (สะท้อนของจริงแม้หลัง refresh/paste)
                // ไม่ได้ค่อย fallback ไปที่ track จากคำสั่ง cd
                setSftpInitial(promptCwd() ?? cwdRef.current)
                setSftpOpen(true)
              }}
            >
              <FolderSymlink className="size-3.5" />
            </ToolBtn>
            <div className="mx-0.5 h-4 w-px bg-border" />
          </>
        )}
        <ToolBtn title={t("ถาม AI: ทำไมพัง / ช่วยแก้")} onClick={() => askAiHelp(termRef.current?.getSelection())}>
          <Sparkles className="size-3.5 text-primary" />
        </ToolBtn>
        <ToolBtn title={t("ค้นหา")} keys="⌘F" onClick={() => { setSearchOpen(true); requestAnimationFrame(() => searchInputRef.current?.focus()) }}>
          <Search className="size-3.5" />
        </ToolBtn>
        <ToolBtn title={t("คัดลอกที่เลือก")} onClick={copySel}>
          <Copy className="size-3.5" />
        </ToolBtn>
        <ToolBtn title={t("ล้างหน้าจอ")} onClick={clearTerm}>
          <Eraser className="size-3.5" />
        </ToolBtn>
        <div className="mx-0.5 h-4 w-px bg-border" />
        <ToolBtn title={t("ลดขนาดฟอนต์")} onClick={() => bumpFont(-1)}>
          <AArrowDown className="size-3.5" />
        </ToolBtn>
        <ToolBtn title={t("เพิ่มขนาดฟอนต์")} onClick={() => bumpFont(1)}>
          <AArrowUp className="size-3.5" />
        </ToolBtn>
        {/* สถานะเซิร์ฟเวอร์ (สด) — ขวาสุด เฉพาะ SSH */}
        {tabKind === 'ssh' && (
          <>
            <div className="mx-0.5 h-4 w-px bg-border" />
            <ToolBtn title={t("สถานะเซิร์ฟเวอร์ (สด)")} onClick={() => setStatsOpen(true)}>
              <Activity className="size-3.5 text-primary" />
            </ToolBtn>
          </>
        )}
      </div>

      {/* git badge บนบรรทัด prompt ปัจจุบัน ชิดขวา (คล้าย RPROMPT ของ zsh) — ไม่ทับ output */}
      {tabKind === 'ssh' && git && !searchOpen && (
        <div
          ref={gitBadgeRef}
          className="pointer-events-none absolute right-3 z-20 flex -translate-y-1/2 items-center gap-1.5 rounded-full border border-border/50 bg-card/80 px-2 py-0.5 text-[11px] shadow-md backdrop-blur"
          style={{ top: gitTopRef.current }}
        >
          <GitBranch className="size-3 text-[hsl(var(--success))]" />
          <span className="font-medium text-foreground">{git.branch}</span>
          {git.commits > 0 && (
            <span className="text-muted-foreground" title={t('จำนวน commit')}>
              {git.commits}
            </span>
          )}
          {git.dirty > 0 && (
            <span
              className="flex items-center gap-0.5 text-[hsl(var(--warning))]"
              title={t('ไฟล์ที่ยังไม่ commit')}
            >
              <span className="size-1.5 rounded-full bg-[hsl(var(--warning))]" />
              {git.dirty}
            </span>
          )}
        </div>
      )}

      {tabKind === 'ssh' && statsOpen && (
        <ServerStatsModal
          sessionId={sessionId}
          title={tabTitle}
          open={statsOpen}
          onClose={() => setStatsOpen(false)}
        />
      )}

      {/* search overlay */}
      {searchOpen && (
        <div className="absolute right-3 top-2 z-50 flex items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-xl">
          <Search className="ml-1 size-3.5 text-muted-foreground" />
          <input
            ref={searchInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter')
                e.shiftKey
                  ? searchRef.current?.findPrevious(query)
                  : searchRef.current?.findNext(query)
              if (e.key === 'Escape') setSearchOpen(false)
            }}
            placeholder={t("ค้นหา…")}
            className="w-44 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
          />
          <ToolBtn title={t("ก่อนหน้า (⇧⏎)")} onClick={() => searchRef.current?.findPrevious(query)}>
            <ChevronUp className="size-3.5" />
          </ToolBtn>
          <ToolBtn title={t("ถัดไป (⏎)")} onClick={() => searchRef.current?.findNext(query)}>
            <ChevronDown className="size-3.5" />
          </ToolBtn>
          <ToolBtn title={t("ปิด (Esc)")} onClick={() => setSearchOpen(false)}>
            <X className="size-3.5" />
          </ToolBtn>
        </div>
      )}

      {/* ghost text อินไลน์ตรงเคอร์เซอร์ (แนะนำจากประวัติ · กด Tab หรือลูกศรขวาเพื่อรับ) */}
      {ghost && ghost.text && !searchOpen && (
        <div
          className="pointer-events-none absolute z-30 select-none whitespace-pre"
          style={{
            left: ghost.left,
            top: ghost.top,
            height: ghost.ch,
            // ล็อก line-height = ความสูง cell จริง (ไม่งั้น default ~1.2× จะดันตัวอักษรหลุดแถว)
            lineHeight: `${ghost.ch}px`,
            fontFamily:
              "'JetBrains Mono', 'Anuphan', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
            fontSize,
            color: '#6c7086'
          }}
        >
          {/* วางแต่ละตัวอักษรในกล่องกว้างเท่า cell + ชิดบน → ตรงกริด xterm */}
          {[...ghost.text].map((ch, i) => (
            <span
              key={i}
              style={{
                display: 'inline-block',
                width: ghost.cw,
                height: ghost.ch,
                lineHeight: `${ghost.ch}px`,
                verticalAlign: 'top'
              }}
            >
              {ch}
            </span>
          ))}
          <span
            className="ml-1.5 rounded bg-secondary/60 px-1 text-[9px] text-muted-foreground"
            style={{ verticalAlign: 'top', lineHeight: `${ghost.ch}px` }}
          >
            ⇥ Tab · →
          </span>
        </div>
      )}

      {tabKind === 'ssh' && sftpOpen && (
        <SftpBrowser
          sessionId={sessionId}
          title={tabTitle}
          initialPath={sftpInitial}
          open={sftpOpen}
          onClose={() => setSftpOpen(false)}
        />
      )}

      {tabKind === 'ssh' && systemdOpen && (
        <SystemdPanel sessionId={sessionId} open={systemdOpen} onClose={() => setSystemdOpen(false)} />
      )}
      {tabKind === 'ssh' && tunnelOpen && (
        <TunnelPanel sessionId={sessionId} open={tunnelOpen} onClose={() => setTunnelOpen(false)} />
      )}
      {tabKind === 'ssh' && dockerOpen && (
        <DockerPanel
          sessionId={sessionId}
          title={tabTitle}
          open={dockerOpen}
          onClose={() => setDockerOpen(false)}
          onOpenExec={openExec}
        />
      )}
    </div>
  )
}

function ToolBtn({
  title,
  keys,
  onClick,
  children
}: {
  title: string
  keys?: string
  onClick: () => void
  children: ReactNode
}): JSX.Element {
  return (
    <Hint label={title} keys={keys} side="bottom">
      <button
        onClick={onClick}
        className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        {children}
      </button>
    </Hint>
  )
}

function MenuItem({
  icon,
  label,
  shortcut,
  disabled,
  onClick
}: {
  icon: ReactNode
  label: string
  shortcut?: string
  disabled?: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-40"
    >
      {icon}
      <span className="flex-1">{label}</span>
      {shortcut && <span className="text-xs text-muted-foreground">{shortcut}</span>}
    </button>
  )
}
