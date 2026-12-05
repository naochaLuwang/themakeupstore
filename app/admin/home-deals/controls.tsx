"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"
import {
  deleteHomePromoSection,
  deleteHomePromoTile,
  toggleHomePromoSection,
  toggleHomePromoTile,
} from "@/app/actions/home-promo-grids"

export function ToggleSectionButton({ id, isActive }: { id: string; isActive: boolean }) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleToggle() {
    setLoading(true)
    const res = await toggleHomePromoSection(id, isActive)
    setLoading(false)
    if (res.success) {
      toast.success(isActive ? "Grid hidden from homepage" : "Grid enabled")
      router.refresh()
    } else {
      toast.error(res.message || "Could not update status")
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={loading}
      className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
        isActive ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
      }`}
    >
      {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : isActive ? "Active" : "Hidden"}
    </button>
  )
}

export function DeleteSectionButton({ id, title }: { id: string; title: string }) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleDelete() {
    if (!confirm(`Delete "${title}" and all its tiles?`)) return
    setLoading(true)
    const res = await deleteHomePromoSection(id)
    setLoading(false)
    if (res.success) {
      toast.success("Grid section deleted")
      router.refresh()
    } else {
      toast.error(res.message || "Could not delete section")
    }
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={loading}
      aria-label={`Delete ${title}`}
      className="rounded-lg h-9 w-9 border border-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors text-slate-500 inline-flex items-center justify-center"
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4 stroke-[1.5]" />}
    </button>
  )
}

export function ToggleTileButton({ id, isActive }: { id: string; isActive: boolean }) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleToggle() {
    setLoading(true)
    const res = await toggleHomePromoTile(id, isActive)
    setLoading(false)
    if (res.success) {
      toast.success(isActive ? "Tile hidden" : "Tile visible")
      router.refresh()
    } else {
      toast.error(res.message || "Could not update tile")
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={loading}
      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
        isActive ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
      }`}
    >
      {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : isActive ? "Active" : "Hidden"}
    </button>
  )
}

export function DeleteTileButton({ id, label }: { id: string; label: string }) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleDelete() {
    if (!confirm(`Delete tile "${label}"?`)) return
    setLoading(true)
    const res = await deleteHomePromoTile(id)
    setLoading(false)
    if (res.success) {
      toast.success("Tile deleted")
      router.refresh()
    } else {
      toast.error(res.message || "Could not delete tile")
    }
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={loading}
      aria-label={`Delete ${label}`}
      className="rounded-lg h-8 w-8 border border-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors text-slate-500 inline-flex items-center justify-center"
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5 stroke-[1.5]" />}
    </button>
  )
}
