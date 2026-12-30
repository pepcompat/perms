import { useEffect, useState, type ReactNode } from 'react'
import {
  Ban,
  Check,
  ChevronRight,
  Copy,
  CornerDownLeft,
  Lightbulb,
  Loader2,
  Play,
  ShieldAlert,
  Square,
  Wrench,
  X
} from 'lucide-react'
import { commandOf, type ToolPart, type ToolStatus } from '../lib/chat-parts'
import { insertCommand } from '../lib/terminal-bridge'
import { cn } from '../lib/utils'
import { useReasonText, useT } from '../lib/i18n'
import { Hint } from './ui/tooltip'

const TOOL_LABEL: Record<string, string> = {
  list_servers: 'ดูรายชื่อ server',
  get_session_info: 'ดูข้อมูล session',
  search_command_history: 'ค้นประวัติคำสั่ง',
  save_knowledge: 'บันทึกความรู้',
  search_knowledge: 'ค้นคลังความรู้',
  list_runbooks: 'ดูรายการ runbook',
  run_runbook: 'รัน runbook'
}

const STATUS_TEXT: Partial<Record<ToolStatus, string>> = {
  suggested: 'แนะนำ',
  blocked: 'ถูกบล็อคโดยตัวกรอง',
  rejected: 'ไม่อนุมัติ',
  cancelled: 'หยุดแล้ว'
}

function StatusIcon({ status }: { status: ToolStatus }): JSX.Element {
  const c = 'size-3.5 shrink-0'
  switch (status) {
    case 'running':
      return <Loader2 className={cn(c, 'animate-spin text-primary')} />
    case 'ok':
      return <Check className={cn(c, 'text-[hsl(var(--success))]')} />
    case 'failed':
      return <X className={cn(c, 'text-destructive')} />
    case 'suggested':
      return <Lightbulb className={cn(c, 'text-primary')} />
    case 'blocked':
      return <ShieldAlert className={cn(c, 'text-[hsl(var(--warning))]')} />
    case 'rejected':
      return <Ban className={cn(c, 'text-muted-foreground')} />
    case 'cancelled':
      return <Square className={cn(c, 'text-muted-foreground')} />
  }
}

function seconds(ms: number): string {
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms / 1000)}s`
}

/** เวลาที่เดินอยู่ — แยก component ให้ re-render เฉพาะตัวเลข */
function Elapsed({ since }: { since: number }): JSX.Element {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return <>{Math.max(0, Math.round((now - since) / 1000))}s</>
}

/** คำสั่ง/เครื่องมือหนึ่งครั้งที่ AI เรียก — หน้าตาเหมือนบรรทัดใน terminal, กดเพื่อกางผล */
export default function ToolCard({
  part,
  latest,
  sessionId
}: {
  part: ToolPart
  /** ชิ้นล่าสุดของรอบที่กำลังทำ — กาง output ไว้ให้ดูสด */
  latest: boolean
  sessionId: string | null
}): JSX.Element {
  const t = useT()
  const reasonText = useReasonText()
  const [toggled, setToggled] = useState<boolean | null>(null)
  const command = commandOf(part)
  const detail = command ?? describeArgs(part.args)
  const hasOutput = !!part.output
  const open = toggled ?? (latest || part.status === 'failed')
  const statusText = STATUS_TEXT[part.status]

  return (
    <div className="group/tool overflow-hidden rounded-lg border border-border bg-background/60">
      <div className="flex items-start gap-1 pr-1">
        <button
          type="button"
          onClick={() => setToggled(!open)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-start gap-2 px-2.5 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="mt-0.5">
            <StatusIcon status={part.status} />
          </span>
          <span className="min-w-0 flex-1">
            {command === null && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Wrench className="size-3" /> {t(TOOL_LABEL[part.name] ?? part.name)}
              </span>
            )}
            {detail && (
              <span
                className={cn(
                  'block break-words font-mono text-xs [overflow-wrap:anywhere]',
                  command === null && 'text-[11px] text-muted-foreground',
                  open ? 'max-h-40 overflow-y-auto whitespace-pre-wrap' : 'line-clamp-2'
                )}
              >
                {command !== null && <span className="select-none text-primary">$ </span>}
                {detail}
              </span>
            )}
          </span>
          <span className="mt-0.5 flex shrink-0 items-center gap-1 text-[10px] tabular-nums text-muted-foreground">
            {statusText && <span>{t(statusText)}</span>}
            {part.status === 'failed' && part.exitCode != null && (
              <span className="text-destructive">exit {part.exitCode}</span>
            )}
            {part.status === 'running' && part.startedAt ? (
              <Elapsed since={part.startedAt} />
            ) : part.ms != null && part.ms >= 1000 ? (
              seconds(part.ms)
            ) : null}
            {hasOutput && <ChevronRight className={cn('size-3 transition-transform', open && 'rotate-90')} />}
          </span>
        </button>
      </div>

      {part.reasons && (part.status === 'blocked' || part.status === 'suggested') && (
        <p className="border-t border-border px-2.5 py-1.5 text-[11px] text-[hsl(var(--warning))]">
          {part.reasons.map(reasonText).join(' · ')}
        </p>
      )}

      {open && hasOutput && (
        <pre className="max-h-52 overflow-auto whitespace-pre-wrap border-t border-border bg-black/30 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-foreground/80 [overflow-wrap:anywhere]">
          {part.output}
        </pre>
      )}

      {command && part.status !== 'running' && (open || part.status === 'suggested') && (
        <div className="flex items-center gap-0.5 border-t border-border px-1.5 py-1">
          {sessionId && !/[\r\n]/.test(command) && (
            <Action
              label={t('วางใน terminal')}
              hint={t('วางในบรรทัดคำสั่ง ยังไม่รัน')}
              icon={<CornerDownLeft className="size-3" />}
              onClick={() => insertCommand(sessionId, command)}
            />
          )}
          {/* คำสั่งอันตรายไม่มีปุ่มรันคลิกเดียว — วางลงบรรทัดแล้วผู้ใช้กด Enter เอง */}
          {sessionId && part.status === 'suggested' && !part.reasons && (
            <Action
              label={t('รันเลย')}
              hint={t('รันใน terminal ของคุณทันที')}
              icon={<Play className="size-3" />}
              onClick={() => insertCommand(sessionId, `${command}\r`)}
            />
          )}
          <CopyAction text={command} />
        </div>
      )}
    </div>
  )
}

function describeArgs(args: Record<string, unknown>): string {
  return Object.entries(args)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join('\n')
}

function Action({
  label,
  hint,
  icon,
  onClick
}: {
  label: string
  hint: string
  icon: ReactNode
  onClick: () => void
}): JSX.Element {
  return (
    <Hint label={hint}>
      <button
        type="button"
        onClick={onClick}
        className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {icon} {label}
      </button>
    </Hint>
  )
}

function CopyAction({ text }: { text: string }): JSX.Element {
  const t = useT()
  const [copied, setCopied] = useState(false)
  return (
    <Action
      label={copied ? t('คัดลอกแล้ว') : t('คัดลอก')}
      hint={t('คัดลอกคำสั่ง')}
      icon={copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      onClick={() => {
        void navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    />
  )
}
