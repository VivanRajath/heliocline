import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { CHAPTERS, S, TOTAL_VH, startOf } from '../lib/stage'
import { goTo } from '../lib/motion'
import { MagneticButton } from './Magnetic'

const nf = new Intl.NumberFormat('en-GB')

export function Header({ onReserve }: { onReserve: () => void }) {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-gutter pt-5 md:pt-7 [&>*]:pointer-events-auto">
      <button data-enter type="button" onClick={() => goTo('surface')} className="invisible flex min-h-11 items-center gap-3 font-display text-[1.2rem] font-medium tracking-[-0.03em]" aria-label="Halocline, back to the surface">
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden><circle cx="13" cy="13" r="10" stroke="currentColor" strokeWidth="1.6" /><path d="M3 13h20" stroke="var(--color-cyan)" strokeWidth="1.6" /></svg>
        Halocline
      </button>
      <nav data-enter aria-label="Main" className="invisible flex items-center gap-8">
        {(['craft', 'sites', 'floor'] as const).map((id) => (
          <button key={id} type="button" onClick={() => goTo(id)} className="group relative hidden min-h-11 overflow-hidden text-[0.9375rem] font-medium text-foam/85 transition-colors hover:text-foam lg:block">
            {CHAPTERS.find((c) => c.id === id)!.label}
            <i className="absolute inset-x-0 bottom-2 h-px origin-right scale-x-0 bg-ice transition-transform duration-600 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:origin-left group-hover:scale-x-100" />
          </button>
        ))}
        <MagneticButton className="btn-line btn-small" onClick={onReserve}>Reserve a dive</MagneticButton>
      </nav>
    </header>
  )
}

/** Live instrument and chapter navigation in one: the page's scroll bar is a depth gauge. */
export function DepthGauge() {
  const depth = useRef<HTMLSpanElement>(null), bar = useRef<HTMLSpanElement>(null), temp = useRef<HTMLSpanElement>(null)
  const root = useRef<HTMLElement>(null)
  const needle = useRef<HTMLDivElement>(null), list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    let last = -1
    const tick = () => {
      const m = Math.round(S.metres), p = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)
      if (needle.current) needle.current.style.top = `${p * 100}%`
      if (list.current) { const t = p * TOTAL_VH; let on = 0; CHAPTERS.forEach((c, i) => { if (t >= startOf(c.id) - 30) on = i }); list.current.querySelectorAll('li').forEach((li, i) => { const b = li.firstElementChild!; if ((b.getAttribute('aria-current') === 'true') !== (i === on)) b.setAttribute('aria-current', String(i === on)) }) }
      if (m === last) return
      root.current!.style.setProperty('--shade', String(Math.min(1, m / 400)))
      last = m
      depth.current!.textContent = nf.format(m)
      bar.current!.textContent = `${nf.format(Math.round(1 + m / 10))} bar`
      temp.current!.textContent = `${(2.4 + 22 * Math.exp(-m / 380)).toFixed(1)} °C`
    }
    gsap.ticker.add(tick); return () => gsap.ticker.remove(tick)
  }, [])
  return (
    <aside ref={root} aria-label="Depth and chapters" className="pointer-events-none fixed inset-y-0 right-0 z-20 flex w-full flex-col items-end justify-end px-gutter pb-5 md:pb-9 gauge-shade">
      <div data-enter className="invisible absolute right-gutter top-1/2 hidden h-[44vh] -translate-y-1/2 md:block">
        <ul ref={list} className="relative h-full w-36">
          {CHAPTERS.map((c) => (
            <li key={c.id} className="absolute right-0 -translate-y-1/2" style={{ top: `${(startOf(c.id) / TOTAL_VH) * 100}%` }}>
              <button type="button" onClick={() => goTo(c.id)} className="group pointer-events-auto flex h-8 items-center gap-3 text-sm text-foam">
                <span className="translate-x-2 opacity-0 transition duration-500 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100">{c.label}</span>
                <i className="h-px w-3 bg-ice/55 transition-all duration-500 group-hover:w-6 group-hover:bg-foam group-aria-[current=true]:w-6 group-aria-[current=true]:bg-foam" />
              </button>
            </li>
          ))}
          <div ref={needle} className="absolute -right-3 size-[5px] -translate-y-1/2 rounded-full bg-cyan" />
        </ul>
      </div>
      <p data-enter className="figures invisible relative text-right leading-none">
        <span className="font-display text-[1.7rem] font-light tracking-[-0.04em] md:text-[2.6rem]"><span ref={depth}>6</span><span className="text-ice/70"> m</span></span>
        <span className="mt-2 hidden justify-end gap-4 text-sm text-ice/80 md:flex"><span ref={bar} /><span ref={temp} /></span>
      </p>
    </aside>
  )
}
