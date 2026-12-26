import { useEffect, useRef } from 'react'
import createGlobe, { type COBEOptions } from 'cobe'
import { useMotionValue, useSpring } from 'motion/react'
import { cn } from '@/lib/utils'

/**
 * Magic UI-style globe on cobe v2 (which has no onRender callback: we drive it with our own frame loop).
 * Drag to spin; still for reduced-motion users.
 */
export function Globe({
  className,
  config,
  autoRotate = true,
}: {
  className?: string
  config: Omit<COBEOptions, 'width' | 'height'>
  autoRotate?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragFrom = useRef<number | null>(null)
  const r = useMotionValue(0)
  const rs = useSpring(r, { mass: 1, damping: 30, stiffness: 100 })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let width = canvas.offsetWidth
    const onResize = () => (width = canvas.offsetWidth)
    window.addEventListener('resize', onResize)

    const globe = createGlobe(canvas, { ...config, width: width * 2, height: width * 2 })
    let phi = config.phi
    let raf = 0
    const frame = () => {
      if (autoRotate && dragFrom.current === null) phi += 0.0035
      globe.update({ phi: phi + rs.get(), width: width * 2, height: width * 2 })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    const fade = setTimeout(() => canvas && (canvas.style.opacity = '1'), 60)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(fade)
      globe.destroy()
      window.removeEventListener('resize', onResize)
    }
  }, [config, autoRotate, rs])

  return (
    <div className={cn('relative mx-auto aspect-square w-full max-w-[600px]', className)}>
      <canvas
        ref={canvasRef}
        className="size-full cursor-grab opacity-0 transition-opacity duration-1000 [contain:layout_paint_size]"
        onPointerDown={(e) => (dragFrom.current = e.clientX)}
        onPointerUp={() => (dragFrom.current = null)}
        onPointerOut={() => (dragFrom.current = null)}
        onPointerMove={(e) => {
          if (dragFrom.current === null) return
          r.set(r.get() + (e.clientX - dragFrom.current) / 1400)
          dragFrom.current = e.clientX
        }}
      />
    </div>
  )
}
