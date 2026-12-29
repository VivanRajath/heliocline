import type { ReactNode, PointerEvent as PE } from 'react'
import gsap from 'gsap'
import { BEATS, CHAPTERS, type ChapterId } from '../lib/stage'
import { BEAT_COPY, SITES, SPECS } from '../lib/content'
import { goTo } from '../lib/motion'
import { coarsePointer, reducedMotion } from '../lib/env'
import { MagneticButton } from './Magnetic'

function Chapter({ id, children, className = '' }: { id: ChapterId; children: ReactNode; className?: string }) {
  const c = CHAPTERS.find((x) => x.id === id)!
  return <section data-chapter={id} aria-label={c.label} style={{ height: `${c.vh}vh` }} className="relative"><div className={`stage ${className}`}>{children}</div></section>
}

const tilt = (e: PE<HTMLElement>) => {
  if (coarsePointer || reducedMotion) return
  const el = e.currentTarget, r = el.getBoundingClientRect()
  gsap.to(el, { rotateY: ((e.clientX - r.left) / r.width - 0.5) * 7, rotateX: -((e.clientY - r.top) / r.height - 0.5) * 6, transformPerspective: 1100, duration: 0.9, ease: 'power3.out', overwrite: 'auto' })
}
const untilt = (e: PE<HTMLElement>) => gsap.to(e.currentTarget, { rotateY: 0, rotateX: 0, duration: 1.2, ease: 'power3.out', overwrite: 'auto' })

export function Chapters({ onReserve }: { onReserve: (site?: string) => void }) {
  return (
    <>
      <Chapter id="surface">
        <div data-hero="shade" className="absolute inset-0 bg-gradient-to-tr from-midnight/65 via-midnight/5 via-50% to-transparent" aria-hidden />
        <div className="absolute inset-x-0 bottom-0 px-gutter pb-20 wide:pb-[7vh]">
          <h1 data-hero="head" className="headline invisible max-w-[8.6em]">Go where the light stops</h1>
          <div data-hero="copy" className="mt-7 flex flex-col gap-7 wide:mt-9 wide:flex-row wide:items-center wide:gap-12">
            <p data-enter className="prose-sea invisible !max-w-[21em] !text-foam/90">Halocline One carries three people to 4,000 metres inside a single sphere of glass.</p>
            <div data-enter className="invisible flex flex-wrap gap-3">
              <MagneticButton className="btn-solid" onClick={() => goTo('craft')}>Start the descent</MagneticButton>
            </div>
          </div>
        </div>
      </Chapter>

      <Chapter id="twilight">
        <div data-window="15,114" className="shade-left invisible absolute inset-0 flex flex-col justify-end px-gutter pb-28 wide:justify-center wide:pb-0">
          <h2 data-split className="title relative max-w-[9.5em]">At 200 metres, one percent of the sunlight is left</h2>
          <p data-rise className="prose-sea relative mt-6">Nothing grows by the sun past here. The lamps come on, and they stay on.</p>
        </div>
        <div data-window="130,204" className="invisible absolute inset-0 flex flex-col justify-end px-gutter pb-28 wide:items-end wide:justify-center wide:pb-0 wide:pr-[17vw]">
          <div className="wide:w-[27rem]">
            <h2 data-split className="title relative">So the animals make their own</h2>
            <p data-rise className="prose-sea relative mt-6">About three in four of the creatures you pass on the way down can glow.</p>
          </div>
        </div>
      </Chapter>

      <Chapter id="craft">
        <h2 className="sr-only">The craft</h2>
        {BEAT_COPY.map((b, i) => (
          <div key={b.title} data-beat={i} data-window={BEATS[i].join()} className="shade-left invisible absolute inset-0 flex flex-col justify-end px-gutter pb-28 wide:justify-center wide:pb-0">
            <div className="relative wide:w-[25rem] lg:w-[29rem]">
              <h3 data-split data-leader className="title !text-[clamp(1.9rem,3.5vw,3.6rem)]">{b.title}</h3>
              <p data-rise className="prose-sea mt-5">{b.body}</p>
            </div>
          </div>
        ))}
      </Chapter>

      <Chapter id="sites">
        <div data-rail className="flex h-full w-max items-stretch gap-[9vw] pb-[9vh] pl-gutter pr-[16vw] wide:gap-[7vw]">
          <div className="flex w-[78vw] shrink-0 flex-col justify-center wide:w-[38vw]">
            <h2 className="headline">Four places worth the trip</h2>
            <p className="prose-sea mt-7">Each expedition has its own ship, season and depth. All of them start with the same slow slide into blue.</p>
          </div>
          {SITES.map((s, i) => (
            <article key={s.id} data-site className={`flex shrink-0 flex-col justify-center ${['w-[80vw] wide:w-[50vw]', 'w-[72vw] wide:w-[27vw]', 'w-[80vw] wide:w-[46vw]', 'w-[76vw] wide:w-[32vw]'][i]} ${['', 'wide:pt-[4vh]', 'wide:pb-[7vh]', 'wide:pt-[2vh]'][i]}`}>
              <button type="button" onClick={() => onReserve(s.id)} onPointerMove={tilt} onPointerLeave={untilt} aria-label={`Reserve a dive at ${s.name}`}
                className={`frame block w-full ${['h-[40vh] wide:h-[52vh]', 'h-[46vh] wide:h-[50vh]', 'h-[38vh] wide:h-[50vh]', 'h-[44vh] wide:h-[52vh]'][i]}`}>
                <img src={s.img} alt={s.alt} decoding="async" fetchPriority="low" width={1600} height={1000} />
              </button>
              <div data-site-copy className="relative z-10 -mt-7 pl-5 wide:-mt-9 wide:pl-8">
                <h3 className="title !text-[clamp(1.9rem,3.5vw,3.6rem)]">{s.name}</h3>
                <p className="prose-sea mt-3">{s.body}</p>
                <p className="figures mt-3 flex gap-6 whitespace-nowrap text-[0.9375rem] font-semibold text-foam"><span>{s.depth.toLocaleString('en-GB')} m</span><span>{s.season}</span></p>
              </div>
            </article>
          ))}
        </div>
      </Chapter>

      <Chapter id="floor">
        <div data-window="85,215" className="invisible pointer-events-none absolute inset-0 flex flex-col justify-end px-gutter pb-28 wide:pb-[8vh]">
          <h2 data-split className="title max-w-[10em]">Nothing down here has ever seen daylight</h2>
          <p data-rise className="prose-sea mt-5">{coarsePointer ? 'Touch the sea floor to steer the searchlight.' : 'Move your pointer to steer the searchlight.'}</p>
        </div>
      </Chapter>

      <Chapter id="return">
        <div data-window="92,999" className="invisible absolute inset-0 flex flex-col justify-end px-gutter pb-24 wide:pb-[7vh]">
          <div className="absolute inset-0 bg-gradient-to-t from-midnight/75 via-midnight/10 to-transparent" aria-hidden />
          <h2 data-split className="headline relative max-w-[7.5em]">Then the blue comes back</h2>
          <div data-rise className="relative mt-8 flex flex-col gap-8 wide:mt-10 wide:flex-row wide:items-end wide:gap-14 wide:pr-[14vw]">
            <MagneticButton className="btn-solid self-start" onClick={() => onReserve()}>Reserve a dive</MagneticButton>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-4 text-[0.9375rem] leading-snug lg:grid-cols-4">
              {SPECS.map(([k, v]) => <div key={k}><dt className="text-ice/80">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
            </dl>
          </div>
          <p data-rise className="relative mt-7 text-sm text-ice/75">Halocline One is a concept vessel. Rock scans by Poly Haven, CC0.</p>
        </div>
      </Chapter>
    </>
  )
}
