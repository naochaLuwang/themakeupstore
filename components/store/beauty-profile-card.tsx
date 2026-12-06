"use client"

import { useState } from "react"
import { Sparkles, Edit3, Check, Loader2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "sonner"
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

    const toggleConcern = (concern: string) => {
        setDraft((prev) => {
            const exists = prev.skinConcerns.includes(concern)
            if (exists) {
                return { ...prev, skinConcerns: prev.skinConcerns.filter((c) => c !== concern) }
            }
            if (prev.skinConcerns.length >= 5) {
                toast.info("Select up to 5 beauty concerns")
                return prev
            }
            return { ...prev, skinConcerns: [...prev.skinConcerns, concern] }
        })
    }

    const handleSave = async () => {
        setSaving(true)
        try {
            const res = await updateBeautyProfile(draft)
            if (!res.ok) {
                toast.error(res.error)
                return
            }
            setSaved(res.profile)
            setOpen(false)
            toast.success("Beauty profile saved!")
        } finally {
            setSaving(false)
        }
    }

    const hasProfile = Boolean(saved.skinType || saved.skinTone || saved.skinConcerns.length > 0)

    return (
        <>
            <div className={variant === "compact" ? "rounded-xl border border-pink-100 bg-white p-4 shadow-sm space-y-2.5" : "rounded-2xl border border-slate-100 bg-white p-5 shadow-sm space-y-3"}>
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-pink-50 text-[#fc2779] flex items-center justify-center shrink-0">
                            <Sparkles className="w-4 h-4" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-slate-900">My Beauty Profile</h3>
                            <p className="text-[11px] text-slate-400">Personalized shade &amp; skincare matches</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            setDraft(saved)
                            setOpen(true)
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors"
                    >
                        <Edit3 className="w-3.5 h-3.5" />
                        {hasProfile ? "Edit" : "Set Up"}
                    </button>
                </div>

                {hasProfile ? (
                    <div className="flex flex-wrap gap-1.5">
                        {saved.skinType && (
                            <span className="rounded-full bg-pink-50 border border-pink-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#fc2779]">
                                {saved.skinType} Skin
                            </span>
                        )}
                        {saved.skinTone && (
                            <span className="rounded-full bg-amber-50 border border-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                {saved.skinTone}
                            </span>
                        )}
                        {saved.skinConcerns.map((concern) => (
                            <span key={concern} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                                {concern}
                            </span>
                        ))}
                    </div>
                ) : (
                    <p className="text-xs text-slate-500">
                        Tell us your skin type, tone, and concerns to unlock tailored product matches while browsing.
                    </p>
                )}
            </div>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-md rounded-2xl p-5 sm:p-6">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-[#fc2779]" /> Customize Beauty Profile
                        </DialogTitle>
                        <DialogDescription className="text-xs text-slate-500">
                            Used to highlight skincare and finish matches on product pages.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-5 max-h-[65dvh] overflow-y-auto pr-1">
                        <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Skin Type</p>
                            <div className="flex flex-wrap gap-2">
                                {SKIN_TYPES.map((type) => {
                                    const active = draft.skinType === type
                                    return (
                                        <button
                                            key={type}
                                            type="button"
                                            onClick={() => setDraft((prev) => ({ ...prev, skinType: active ? null : type }))}
                                            className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors ${
                                                active
                                                    ? "border-[#fc2779] bg-[#fc2779] text-white"
                                                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                            }`}
                                        >
                                            {type}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Skin Tone &amp; Undertone</p>
                            <div className="flex flex-wrap gap-2">
                                {SKIN_TONES.map((tone) => {
                                    const active = draft.skinTone === tone
                                    return (
                                        <button
                                            key={tone}
                                            type="button"
                                            onClick={() => setDraft((prev) => ({ ...prev, skinTone: active ? null : tone }))}
                                            className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors ${
                                                active
                                                    ? "border-[#fc2779] bg-pink-50 text-[#fc2779]"
                                                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                            }`}
                                        >
                                            {tone}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Primary Concerns (up to 5)</p>
                            <div className="flex flex-wrap gap-2">
                                {BEAUTY_CONCERNS.map((concern) => {
                                    const active = draft.skinConcerns.includes(concern)
                                    return (
                                        <button
                                            key={concern}
                                            type="button"
                                            onClick={() => toggleConcern(concern)}
                                            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors ${
                                                active
                                                    ? "border-slate-900 bg-slate-900 text-white"
                                                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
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

                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            disabled={saving}
                            onClick={() => { void handleSave() }}
                            className="h-10 px-5 rounded-xl bg-[#fc2779] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#e0226b] disabled:opacity-50"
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
