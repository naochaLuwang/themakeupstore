'use client'

import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowUpRight, Fingerprint, Home, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react'

const entrance = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0 } }

export function ForbiddenExperience() {
  const reduce = useReducedMotion()
  const loop = (duration: number, delay = 0) =>
    reduce ? {} : { animate: { rotate: 360 }, transition: { duration, delay, ease: 'linear' as const, repeat: Infinity } }

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#fdf9fa] text-slate-950 selection:bg-pink-200">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-32 top-[-12%] h-[420px] w-[420px] rounded-full bg-pink-200/45 blur-[110px]" />
        <div className="absolute -right-24 bottom-[-16%] h-[480px] w-[480px] rounded-full bg-rose-100/70 blur-[120px]" />
        <div className="absolute left-1/2 top-1/2 h-[540px] w-[540px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-pink-100/80" />
        <div className="absolute left-1/2 top-1/2 h-[700px] w-[700px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-pink-100/50" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 select-none text-[36vw] font-black leading-none tracking-[-0.12em] text-pink-100/35">
          403
        </div>
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen max-w-7xl flex-col px-5 py-6 sm:px-8 lg:px-10">
        <header className="flex items-center justify-between">
          <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="The Makeup Store home">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#fc2779] text-sm font-black italic text-white shadow-[0_8px_24px_-8px_#fc2779] transition-transform group-hover:rotate-6">
              M
            </span>
            <span className="text-[10px] font-black uppercase tracking-[0.24em] text-slate-900">The Makeup Store</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-pink-200 bg-white/70 px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.22em] text-[#c81e66] backdrop-blur">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Private area
          </span>
        </header>

        <main className="grid flex-1 items-center gap-10 py-12 lg:grid-cols-[1.05fr_.95fr] lg:gap-16 lg:py-16">
          <motion.section initial="hidden" animate="show" transition={{ staggerChildren: 0.09 }} className="max-w-xl">
            <motion.p variants={entrance} className="inline-flex items-center gap-2 rounded-full border border-pink-200/90 bg-white/80 px-4 py-2 text-[10px] font-black uppercase tracking-[0.28em] text-[#c81e66] shadow-sm backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Error 403 · Restricted
            </motion.p>

            <motion.h1 variants={entrance} className="mt-7 text-[clamp(2.8rem,8vw,5.4rem)] font-black leading-[0.92] tracking-[-0.065em]">
              This page is
              <span className="block text-[#fc2779]">off-limits.</span>
            </motion.h1>

            <motion.p variants={entrance} className="mt-6 max-w-md text-sm leading-7 text-slate-600 sm:text-base">
              You don&apos;t have permission to view this page. If you&apos;re staff, sign in with an authorized account. Otherwise, the store is still open.
            </motion.p>

            <motion.div variants={entrance} className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/" className="group inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full bg-[#fc2779] px-6 text-xs font-black uppercase tracking-[0.18em] text-white shadow-[0_18px_35px_-18px_#fc2779] transition-all hover:-translate-y-0.5 hover:bg-[#e11d6f]">
                <Home className="h-4 w-4" aria-hidden="true" />
                Back to the store
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
              </Link>
              <Link href="/login" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-slate-200 bg-white/75 px-6 text-xs font-black uppercase tracking-[0.18em] text-slate-800 backdrop-blur transition-all hover:border-pink-300 hover:text-[#c81e66]">
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                Sign in
              </Link>
            </motion.div>

            <motion.button variants={entrance} type="button" onClick={() => window.history.back()} className="mt-6 inline-flex min-h-9 items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400 transition-colors hover:text-slate-900">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Go back
            </motion.button>
          </motion.section>

          <motion.section initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} className="relative mx-auto aspect-square w-full max-w-[340px] sm:max-w-[420px] lg:max-w-[520px]" aria-hidden="true">
            <motion.div className="absolute inset-[7%] rounded-full border border-dashed border-pink-300/60" {...loop(42)} />
            <motion.div className="absolute inset-[17%] rounded-full border border-pink-200/80" {...loop(28, 1)} />
            <motion.div className="absolute inset-[23%] rounded-full bg-[conic-gradient(from_0deg,transparent,#fc2779,#f9a8d4,transparent_55%)] opacity-30 blur-2xl" {...loop(18, 0.5)} />

            <div className="absolute inset-[28%] rounded-full bg-white/70 shadow-[0_35px_90px_-35px_rgba(252,39,121,0.55)] backdrop-blur-md" />
            <div className="absolute inset-[30%] rounded-full border border-white" />

            <motion.div
              animate={reduce ? undefined : { y: [0, -9, 0] }}
              transition={reduce ? undefined : { duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <div className="relative flex h-[39%] w-[32%] flex-col items-center justify-center">
                <svg viewBox="0 0 120 96" className="absolute -top-[25%] h-[62%] w-[74%] overflow-visible">
                  <path
                    d="M31 94V52a29 29 0 0 1 58 0v42"
                    fill="none"
                    stroke="#fc2779"
                    strokeWidth="9"
                    strokeLinecap="round"
                    className="drop-shadow-[0_0_14px_rgba(252,39,121,0.45)]"
                  />
                </svg>
                <div className="relative flex h-[72%] w-full flex-col items-center justify-center overflow-hidden rounded-[28%] bg-[linear-gradient(145deg,#111827,#3d1024_55%,#fc2779)] shadow-[0_26px_40px_-20px_rgba(15,23,42,0.8)]">
                  <div className="absolute inset-x-0 top-0 h-px bg-white/30" />
                  <motion.div className="absolute inset-x-0 h-14 bg-gradient-to-b from-transparent via-white/25 to-transparent" animate={reduce ? undefined : { y: [-60, 190] }} transition={reduce ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut', repeatDelay: 1.2 }} />
                  <motion.div animate={reduce ? undefined : { scale: [1, 1.12, 1], boxShadow: ['0 0 0 0 rgba(252,39,121,0.35)', '0 0 0 14px rgba(252,39,121,0)', '0 0 0 0 rgba(252,39,121,0)'] }} transition={reduce ? undefined : { duration: 2.4, repeat: Infinity, ease: 'easeOut' }} className="relative flex h-14 w-14 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/30">
                    <LockKeyhole className="h-6 w-6 text-white" strokeWidth={1.8} />
                  </motion.div>
                  <span className="mt-5 text-[8px] font-black uppercase tracking-[0.35em] text-pink-100/80">Locked</span>
                </div>
              </div>
            </motion.div>

            <motion.div animate={reduce ? undefined : { y: [0, -7, 0] }} transition={reduce ? undefined : { duration: 4, repeat: Infinity, ease: 'easeInOut' }} className="absolute left-[3%] top-[20%] rounded-2xl border border-pink-100 bg-white/90 px-3.5 py-3 shadow-[0_18px_35px_-24px_rgba(15,23,42,0.65)] backdrop-blur">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-pink-50 text-[#fc2779]"><Fingerprint className="h-3.5 w-3.5" /></span>
                <div>
                  <p className="text-[8px] font-black uppercase tracking-[0.2em] text-slate-400">Identity</p>
                  <p className="text-[10px] font-bold text-slate-800">Not verified</p>
                </div>
              </div>
            </motion.div>

            <motion.div animate={reduce ? undefined : { y: [0, 8, 0] }} transition={reduce ? undefined : { duration: 5.2, repeat: Infinity, ease: 'easeInOut' }} className="absolute bottom-[17%] right-[1%] rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 shadow-[0_18px_35px_-24px_rgba(15,23,42,0.5)] backdrop-blur">
              <p className="text-[8px] font-black uppercase tracking-[0.22em] text-slate-400">Clearance</p>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#fc2779]" />
                <p className="text-[10px] font-bold text-slate-800">Guest access</p>
              </div>
            </motion.div>

            <div className="absolute right-[13%] top-[8%] rounded-full border border-pink-200 bg-white/80 px-3 py-1 text-[9px] font-black tracking-[0.22em] text-[#c81e66] shadow-sm">403</div>

            <motion.span className="absolute left-[17%] bottom-[9%] h-2.5 w-2.5 rounded-full bg-[#fc2779]" animate={reduce ? undefined : { y: [0, -10, 0], opacity: [0.4, 1, 0.4] }} transition={reduce ? undefined : { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }} />
            <motion.span className="absolute right-[23%] top-[25%] h-1.5 w-1.5 rounded-full bg-rose-300" animate={reduce ? undefined : { y: [0, 12, 0], opacity: [0.35, 1, 0.35] }} transition={reduce ? undefined : { duration: 4.6, repeat: Infinity, ease: 'easeInOut' }} />
            <motion.span className="absolute left-[29%] top-[6%] h-1.5 w-1.5 rounded-full bg-pink-400" animate={reduce ? undefined : { y: [0, 8, 0], opacity: [0.3, 0.9, 0.3] }} transition={reduce ? undefined : { duration: 3.8, repeat: Infinity, ease: 'easeInOut' }} />
          </motion.section>
        </main>

        <footer className="flex flex-col gap-3 border-t border-pink-100/80 py-5 text-[9px] font-bold uppercase tracking-[0.22em] text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <span>The Makeup Store Wangkhei</span>
          <span>Error 403 · Authorized personnel only</span>
        </footer>
      </div>
    </div>
  )
}
