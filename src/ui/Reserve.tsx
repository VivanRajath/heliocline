import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import gsap from 'gsap'
import { io } from '../lib/stage'
import { EASE, holdScroll } from '../lib/motion'
import { reducedMotion } from '../lib/env'
import { CONTACT, SITES } from '../lib/content'
import { MagneticButton } from './Magnetic'

/** Water closing over: a clip path whose leading edge swells, then settles flat. */
const wave = (p: number) => {
  const x = 100 - p * 100, b = Math.sin(p * Math.PI) * 12, pts: string[] = []
  for (let i = 0; i <= 14; i++) { const y = i / 14; pts.push(`${(x + Math.sin(y * 5.2 + p * 5) * b).toFixed(2)}% ${(y * 100).toFixed(2)}%`) }
  return `polygon(${pts.join(',')},130% 100%,130% 0%)`
}

export function Reserve({ site, onClosed }: { site: string; onClosed: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null), panel = useRef<HTMLDivElement>(null), closing = useRef(false)
  const [drafted, setDrafted] = useState(false)

  const paint = useRef({ p: 0 })
  const run = useCallback((to: number, done?: () => void) => {
    const s = paint.current, draw = () => { if (panel.current) panel.current.style.clipPath = s.p > 0.999 ? 'none' : wave(s.p) }
    gsap.killTweensOf([s, io])
    if (reducedMotion) { s.p = to; draw(); done?.(); return }
    gsap.to(io, { reserve: to, duration: 1.5, ease: EASE.move })
    gsap.to(s, { p: to, duration: to ? 1.25 : 0.85, ease: EASE.move, onUpdate: draw, onComplete: done })
  }, [])

  useEffect(() => {
    const d = dlg.current!; closing.current = false
    if (!d.open) d.showModal()
    holdScroll(true); run(1)
    const tw = reducedMotion ? null : gsap.fromTo(d.querySelectorAll('[data-in]'), { autoAlpha: 0, x: 46 }, { autoAlpha: 1, x: 0, duration: 1.2, stagger: 0.07, ease: EASE.enter, delay: 0.55 })
    return () => { tw?.revert(); holdScroll(false) }
  }, [run])

  const close = useCallback(() => {
    if (closing.current) return
    closing.current = true; run(0, () => { dlg.current?.close(); onClosed() })
  }, [run, onClosed])

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget), s = SITES.find((x) => x.id === f.get('site'))!
    const text = `Dive site: ${s.name} (${s.depth} m)\nGuests: ${f.get('guests')}\nPreferred month: ${f.get('month')}\nName: ${f.get('name')}\n`
    location.href = `mailto:${CONTACT}?subject=${encodeURIComponent(`Dive request, ${s.name}`)}&body=${encodeURIComponent(text)}`
    setDrafted(true)
  }

  return (
    <dialog ref={dlg} className="sheet" aria-labelledby="reserve-title" onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (e.target === dlg.current) close() }}>
      <div ref={panel} data-lenis-prevent className="ml-auto h-full w-full overflow-y-auto overscroll-contain bg-navy md:w-[56vw] lg:w-[48vw]" style={{ clipPath: 'polygon(100% 0,100% 0,100% 100%)' }}>
        <form onSubmit={submit} className="mx-auto flex min-h-full max-w-[40rem] flex-col justify-center gap-9 px-gutter py-20">
          <button type="button" autoFocus onClick={close} className="absolute right-gutter top-6 min-h-11 font-medium text-ice hover:text-foam">Close</button>
          <h2 id="reserve-title" data-in className="title">Where should we take you?</h2>
          <fieldset data-in>
            <legend className="sr-only">Dive site</legend>
            {SITES.map((s) => (
              <label key={s.id} className="pick">
                <input type="radio" name="site" value={s.id} defaultChecked={s.id === site} />
                <span><b className="font-display text-lg font-normal tracking-[-0.02em]">{s.name}</b><em className="figures not-italic">{s.depth.toLocaleString('en-GB')} m</em></span>
              </label>
            ))}
          </fieldset>
          <div data-in className="grid gap-7 sm:grid-cols-2">
            <label className="text-sm text-ice/85">Guests<select name="guests" className="field"><option value="1">1 guest</option><option value="2">2 guests</option></select></label>
            <label className="text-sm text-ice/85">Preferred month<select name="month" className="field">{['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m) => <option key={m}>{m}</option>)}</select></label>
            <label className="text-sm text-ice/85 sm:col-span-2">Your name<input name="name" required autoComplete="name" className="field" /></label>
          </div>
          <div data-in className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <MagneticButton type="submit" className="btn-solid">Write the request</MagneticButton>
            <p role="status" className="max-w-[19em] text-sm text-ice/85">{drafted ? 'The draft is in your email app. Send it from there to complete the request.' : 'This opens a draft in your email app.'}</p>
          </div>
        </form>
      </div>
    </dialog>
  )
}
