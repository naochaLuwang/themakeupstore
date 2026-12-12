'use client'

import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Search } from 'lucide-react'

function CompactMirror({ reduce }: { reduce: boolean | null }) {
  return (
    <div className="relative mx-auto aspect-[4/5] w-full max-w-[420px]" aria-hidden="true">
      <div className="absolute bottom-8 left-1/2 h-10 w-2/3 -translate-x-1/2 rounded-[50%] bg-slate-200/60 blur-xl" />

      <motion.div
        animate={reduce ? undefined : { y: [0, -7, 0] }}
        transition={reduce ? undefined : { duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute inset-x-0 bottom-12 top-0"
      >
        <div className="absolute left-1/2 top-[66%] h-[28%] w-[10%] -translate-x-1/2 rounded-b-full bg-[linear-gradient(180deg,#fc2779,#fda4af)] shadow-[0_16px_24px_-16px_rgba(252,39,121,0.8)]" />
        <div className="absolute left-1/2 top-[63%] h-5 w-[18%] -translate-x-1/2 rounded-full bg-[linear-gradient(180deg,#ffe4e6,#fc2779)] ring-1 ring-white" />

        <div className="absolute left-1/2 top-0 h-[68%] w-[72%] -translate-x-1/2 rounded-full border-[6px] border-[#fc2779] bg-white shadow-[0_30px_60px_-30px_rgba(15,23,42,0.35)]">
          <div className="relative h-full w-full overflow-hidden rounded-full border-[5px] border-white bg-[linear-gradient(145deg,#fff7f9,#fff,#fce7f3)]">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_22%,rgba(255,255,255,0.95),transparent_35%)]" />
            <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full">
              <motion.path
                d="M107 4 101 58 124 88 94 119 106 190"
                fill="none"
                stroke="rgba(148,163,184,0.45)"
                strokeWidth="1.6"
                strokeLinecap="round"
                initial={reduce ? undefined : { pathLength: 0 }}
                animate={reduce ? undefined : { pathLength: 1 }}
                transition={reduce ? undefined : { duration: 1.4, delay: 0.4, ease: 'easeInOut' }}
              />
              <motion.path
                d="M101 58 62 78M124 88 160 68M94 119 56 132"
                fill="none"
                stroke="rgba(148,163,184,0.3)"
                strokeWidth="1.1"
                strokeLinecap="round"
                initial={reduce ? undefined : { pathLength: 0 }}
                animate={reduce ? undefined : { pathLength: 1 }}
                transition={reduce ? undefined : { duration: 1.1, delay: 1, ease: 'easeInOut' }}
              />
            </svg>
            <motion.div
              animate={reduce ? undefined : { x: [-140, 210] }}
              transition={reduce ? undefined : { duration: 4, repeat: Infinity, repeatDelay: 2.4, ease: 'easeInOut' }}
              className="absolute -inset-y-12 left-0 w-10 rotate-12 bg-white/50 blur-md"
            />
            <span className="absolute inset-0 flex items-center justify-center text-6xl font-black tracking-[-0.08em] text-[#fc2779]/20">404</span>
          </div>
        </div>
      </motion.div>

      <motion.span
        animate={reduce ? undefined : { opacity: [0.2, 1, 0.2], scale: [0.85, 1.1, 0.85] }}
        transition={reduce ? undefined : { duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute right-[10%] top-[10%] h-2 w-2 rounded-full bg-[#fc2779]"
      />
    </div>
  )
}

export default function NotFound() {
  const reduce = useReducedMotion()

  return (
    <div className="min-h-[100dvh] bg-[#fcfbfa] text-slate-900">
      <div className="mx-auto flex min-h-[100dvh] max-w-6xl flex-col px-5 sm:px-8 lg:px-10">
        <header className="flex h-20 items-center justify-between border-b border-slate-200/80">
          <Link href="/" className="inline-flex items-center gap-2.5" aria-label="The Makeup Store home">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#fc2779] text-sm font-black italic text-white">M</span>
            <span className="text-[11px] font-bold tracking-[0.16em] text-slate-900">THE MAKEUP STORE</span>
          </Link>
          <Link href="/search" className="inline-flex min-h-10 items-center gap-2 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900">
            <Search className="h-4 w-4" aria-hidden="true" />
            Search
          </Link>
        </header>

        <main className="grid flex-1 items-center gap-12 py-14 md:grid-cols-[1fr_.86fr] md:py-20">
          <motion.section
            initial={reduce ? undefined : { opacity: 0, y: 16 }}
            animate={reduce ? undefined : { opacity: 1, y: 0 }}
            transition={reduce ? undefined : { duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-lg"
          >
            <p className="text-xs font-semibold tracking-[0.2em] text-slate-400">404</p>
            <h1 className="mt-5 text-5xl font-semibold leading-[1.02] tracking-[-0.055em] sm:text-6xl">
              This page isn&apos;t here.
            </h1>
            <p className="mt-5 max-w-sm text-sm leading-6 text-slate-500 sm:text-base">
              The link may be broken or the page may have moved. Let&apos;s find something else you&apos;ll love.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link href="/shop" className="group inline-flex min-h-12 items-center gap-2 rounded-full bg-slate-950 px-6 text-xs font-semibold text-white transition-colors hover:bg-[#fc2779]">
                Shop the collection
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
              <button type="button" onClick={() => window.history.back()} className="inline-flex min-h-12 items-center gap-2 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Go back
              </button>
            </div>
          </motion.section>

          <CompactMirror reduce={reduce} />
        </main>

        <footer className="flex items-center justify-between border-t border-slate-200/80 py-5 text-[10px] font-medium tracking-[0.12em] text-slate-400">
          <span>THE MAKEUP STORE WANGKHEI</span>
          <span>PAGE NOT FOUND</span>
        </footer>
      </div>
    </div>
  )
}
