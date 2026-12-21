"use client"

import { Printer } from "lucide-react"

export function PrintInvoiceButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-slate-800 print:hidden"
    >
      <Printer className="h-3.5 w-3.5" />
      Print / Save PDF
    </button>
  )
}
