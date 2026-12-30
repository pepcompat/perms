import { useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Check, Copy, CornerDownLeft } from 'lucide-react'
import { Hint } from './ui/tooltip'
import { singleCommand } from '../lib/terminal-bridge'
import { cn } from '../lib/utils'
import { translate, useLang } from '../lib/i18n'

function CodeBlock({
  children,
  onInsert
}: {
  children: ReactNode
  onInsert?: (command: string) => void
}): JSX.Element {
  const [copied, setCopied] = useState(false)
  const text = extractText(children).replace(/\n$/, '')
  const command = onInsert ? singleCommand(text, langOf(children)) : null
  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="group/code relative my-2 overflow-hidden rounded-lg border border-border bg-black/40">
      <div className="absolute right-1.5 top-1.5 z-10 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/code:opacity-100">
        {command && (
          <Hint label={translate('วางใน terminal (ยังไม่รัน)', useLang.getState().lang)}>
            <button onClick={() => onInsert?.(command)} className={CODE_BTN}>
              <CornerDownLeft className="size-3.5" />
            </button>
          </Hint>
        )}
        <Hint label={translate('คัดลอกโค้ด', useLang.getState().lang)}>
          <button onClick={copy} className={CODE_BTN}>
            {copied ? <Check className="size-3.5 text-[hsl(var(--success))]" /> : <Copy className="size-3.5" />}
          </button>
        </Hint>
      </div>
      <pre className="overflow-x-auto px-3 py-2.5 font-mono text-[12px] leading-relaxed">{children}</pre>
    </div>
  )
}

const CODE_BTN =
  'rounded-md border border-border bg-card/80 p-1 text-muted-foreground backdrop-blur transition-colors hover:text-foreground'

/** ภาษาของ code block จาก className "language-xxx" ของ <code> ข้างใน */
function langOf(node: ReactNode): string | null {
  const el = Array.isArray(node) ? node[0] : node
  const cls = (el as { props?: { className?: string } } | null)?.props?.className ?? ''
  return /language-(\S+)/.exec(cls)?.[1] ?? null
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (node && typeof node === 'object' && 'props' in node) {
    return extractText((node as { props: { children?: ReactNode } }).props.children)
  }
  return ''
}

export default function Markdown({
  children,
  className,
  onInsert
}: {
  children: string
  className?: string
  /** มี = โชว์ปุ่มวางคำสั่งบรรทัดเดียวลง terminal */
  onInsert?: (command: string) => void
}): JSX.Element {
  return (
    <div className={cn('min-w-0 text-sm leading-relaxed [overflow-wrap:anywhere] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p className="my-2 whitespace-pre-wrap break-words">{children}</p>,
          a: ({ children, href }) => (
            <a href={href} className="text-primary underline underline-offset-2" target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
          li: ({ children }) => <li className="marker:text-muted-foreground">{children}</li>,
          h1: ({ children }) => <h1 className="mb-2 mt-3 text-base font-semibold">{children}</h1>,
          h2: ({ children }) => <h2 className="mb-2 mt-3 text-sm font-semibold">{children}</h2>,
          h3: ({ children }) => <h3 className="mb-1 mt-2 text-sm font-semibold">{children}</h3>,
          blockquote: ({ children }) => (
            <blockquote className="my-2 border-l-2 border-primary/50 pl-3 text-muted-foreground">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-border" />,
          strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto">
              <table className="w-full border-collapse text-xs">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-border bg-secondary px-2 py-1 text-left font-medium">{children}</th>
          ),
          td: ({ children }) => <td className="border border-border px-2 py-1">{children}</td>,
          code: ({ className: cls, children }) => {
            const isBlock = /language-/.test(cls || '') || extractText(children).includes('\n')
            if (isBlock) return <code className={cls}>{children}</code>
            return (
              <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[12px] text-foreground">
                {children}
              </code>
            )
          },
          pre: ({ children }) => <CodeBlock onInsert={onInsert}>{children}</CodeBlock>
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
