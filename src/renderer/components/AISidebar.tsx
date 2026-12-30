import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type WheelEvent as ReactWheelEvent
} from 'react'
import {
  Bot,
  Send,
  Square,
  Terminal as TerminalIcon,
  Check,
  X,
  AlertTriangle,
  Sparkles,
  ChevronDown,
  RotateCcw,
  Globe,
  PanelRightClose,
  ArrowDown,
  Loader2,
  Server
} from 'lucide-react'
import type { AiMode, AiProvider } from '@shared/types'
import { useSettings } from '../store/useSettings'
import { useTabs } from '../store/useTabs'
import { useAiDraft } from '../store/useAiDraft'
import { useAiChats, EMPTY_THREAD } from '../store/useAiChats'
import { useModels } from '../store/useCliModels'
import { insertCommand } from '../lib/terminal-bridge'
import { AI_PROVIDERS, providerMeta } from '@shared/ai-providers'
import Markdown from './Markdown'
import ToolCard from './ToolCard'
import SupportButton from './SupportButton'
import { Button } from './ui/button'
import { Textarea } from './ui/textarea'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem
} from './ui/dropdown-menu'
import { Hint } from './ui/tooltip'
import { cn } from '../lib/utils'
import { useReasonText, useT } from '../lib/i18n'

const PROVIDER_OPTS: { id: AiProvider; label: string }[] = AI_PROVIDERS.map((p) => ({
  id: p.id,
  label: p.label
}))

const MODE_OPTS: { id: AiMode; label: string; desc: string }[] = [
  { id: 'suggest', label: 'แนะนำ', desc: 'เสนอคำสั่ง ไม่รันให้' },
  { id: 'approve', label: 'อนุมัติ', desc: 'ขออนุมัติก่อนรันทุกคำสั่ง' },
  { id: 'agentic', label: 'Agentic', desc: 'รันเองอัตโนมัติเป็น loop' }
]

const MODE_LABEL: Record<AiMode, string> = {
  suggest: 'แนะนำ',
  approve: 'อนุมัติ',
  agentic: 'Agentic'
}

export default function AISidebar({
  width,
  open,
  onToggle,
  onOpenSettings
}: {
  width: number
  open: boolean
  onToggle: () => void
  onOpenSettings: () => void
}): JSX.Element {
  const t = useT()
  const reasonText = useReasonText()
  const { settings } = useSettings()
  const { activeId, tabs } = useTabs()
  const tab = tabs.find((x) => x.sessionId === activeId)
  const chatKey = activeId ?? '__none__' // แต่ละ tab/session มีบทสนทนาของตัวเอง
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const draftSeq = useAiDraft((s) => s.seq)

  // บทสนทนา + ค่าตั้งของ tab ปัจจุบัน (per-session)
  const thread = useAiChats((s) => s.threads[chatKey]) ?? EMPTY_THREAD
  const send = useAiChats((s) => s.send)
  const setInput = useAiChats((s) => s.setInput)
  const appendInput = useAiChats((s) => s.appendInput)
  const setConfig = useAiChats((s) => s.setConfig)
  const clearChat = useAiChats((s) => s.clear)
  const approveAction = useAiChats((s) => s.approve)
  const cancelAction = useAiChats((s) => s.cancel)
  const hydrate = useAiChats((s) => s.hydrate)

  const { items, input, running, approval } = thread

  // ค่าตั้งของ session นี้ (ถ้ายังไม่เคยตั้ง ใช้ default จาก settings)
  // default ยังไม่ได้ตั้งค่าไว้ → ใช้เจ้าแรกที่พร้อมใช้ แทนที่จะขึ้นเตือนทั้งที่มีเจ้าอื่นใช้ได้
  const fallbackProvider = settings?.ai.configured[settings.ai.defaultProvider]
    ? settings.ai.defaultProvider
    : AI_PROVIDERS.find((p) => settings?.ai.configured[p.id])?.id
  const provider: AiProvider =
    thread.provider ?? fallbackProvider ?? settings?.ai.defaultProvider ?? 'anthropic'
  const mode: AiMode = thread.mode ?? settings?.ai.defaultMode ?? 'approve'
  const model = thread.model ?? settings?.ai.models[provider] ?? ''
  const webSearch = thread.webSearch ?? true
  const models = useModels(provider)
  const cliName = provider === 'claude-cli' ? 'Claude' : provider === 'codex-cli' ? 'ChatGPT' : null
  // "Default" เฉย ๆ ไม่รู้ว่าของเจ้าไหน
  const modelLabel =
    model === 'default' && cliName ? `${cliName} · Default` : (models.find((m) => m.id === model)?.label ?? model)

  const setMode = (m: AiMode): void => setConfig(chatKey, { mode: m })
  const pickModel = (p: AiProvider, m: string): void => setConfig(chatKey, { provider: p, model: m })
  const toggleWeb = (): void => setConfig(chatKey, { webSearch: !webSearch })

  // เปิด tab นี้ครั้งแรก (หรือหลัง reload หน้าจอ) → ดึงบทสนทนาเดิมจาก DB มาแสดง
  useEffect(() => {
    void hydrate(chatKey, activeId)
  }, [chatKey, activeId, hydrate])

  // ข้อความที่ "ส่งเข้า AI" จาก terminal → เติมในช่อง input ของ tab ปัจจุบัน
  useEffect(() => {
    if (draftSeq === 0) return
    appendInput(chatKey, useAiDraft.getState().text)
    // แผงอาจเพิ่งถูกเปิดจากการกด "ถาม AI" — รอให้ช่องพิมพ์ขึ้นก่อน
    requestAnimationFrame(() => inputRef.current?.focus())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftSeq])

  // เลื่อนตามอัตโนมัติเฉพาะตอนอยู่ล่างสุด — ผู้ใช้เลื่อนขึ้นไปอ่านแล้วต้องไม่ถูกดึงกลับ
  const stick = useRef(true)
  const lastTop = useRef(0)
  const [atBottom, setAtBottom] = useState(true)
  const toBottom = (): void => {
    stick.current = true
    setAtBottom(true)
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }
  const onScroll = (): void => {
    const el = scrollRef.current
    if (!el) return
    // เลื่อนขึ้นแม้นิดเดียว = เลิกตาม · เลื่อนลงจนถึงล่างสุด = ตามต่อ
    // (ดูแค่ระยะจากล่างสุดไม่พอ — เลื่อนทีละนิดระหว่างข้อความไหลจะโดนดึงกลับทุกครั้ง)
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight
    if (el.scrollTop < lastTop.current - 1 && gap > 1) stick.current = false
    else if (gap < 40) stick.current = true
    lastTop.current = el.scrollTop
    setAtBottom(stick.current || gap < 40)
  }
  const onWheel = (e: ReactWheelEvent): void => {
    const el = scrollRef.current
    if (e.deltaY < 0 && el && el.scrollTop > 0) stick.current = false
  }
  useLayoutEffect(() => {
    if (stick.current && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [items, approval])

  // ย่อ/ขยายหน้าต่างหรือช่องพิมพ์สูงขึ้น → ยังอยู่ที่ข้อความล่าสุด
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [open])
  // สลับ tab / เปิดแผง / มีการ์ดอนุมัติใหม่ → ไปล่างสุดเสมอ
  useLayoutEffect(toBottom, [chatKey, open, approval?.callId])

  // ช่องพิมพ์สูงตามเนื้อหา
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 176)}px`
  }, [input, open, width, chatKey])

  const configured = settings?.ai.configured[provider]
  // provider ที่ตั้ง API key แล้วเท่านั้น (ใช้ได้จริง) — โชว์ใน dropdown
  const providerOpts = PROVIDER_OPTS.filter((p) => settings?.ai.configured[p.id])

  // web search ใช้ได้เฉพาะ provider ที่รองรับ + ไม่ใช่โหมด agentic
  const webSupported =
    provider === 'anthropic' || provider === 'google' || providerMeta(provider).kind === 'cli'
  const webOn = webSearch && webSupported && mode !== 'agentic'

  const doSend = (): void => {
    if (!configured) return
    toBottom()
    void send(chatKey, activeId, { provider, model: model || undefined, mode, webSearch: webOn })
  }
  const respondApproval = (approved: boolean): void => approveAction(chatKey, approved)
  const cancel = (): void => cancelAction(chatKey)

  // ปิดอยู่ → เหลือแถบบางให้กดเปิดกลับ (ไม่หายไปเลย จะได้ยังหาเจอ)
  if (!open) {
    return (
      <div className="flex h-full w-10 shrink-0 flex-col items-center border-l border-border bg-sidebar">
        <div className="titlebar flex h-titlebar w-full shrink-0 items-center justify-center">
          <SupportButton compact />
        </div>
        <Hint label={t('เปิดแผง AI Agent')} side="left">
          <button
            onClick={onToggle}
            className="no-drag mt-1 flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-primary"
          >
            <Bot className="size-4" />
          </button>
        </Hint>
        {approval ? (
          <Hint label={t('AI รออนุมัติคำสั่ง')} side="left">
            <button
              onClick={onToggle}
              className="no-drag mt-1 flex size-8 animate-pulse items-center justify-center rounded-lg text-[hsl(var(--warning))] hover:bg-accent"
            >
              <AlertTriangle className="size-4" />
            </button>
          </Hint>
        ) : (
          running && <Loader2 className="mt-2 size-3.5 animate-spin text-primary" />
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full shrink-0 flex-col border-l border-border bg-sidebar" style={{ width }}>
      <div className="titlebar flex h-titlebar shrink-0 items-center gap-2 border-b border-border px-3">
        <div className="flex size-6 items-center justify-center rounded-md bg-primary/15">
          <Bot className="size-4 text-primary" />
        </div>
        <span className="text-sm font-semibold tracking-tight">AI Agent</span>
        <div className="no-drag ml-auto flex items-center gap-1.5">
          <SupportButton />
          {items.length > 0 && (
            <Hint label={t("ล้างแชท")}>
              <button
                onClick={() => clearChat(chatKey, activeId)}
                className="no-drag flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <RotateCcw className="size-3.5" />
              </button>
            </Hint>
          )}
          <Hint label={t('ซ่อนแผง AI Agent')} side="left">
            <button
              onClick={onToggle}
              className="no-drag flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <PanelRightClose className="size-4" />
            </button>
          </Hint>
        </div>
      </div>

      {settings && !configured && (
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-2 border-b border-border bg-[hsl(var(--warning))]/10 px-3 py-2 text-left text-xs text-[hsl(var(--warning))] transition-colors hover:bg-[hsl(var(--warning))]/20"
        >
          <AlertTriangle className="size-3.5 shrink-0" />
          <span className="min-w-0">
            {providerMeta(provider).kind === 'cli' ? t('ยังไม่ได้เปิดใช้') : t('ยังไม่ได้ตั้ง API key ของ')}{' '}
            {providerMeta(provider).label} — <span className="underline underline-offset-2">{t('ไปที่ Settings')}</span>
          </span>
        </button>
      )}

      <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} onScroll={onScroll} onWheel={onWheel} className="h-full space-y-4 overflow-y-auto overflow-x-hidden p-3">
        {items.length === 0 && (
          <div className="mt-10 flex flex-col items-center gap-3 px-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/15">
              <Sparkles className="size-6 text-primary" />
            </div>
            <p className="text-sm font-medium">{t("ถาม AI เกี่ยวกับ server ได้เลย")}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t("เช่น “เช็ค disk ว่าตัวไหนเต็ม” หรือ “หา process ที่กิน CPU สูงสุด”")}
              {!activeId && (
                <>
                  <br />
                  <span className="text-[hsl(var(--warning))]">{t("เปิด terminal session ก่อนเพื่อให้ AI รันคำสั่งได้")}</span>
                </>
              )}
            </p>
          </div>
        )}

        {items.map((it, i) => {
          const live = running && i === items.length - 1
          if (it.role === 'user') {
            return (
              <div key={i} className="flex animate-fade-in justify-end">
                <div className="min-w-0 max-w-[92%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2.5 text-primary-foreground">
                  <Markdown className="[&_code]:!bg-black/20 [&_code]:!text-inherit [&_a]:!text-inherit">
                    {it.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')}
                  </Markdown>
                </div>
              </div>
            )
          }
          const last = it.parts[it.parts.length - 1]
          return (
            <div key={i} className="min-w-0 animate-fade-in space-y-2">
              {it.parts.map((p, j) =>
                p.type === 'text' ? (
                  <Markdown
                    key={j}
                    className="px-0.5"
                    onInsert={activeId ? (cmd) => insertCommand(activeId, cmd) : undefined}
                  >
                    {p.text}
                  </Markdown>
                ) : p.type === 'tool' ? (
                  <ToolCard key={p.id} part={p} latest={live && p === last} sessionId={activeId} />
                ) : (
                  <div
                    key={j}
                    className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs"
                  >
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                    <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{p.text}</span>
                  </div>
                )
              )}
              {/* ระหว่างขั้น (รันเสร็จแล้วรอโมเดลคิดต่อ) ต้องเห็นว่ายังทำงานอยู่ ไม่ใช่ค้าง */}
              {live && !approval && last?.type !== 'text' && !(last?.type === 'tool' && last.status === 'running') && (
                <div className="flex items-center gap-2 px-0.5 text-xs text-muted-foreground">
                  <TypingDots /> {t('กำลังคิด…')}
                </div>
              )}
              {!live && it.parts.length === 0 && (
                <p className="px-0.5 text-xs text-muted-foreground">{t('ไม่มีคำตอบ')}</p>
              )}
            </div>
          )
        })}

        {approval && (
          <div
            className={cn(
              'animate-slide-up rounded-xl border p-3',
              approval.danger
                ? 'border-destructive/50 bg-destructive/10'
                : 'border-[hsl(var(--warning))]/40 bg-[hsl(var(--warning))]/5'
            )}
          >
            <div
              className={cn(
                'mb-2 flex items-center gap-1.5 text-xs font-medium',
                approval.danger ? 'text-destructive' : 'text-[hsl(var(--warning))]'
              )}
            >
              <AlertTriangle className="size-3.5" />
              {approval.danger ? t("คำสั่งอันตราย — ต้องยืนยันก่อนรัน") : t("AI ขออนุมัติรันคำสั่ง")}
            </div>
            {approval.danger && (
              <div className="mb-2 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                ⚠️ {reasonText(approval.danger)} · {t('ตรวจให้ดีก่อนอนุมัติ')}
              </div>
            )}

            {/* payload preview — ให้เห็นชัดว่ากำลังจะยิงอะไร ใส่เครื่องไหน และทำไมถึงถาม */}
            {approval.preview && (
              <div className="mb-2 space-y-1 rounded-lg border border-border/60 bg-black/20 px-2.5 py-2 text-[11px]">
                <div className="flex gap-2">
                  <span className="w-14 shrink-0 text-muted-foreground">{t('ปลายทาง')}</span>
                  <span className="min-w-0 break-all font-medium">{t(approval.preview.target)}</span>
                </div>
                <div className="flex gap-2">
                  <span className="w-14 shrink-0 text-muted-foreground">{t('เครื่องมือ')}</span>
                  <span className="font-mono">{approval.preview.toolName}</span>
                </div>
                {approval.preview.extraArgs.map((a) => (
                  <div key={a.key} className="flex gap-2">
                    <span className="w-14 shrink-0 truncate text-muted-foreground">{a.key}</span>
                    <span className="min-w-0 break-all font-mono">{a.value}</span>
                  </div>
                ))}
                {approval.preview.reasons.length > 0 && (
                  <div className="flex gap-2 pt-0.5">
                    <span className="w-14 shrink-0 text-muted-foreground">{t('เหตุผล')}</span>
                    <span className="min-w-0">{approval.preview.reasons.map(reasonText).join(' · ')}</span>
                  </div>
                )}
              </div>
            )}

            <pre className="mb-3 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-black/40 px-3 py-2 font-mono text-xs text-foreground [overflow-wrap:anywhere]">
              {approval.command}
            </pre>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => respondApproval(false)}>
                <X className="size-3.5" /> {t("ปฏิเสธ")}
              </Button>
              <Button size="sm" onClick={() => respondApproval(true)} className="bg-[hsl(var(--success))] hover:bg-[hsl(var(--success))]/90">
                <Check className="size-3.5" /> {t("อนุมัติ & รัน")}
              </Button>
            </div>
          </div>
        )}
      </div>
        {!atBottom && items.length > 0 && (
          <button
            onClick={toBottom}
            aria-label={t('ไปล่างสุด')}
            className="absolute bottom-2 left-1/2 flex size-7 -translate-x-1/2 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-lg transition-colors hover:text-foreground"
          >
            <ArrowDown className="size-3.5" />
          </button>
        )}
      </div>

      <div className="p-3 pt-2">
        {/* AI กำลังทำงานกับ terminal ไหน — ต้องเห็นชัดก่อนกดส่ง */}
        {tab && (
          <Hint label={t('AI เห็นหน้าจอล่าสุดของ terminal นี้ และรันคำสั่งที่นี่')}>
            <div className="mb-1.5 flex w-fit max-w-full items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
              {tab.kind === 'ssh' ? (
                <Server className="size-3 shrink-0 text-[hsl(var(--success))]" />
              ) : (
                <TerminalIcon className="size-3 shrink-0 text-[hsl(var(--success))]" />
              )}
              <span className="truncate">{tab.title}</span>
            </div>
          </Hint>
        )}
        <div className="rounded-2xl border border-border bg-card/60 shadow-sm transition-colors focus-within:border-ring/70">
          <Textarea
            ref={inputRef}
            data-ai-input
            className="max-h-44 min-h-[46px] w-full resize-none border-0 bg-transparent px-3.5 py-3 shadow-none focus-visible:ring-0"
            placeholder={t("พิมพ์คำถามถึง AI… (รองรับ Markdown)")}
            value={input}
            onChange={(e) => setInput(chatKey, e.target.value)}
            onKeyDown={(e) => {
              // isComposing: Enter ที่ใช้ยืนยันคำของ IME ต้องไม่ส่งข้อความ
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                doSend()
              }
            }}
          />

          {/* toolbar — สมมาตร: ซ้าย = mode, ขวา = provider/model/ส่ง (wrap เมื่อแคบ) */}
          <div className="flex items-center gap-1 px-2 pb-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Chip>
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      mode === 'agentic'
                        ? 'bg-destructive'
                        : mode === 'approve'
                          ? 'bg-[hsl(var(--warning))]'
                          : 'bg-muted-foreground'
                    )}
                  />
                  {t(MODE_LABEL[mode])}
                </Chip>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-[15rem]">
                <DropdownMenuLabel>Mode</DropdownMenuLabel>
                {MODE_OPTS.map((m, i) => (
                  <DropdownMenuItem
                    key={m.id}
                    checked={mode === m.id}
                    shortcut={String(i + 1)}
                    onSelect={() => setMode(m.id)}
                  >
                    <span className="flex flex-col">
                      <span>{t(m.label)}</span>
                      <span className="text-[11px] font-normal text-muted-foreground">{t(m.desc)}</span>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Web search toggle */}
            <Hint label={
                mode === 'agentic'
                  ? t('web search ปิดในโหมด agentic (กัน prompt injection)')
                  : !webSupported
                    ? t('provider นี้ไม่รองรับ web search')
                    : webOn
                      ? t('web search: เปิด')
                      : t('web search: ปิด')
              }>
              <button
                onClick={toggleWeb}
                disabled={!webSupported || mode === 'agentic'}
                className={cn(
                  'flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors disabled:opacity-40',
                  webOn
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                <Globe className="size-3.5" /> Web
              </button>
            </Hint>

            <div className="ml-auto flex min-w-0 items-center justify-end gap-1">
              {/* Provider + โมเดล รวมเมนูเดียว — สลับได้ในคลิกเดียว และแถบไม่แตกเป็นสองแถวตอนแผงแคบ */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Chip className="min-w-0" title={`${providerMeta(provider).label} · ${model}`}>
                    <span className="max-w-[150px] truncate">{modelLabel || t('โมเดล')}</span>
                  </Chip>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="max-h-[min(26rem,var(--radix-dropdown-menu-content-available-height))] min-w-[16rem] overflow-y-auto"
                >
                  {/* โชว์เฉพาะเจ้าที่ตั้งค่าแล้ว — ใช้ได้จริงเท่านั้น */}
                  {providerOpts.map((p) => (
                    <ProviderModels
                      key={p.id}
                      provider={p.id}
                      label={p.label}
                      current={provider === p.id ? model : null}
                      onPick={(m) => pickModel(p.id, m)}
                    />
                  ))}
                  <DropdownMenuItem onSelect={onOpenSettings} className="text-xs text-muted-foreground">
                    {providerOpts.length ? t('เพิ่ม provider / พิมพ์ชื่อโมเดลเอง…') : t('ตั้งค่า AI provider…')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {running ? (
                <Button
                  variant="destructive"
                  size="icon-sm"
                  aria-label={t('หยุด')}
                  className="size-8 shrink-0 rounded-lg"
                  onClick={cancel}
                >
                  <Square className="size-3.5" />
                </Button>
              ) : (
                <Button
                  size="icon-sm"
                  className="size-8 shrink-0 rounded-lg"
                  aria-label={t('ส่ง')}
                  onClick={doSend}
                  disabled={!configured || !input.trim()}
                >
                  <Send className="size-3.5" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function ProviderModels({
  provider,
  label,
  current,
  onPick
}: {
  provider: AiProvider
  label: string
  /** โมเดลที่ใช้อยู่ (null = กำลังใช้ provider อื่น) */
  current: string | null
  onPick: (model: string) => void
}): JSX.Element {
  const list = useModels(provider)
  // โมเดลที่พิมพ์ชื่อเองใน Settings ต้องเห็นในเมนูด้วย
  const models = current && !list.some((m) => m.id === current) ? [{ id: current, label: current }, ...list] : list
  return (
    <>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      {models.map((m) => (
        <DropdownMenuItem key={m.id} checked={current === m.id} onSelect={() => onPick(m.id)}>
          <span className="flex max-w-[17rem] flex-col">
            <span className={m.label === m.id ? 'font-mono text-xs' : undefined}>{m.label}</span>
            {'description' in m && m.description && (
              <span className="text-[11px] font-normal leading-snug text-muted-foreground">{m.description}</span>
            )}
          </span>
        </DropdownMenuItem>
      ))}
      <div className="my-1 h-px bg-border" />
    </>
  )
}

const Chip = forwardRef<
  HTMLButtonElement,
  { children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>
>(({ children, className, ...props }, ref) => (
  <button
    ref={ref}
    {...props}
    className={cn(
      'flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      className
    )}
  >
    {children}
    <ChevronDown className="size-3 shrink-0 opacity-60" />
  </button>
))
Chip.displayName = 'Chip'

function TypingDots(): JSX.Element {
  return (
    <span className="inline-flex gap-1">
      <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
      <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
      <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
    </span>
  )
}
