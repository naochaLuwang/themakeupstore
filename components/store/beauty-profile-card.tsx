"use client"

import { useState } from "react"
import { SlidersHorizontal, Edit3, Check, Loader2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
    BEAUTY_CONCERNS,
    SKIN_TONES,
    SKIN_TYPES,
    type BeautyProfileData,
} from "@/lib/beauty-profile"
import { updateBeautyProfile } from "@/app/actions/beauty-profile"

export function BeautyProfileCard({
    initialProfile,
    variant = "card",
}: {
    initialProfile?: BeautyProfileData | null
    variant?: "card" | "compact"
}) {
    const [saved, setSaved] = useState<BeautyProfileData>(() => ({
        skinType: initialProfile?.skinType ?? null,
        skinTone: initialProfile?.skinTone ?? null,
        skinConcerns: initialProfile?.skinConcerns ?? [],
    }))
    const [open, setOpen] = useState(false)
    const [draft, setDraft] = useState<BeautyProfileData>(saved)
    const [saving, setSaving] = useState(false)
    const [profileNotice, setProfileNotice] = useState<{ type: "error" | "info"; text: string } | null>(null)
    const [justSaved, setJustSaved] = useState(false)

    const toggleConcern = (concern: string) => {
        setProfileNotice(null)
        setDraft((prev) => {
            const exists = prev.skinConcerns.includes(concern)
            if (exists) {
                return { ...prev, skinConcerns: prev.skinConcerns.filter((c) => c !== concern) }
            }
            if (prev.skinConcerns.length >= 5) {
                setProfileNotice({ type: "info", text: "You can select up to 5 beauty concerns." })
                return prev
            }
            return { ...prev, skinConcerns: [...prev.skinConcerns, concern] }
        })
    }

    const handleSave = async () => {
        setProfileNotice(null)
        setSaving(true)
        try {
            const res = await updateBeautyProfile(draft)
            if (!res.ok) {
                setProfileNotice({ type: "error", text: res.error })
                return
            }
            setSaved(res.profile)
            setOpen(false)
            setJustSaved(true)
            setTimeout(() => setJustSaved(false), 2500)
        } finally {
            setSaving(false)
        }
    }

    const hasProfile = Boolean(saved.skinType || saved.skinTone || saved.skinConcerns.length > 0)

    return (
        <>
            <div className={variant === "compact" ? "min-w-0 overflow-hidden rounded-xl border border-stone-200 bg-white p-4 shadow-sm space-y-3" : "min-w-0 overflow-hidden rounded-2xl border border-stone-200 bg-white p-5 shadow-sm space-y-3"}>
                <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-stone-100 text-slate-700 flex items-center justify-center shrink-0">
                            <SlidersHorizontal className="w-4 h-4 stroke-[1.5]" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-slate-900">Beauty Profile</h3>
                            <p className="truncate text-[11px] text-slate-500">Skin type, tone &amp; concern preferences</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            setDraft(saved)
                            setOpen(true)
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400 hover:text-slate-900 transition-colors"
                    >
                        <Edit3 className="w-3.5 h-3.5" />
                        {justSaved ? "Saved ✓" : hasProfile ? "Edit" : "Set Up"}
                    </button>
                </div>

                {hasProfile ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {saved.skinType && (
                            <span className="rounded-md bg-[#FDFBF7] border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-slate-800">
                                {saved.skinType} skin
                            </span>
                        )}
                        {saved.skinTone && (
                            <span className="rounded-md bg-[#FDFBF7] border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-slate-800">
                                {saved.skinTone}
                            </span>
                        )}
                        {saved.skinConcerns.map((concern) => (
                            <span key={concern} className="rounded-md bg-stone-100/80 border border-stone-200/70 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                                {concern}
                            </span>
                        ))}
                    </div>
                ) : (
                    <p className="text-xs text-slate-500">
                        Save your skin type, tone, and concerns for tailored product notes while browsing.
                    </p>
                )}
            </div>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-md rounded-2xl p-5 sm:p-6">
                    <DialogHeader>
                        <DialogTitle className="text-base font-semibold text-slate-900">
                            Customize Beauty Profile
                        </DialogTitle>
                        <DialogDescription className="text-xs text-slate-500">
                            Used to surface relevant skincare and finish notes on product pages.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-5 max-h-[65dvh] overflow-y-auto pr-1">
                        <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 mb-2">Skin Type</p>
                            <div className="flex flex-wrap gap-2">
                                {SKIN_TYPES.map((type) => {
                                    const active = draft.skinType === type
                                    return (
                                        <button
                                            key={type}
                                            type="button"
                                            onClick={() => setDraft((prev) => ({ ...prev, skinType: active ? null : type }))}
                                            className={`rounded-md px-3 py-1.5 text-xs font-medium border transition-colors ${
                                                active
                                                    ? "border-slate-900 bg-slate-900 text-white"
                                                    : "border-stone-200 bg-white text-slate-700 hover:bg-stone-50"
                                            }`}
                                        >
                                            {type}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 mb-2">Skin Tone &amp; Undertone</p>
                            <div className="flex flex-wrap gap-2">
                                {SKIN_TONES.map((tone) => {
                                    const active = draft.skinTone === tone
                                    return (
                                        <button
                                            key={tone}
                                            type="button"
                                            onClick={() => setDraft((prev) => ({ ...prev, skinTone: active ? null : tone }))}
                                            className={`rounded-md px-3 py-1.5 text-xs font-medium border transition-colors ${
                                                active
                                                    ? "border-slate-900 bg-slate-900 text-white"
                                                    : "border-stone-200 bg-white text-slate-700 hover:bg-stone-50"
                                            }`}
                                        >
                                            {tone}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 mb-2">Primary Concerns (up to 5)</p>
                            <div className="flex flex-wrap gap-2">
                                {BEAUTY_CONCERNS.map((concern) => {
                                    const active = draft.skinConcerns.includes(concern)
                                    return (
                                        <button
                                            key={concern}
                                            type="button"
                                            onClick={() => toggleConcern(concern)}
                                            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium border transition-colors ${
                                                active
                                                    ? "border-slate-900 bg-slate-900 text-white"
                                                    : "border-stone-200 bg-white text-slate-700 hover:bg-stone-50"
                                            }`}
                                        >
                                            {active && <Check className="w-3 h-3" />}
                                            {concern}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    </div>

                    {profileNotice && (
                        <p
                            role="status"
                            className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                                profileNotice.type === "error"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : "bg-amber-50 text-amber-800 border-amber-200"
                            }`}
                        >
                            {profileNotice.text}
                        </p>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="h-10 px-4 rounded-xl border border-stone-200 text-xs font-medium text-slate-700"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            disabled={saving}
                            onClick={() => { void handleSave() }}
                            className="h-10 px-5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-black disabled:opacity-50"
                        >
                            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            Save Profile
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    )
}
