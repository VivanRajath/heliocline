import { useEffect, useRef, type ButtonHTMLAttributes } from 'react'
import gsap from 'gsap'
import { coarsePointer, reducedMotion } from '../lib/env'

/** A button that leans toward the pointer. The label travels further than the shell, which gives it thickness. */
export function MagneticButton({ children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const ref = useRef<HTMLButtonElement>(null), label = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (coarsePointer || reducedMotion) return
    const el = ref.current!, o = { duration: 0.7, ease: 'power3.out' }
    const x = gsap.quickTo(el, 'x', o), y = gsap.quickTo(el, 'y', o), lx = gsap.quickTo(label.current, 'x', o), ly = gsap.quickTo(label.current, 'y', o)
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2
      x(dx * 0.22); y(dy * 0.3); lx(dx * 0.1); ly(dy * 0.14)
    }
    const leave = () => { x(0); y(0); lx(0); ly(0) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); gsap.killTweensOf([el, label.current]) }
  }, [])
  return <button ref={ref} type="button" className={`btn ${className}`} {...rest}><span ref={label}>{children}</span></button>
}
