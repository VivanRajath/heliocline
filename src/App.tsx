import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { detectTier } from './lib/env'
import { io } from './lib/stage'
import { choreograph, holdScroll, playEntrance, startSmoothScroll } from './lib/motion'
import { DepthGauge, Header } from './ui/Chrome'
import { Chapters } from './ui/Chapters'
import { Reserve } from './ui/Reserve'

const loadScene = () => import('./scene/Scene')
const Scene = lazy(loadScene)

/** If the GPU or an asset fails, the page still has to work. */
class SceneBoundary extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFail() }
  render() { return this.state.failed ? <Fallback /> : this.props.children }
}
const Fallback = () => <img src="/stills/poster.webp" alt="" className="h-full w-full object-cover" />

export default function App() {
  const tier = useMemo(detectTier, [])
  const story = useRef<HTMLElement>(null), page = useRef<HTMLDivElement>(null)
  const [fonts, setFonts] = useState(false)
  const [sceneReady, setReady] = useState(tier === 'none'), ready = sceneReady && fonts
  const [reserve, setReserve] = useState<string | null>(null)
  const onReady = useCallback(() => setReady(true), [])

  // fetch the 3D chunk alongside the fonts, not after them
  useEffect(() => { if (tier !== 'none') loadScene().catch(() => {}) }, [tier])
  useEffect(startSmoothScroll, [])
  // Lines are split by measuring, and the hull's name is drawn to a texture: both need the real fonts.
  useEffect(() => {
    const load = Promise.all(['300 40px "Sora Variable"', '600 40px "Sora Variable"', '500 16px "Manrope Variable"'].map((f) => document.fonts.load(f)))
    Promise.race([load, new Promise((r) => setTimeout(r, 2500))]).finally(() => setFonts(true))
  }, [])
  useLayoutEffect(() => {
    if (!fonts) return
    let undo = choreograph(story.current!), width = innerWidth, timer = 0
    const refit = () => { clearTimeout(timer); timer = window.setTimeout(() => { if (innerWidth === width) return; width = innerWidth; undo(); undo = choreograph(story.current!) }, 220) }
    addEventListener('resize', refit)
    return () => { removeEventListener('resize', refit); clearTimeout(timer); undo() }
  }, [fonts])

  useEffect(() => {
    // decode the site stills now, so the sideways section never stalls on them
    if (ready) page.current!.querySelectorAll<HTMLImageElement>('.frame img').forEach((i) => { i.decode().catch(() => {}) })
    if (ready) { const tl = playEntrance(page.current!); holdScroll(false); return () => { tl.kill() } }
    // a slow line in the loader, so waiting still feels like sinking
    holdScroll(true)
    const tw = gsap.fromTo('#loader [data-line]', { scaleY: 0 }, { scaleY: 0.92, duration: 7, ease: 'power3.out' })
    return () => { tw.kill() }
  }, [ready])

  useEffect(() => {
    const mq = matchMedia('(max-width: 767px), (max-aspect-ratio: 1/1)'), fit = () => { io.compact = mq.matches }
    const move = (e: PointerEvent) => { io.px = (e.clientX / innerWidth) * 2 - 1; io.py = -((e.clientY / innerHeight) * 2 - 1); io.pointerSeen = true }
    fit(); mq.addEventListener('change', fit)
    addEventListener('pointermove', move, { passive: true }); addEventListener('pointerdown', move, { passive: true })
    return () => { mq.removeEventListener('change', fit); removeEventListener('pointermove', move); removeEventListener('pointerdown', move) }
  }, [])

  return (
    <div ref={page}>
      <div className="scene" aria-hidden>
        {tier === 'none' ? <Fallback /> : (
          <SceneBoundary onFail={onReady}><Suspense fallback={null}>{fonts && <Scene initialTier={tier} onReady={onReady} />}</Suspense></SceneBoundary>
        )}
      </div>
      <div id="veil" className="pointer-events-none fixed inset-0 bg-midnight opacity-0" aria-hidden />
      <svg id="leader" className="pointer-events-none invisible fixed inset-0 z-10 h-full w-full opacity-0" aria-hidden>
        <line stroke="#B9E8FF" strokeOpacity=".55" strokeWidth="1" /><circle r="4" fill="#020817" stroke="#F4F8FF" strokeWidth="1.5" />
      </svg>
      <Header onReserve={() => setReserve('palau')} />
      <main ref={story} className="relative z-[5]"><Chapters onReserve={(s) => setReserve(s ?? 'palau')} /></main>
      <DepthGauge />
      {reserve && <Reserve site={reserve} onClosed={() => setReserve(null)} />}
      <div id="loader" className="fixed inset-0 z-50 grid place-items-center bg-midnight" role="status">
        <div data-load className="flex flex-col items-center gap-7">
          <span className="block h-[22vh] w-px bg-ice/15"><i data-line className="block h-full w-px origin-top scale-y-0 bg-ice" /></span>
          <span className="text-ice/85">Filling the ballast tanks</span>
        </div>
      </div>
    </div>
  )
}
