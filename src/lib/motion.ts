import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import Lenis from 'lenis'
import { BEATS, CHAPTERS, KEYS, REST_POSE, S, TOTAL_VH, io, startOf, type ChapterId } from './stage'
import { reducedMotion } from './env'

gsap.registerPlugin(ScrollTrigger, SplitText)
ScrollTrigger.config({ ignoreMobileResize: true })

/** One family of curves for the whole site. */
export const EASE = { enter: 'expo.out', leave: 'power2.in', move: 'power3.inOut' }

const INITIAL = { ...S }
let lenis: Lenis | null = null

export function startSmoothScroll() {
  if (reducedMotion) return () => {}
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, anchors: false })
  lenis.on('scroll', ScrollTrigger.update)
  const tick = (t: number) => lenis?.raf(t * 1000)
  gsap.ticker.add(tick); gsap.ticker.lagSmoothing(0)
  return () => { gsap.ticker.remove(tick); lenis?.destroy(); lenis = null }
}
export const holdScroll = (hold: boolean) => {
  if (lenis) { if (hold) lenis.stop(); else lenis.start() }
  else document.documentElement.style.overflow = hold ? 'hidden' : ''
}

/** vh into a chapter where jumping there lands on something to see. */
const LANDING: Record<ChapterId, number> = { surface: 0, twilight: 60, craft: 45, sites: 20, floor: 105, return: 140 }
export function goTo(id: ChapterId) {
  const y = ((startOf(id) + LANDING[id]) / TOTAL_VH) * (document.documentElement.scrollHeight - innerHeight)
  if (lenis) lenis.scrollTo(y, { duration: 3.2, easing: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2) })
  else scrollTo(0, y)
}

/** Build every scroll-bound sequence. Returns a cleanup. */
export function choreograph(root: HTMLElement) {
  const q = gsap.utils.selector(root)
  const splits: SplitText[] = []
  // these live outside `root`, beyond the context's selector scope
  const leader = document.querySelector('#leader'), veil = document.querySelector('#veil')
  const ctx = gsap.context(() => {
    /* --- the world --- */
    const world = gsap.timeline({ paused: reducedMotion, defaults: { ease: 'none' } })
    let prev = 0
    for (const [id, at, pose, ease = 'none'] of KEYS) {
      const t = startOf(id) + at
      world.to(S, { ...pose, duration: t - prev, ease }, prev); prev = t
    }
    const span = { trigger: root, start: 'top top', end: 'bottom bottom' }
    if (reducedMotion) {
      // no camera travel: hold one composed frame per chapter and dip between them
      let now = ''
      ScrollTrigger.create({ ...span, onUpdate: (s) => {
        const t = s.progress * TOTAL_VH; let id: ChapterId = 'surface'
        for (const c of CHAPTERS) if (t >= startOf(c.id) - 40) id = c.id
        if (id === now) return
        const first = !now; now = id
        const cut = () => { world.time(startOf(id) + REST_POSE[id]); if (id === 'craft') S.explode = 0 }
        if (first) cut()
        else gsap.timeline().to(veil, { opacity: 1, duration: 0.25, overwrite: true }).add(cut).to(veil, { opacity: 0, duration: 0.5 })
      } })
    } else ScrollTrigger.create({ ...span, scrub: true, animation: world })

    /* --- copy: each statement owns a window of its chapter --- */
    const chapterOf = (el: Element) => el.closest<HTMLElement>('[data-chapter]')!
    const vh = (n: number) => () => `top+=${(n / 100) * innerHeight} top`
    for (const el of q<HTMLElement>('[data-window]')) {
      const [a, b] = el.dataset.window!.split(',').map(Number), stay = b >= 999
      const heads = el.querySelectorAll('[data-split]'), rest = el.querySelectorAll('[data-rise]')
      const tl = gsap.timeline({ defaults: { ease: 'none' } })
      if (reducedMotion) {
        tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 12 }, 0); if (!stay) tl.to(el, { autoAlpha: 0, duration: 12 }, b - a - 12)
      } else {
        const sp = SplitText.create(heads, { type: 'lines', mask: 'lines', linesClass: 'line' }); splits.push(sp)
        sp.masks.forEach((m) => m.classList.add('line-mask'))
        tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 2 }, 0)
          .fromTo(sp.lines, { yPercent: 112 }, { yPercent: 0, duration: 24, stagger: 5, ease: 'power3.out' }, 0)
          .fromTo(rest, { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 20, stagger: 5, ease: 'power2.out' }, 10)
        if (!stay) tl.to(sp.lines, { yPercent: -112, duration: 18, stagger: 3, ease: 'power2.in' }, b - a - 24)
          .to(rest, { autoAlpha: 0, y: -18, duration: 14, ease: 'power1.in' }, b - a - 22).set(el, { autoAlpha: 0 }, b - a)
      }
      ScrollTrigger.create({ trigger: chapterOf(el), start: vh(a), end: stay ? 'bottom bottom' : vh(b), scrub: true, animation: tl, invalidateOnRefresh: true })
    }

    /* --- hero leaves upward at three speeds --- */
    const hero = q('[data-chapter="surface"]')[0]
    if (!reducedMotion) gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: hero, start: 'top top', end: () => `+=${innerHeight * 0.8}`, scrub: true } })
      .to(q('[data-hero="head"]'), { yPercent: -46, autoAlpha: 0, duration: 1 }, 0)
      .to(q('[data-hero="shade"]'), { autoAlpha: 0, duration: 1 }, 0)
      .to(q('[data-hero="copy"]'), { yPercent: -120, autoAlpha: 0, duration: 0.8 }, 0)

    /* --- craft captions switch the leader line on and off --- */
    const craft = q('[data-chapter="craft"]')[0]
    BEATS.forEach(([a, b], i) => ScrollTrigger.create({
      trigger: craft, start: vh(a + 18), end: vh(b - 16),
      onToggle: (s) => { if (s.isActive) io.beat = i; gsap.to(leader, { autoAlpha: s.isActive ? 1 : 0, duration: 0.45, overwrite: true }) },
    }))

    /* --- dive sites travel sideways --- */
    const sites = q('[data-chapter="sites"]')[0], rail = q<HTMLElement>('[data-rail]')[0]
    const travel = gsap.fromTo(rail, { x: () => innerWidth * 0.12 }, {
      x: () => -(rail.scrollWidth - innerWidth), ease: 'none',
      scrollTrigger: { trigger: sites, start: 'top top', end: 'bottom bottom', scrub: true, invalidateOnRefresh: true },
    })
    gsap.fromTo(rail, { autoAlpha: 0 }, { autoAlpha: 1, ease: 'none', scrollTrigger: { trigger: sites, start: 'top 55%', end: 'top 5%', scrub: true } })
    for (const card of q<HTMLElement>('[data-site]')) {
      const frame = card.querySelector('.frame'), img = card.querySelector('img'), text = card.querySelector('[data-site-copy]')
      const st = { trigger: card, containerAnimation: travel }
      if (!reducedMotion) {
        gsap.fromTo(frame, { clipPath: 'inset(14% 62% 14% 0% round 3px)' }, { clipPath: 'inset(0% 0% 0% 0% round 3px)', ease: 'power2.out', scrollTrigger: { ...st, start: 'left 100%', end: 'left 52%', scrub: true } })
        gsap.fromTo(img, { xPercent: 6 }, { xPercent: -6, ease: 'none', scrollTrigger: { ...st, start: 'left right', end: 'right left', scrub: true } })
        gsap.fromTo(text, { x: () => innerWidth * 0.07 }, { x: 0, ease: 'none', scrollTrigger: { ...st, start: 'left right', end: 'left 30%', scrub: true } })
      }
    }
  }, root)
  return () => { ctx.revert(); splits.forEach((s) => s.revert()); Object.assign(S, INITIAL) }
}

/** Curtain up: the camera falls from the surface to the craft while the headline sets itself. */
export function playEntrance(root: HTMLElement) {
  const q = gsap.utils.selector(root)
  if (reducedMotion) { io.intro = 1; gsap.set(q('[data-enter], [data-hero]'), { visibility: 'visible' }); return gsap.to('#loader', { autoAlpha: 0, duration: 0.4 }) }
  const split = SplitText.create(q('[data-hero="head"]'), { type: 'lines', mask: 'lines' })
  split.masks.forEach((m) => m.classList.add('line-mask'))
  // Someone who reloads halfway down should land in the scene, not in the intro.
  const deep = scrollY > innerHeight * 0.5
  const tl = gsap.timeline()
    .to('#loader [data-load]', { autoAlpha: 0, y: -14, duration: 0.5, ease: EASE.leave })
    .to('#loader', { autoAlpha: 0, duration: 1.5, ease: 'power2.inOut' }, 0.35)
    .to(io, { intro: 1, duration: deep ? 0.01 : 4.2, ease: 'power3.inOut' }, 0.2)
    .set(q('[data-hero="head"]'), { visibility: 'visible' }, 0)
    .fromTo(split.lines, { yPercent: 115 }, { yPercent: 0, duration: 1.7, stagger: 0.14, ease: EASE.enter }, 2.5)
    .fromTo(q('[data-enter]'), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 1.3, stagger: 0.09, ease: EASE.enter }, 3.0)
    .add(() => split.revert())
  if (deep) tl.timeScale(3)
  return tl
}
