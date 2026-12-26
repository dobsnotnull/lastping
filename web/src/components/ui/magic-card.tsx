import { useRef, type PointerEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Magic Card (after Magic UI's component of the same name; their registry was unreachable when this was added):
 * a soft spotlight that follows the pointer across the card and lights up its border.
 *
 * Built on two CSS variables (--x, --y) updated on pointer move — no animation library, no re-renders. With a
 * touch screen or "reduce motion" the spotlight simply isn't shown (the CSS below), and the card is a normal card.
 */
export function MagicCard({
  children,
  className,
  spotlight = 'color-mix(in oklch, var(--foreground) 12%, transparent)',
  border = 'color-mix(in oklch, var(--foreground) 55%, transparent)',
}: {
  children: ReactNode
  className?: string
  spotlight?: string
  border?: string
}) {
  const ref = useRef<HTMLDivElement>(null)

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el || event.pointerType !== 'mouse') return
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--x', `${event.clientX - rect.left}px`)
    el.style.setProperty('--y', `${event.clientY - rect.top}px`)
  }

  return (
    <div
      ref={ref}
      onPointerMove={move}
      className={cn('magic-card group/magic relative isolate overflow-hidden rounded-2xl border bg-card', className)}
      style={{ '--spotlight': spotlight, '--magic-border': border } as React.CSSProperties}
    >
      {/* Border glow: a gradient behind the card, revealed through a 1px gap */}
      <div aria-hidden className="magic-card-border pointer-events-none absolute inset-0 -z-20 rounded-[inherit]" />
      <div aria-hidden className="pointer-events-none absolute inset-px -z-10 rounded-[inherit] bg-card" />
      {/* Inner spotlight */}
      <div aria-hidden className="magic-card-spotlight pointer-events-none absolute inset-0 -z-10 rounded-[inherit]" />
      {children}
    </div>
  )
}
