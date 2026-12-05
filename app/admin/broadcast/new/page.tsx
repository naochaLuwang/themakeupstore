"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import {
    ArrowLeft,
    Send,
    Link2,
    Smartphone,
    Users,
    Radio,
    Loader2,
    CheckCircle2,
    XCircle,
    Info,
    Sparkles,
    Upload,
    Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { createClient } from "@/utils/supabase/client"
import { BROADCAST_SEGMENTS, type BroadcastSegmentId } from "@/lib/broadcast-segments"
import { removeBroadcastBanner, uploadBroadcastBanner } from "@/app/actions/broadcast-media"

export default function NewBroadcastPage() {
    const supabase = createClient()
    const [form, setForm] = useState({ title: "", body: "", url: "", imageUrl: "" })
    const [targetUserIds, setTargetUserIds] = useState<string[]>([])
    const [targetMode, setTargetMode] = useState<"all" | "segment" | "users">("all")
    const [selectedSegment, setSelectedSegment] = useState<BroadcastSegmentId>("vip_tier")
    const [segmentCounts, setSegmentCounts] = useState<Record<string, number>>({})
    const [loading, setLoading] = useState(false)
    const [uploadingBanner, setUploadingBanner] = useState(false)
    const [status, setStatus] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null)
    const [stats, setStats] = useState({ devices: 0, users: 0 })
    const [devices, setDevices] = useState<Array<{ user_id: string; profiles?: { full_name: string | null } }>>([])

    const userOptions = useMemo(() => {
        const map = new Map<string, { user_id: string; full_name: string }>()
        for (const d of devices) {
            if (!d.user_id) continue
            if (!map.has(d.user_id)) {
                map.set(d.user_id, { user_id: d.user_id, full_name: d.profiles?.full_name || "Unknown user" })
            }
        }
        return [...map.values()].sort((a, b) => a.full_name.localeCompare(b.full_name))
    }, [devices])

    const loadRecipients = async () => {
        try {
            const [subRes, segRes] = await Promise.all([
                supabase.from("push_subscriptions").select("user_id"),
                fetch("/api/admin/broadcast/segments").then((r) => (r.ok ? r.json() : null)).catch(() => null),
            ])
            const rows = (subRes.data || []) as Array<{ user_id: string }>
            const ids = [...new Set(rows.map((d) => d.user_id).filter(Boolean))]
            const { data: profiles } = ids.length
                ? await supabase.from("profiles").select("id, full_name").in("id", ids)
                : { data: [] }
            const names = new Map(((profiles || []) as Array<{ id: string; full_name: string | null }>).map((p) => [p.id, p]))
            setStats({ devices: rows.length, users: ids.length })
            setDevices(rows.map((d) => ({ user_id: d.user_id, profiles: names.get(d.user_id) })))
            if (segRes?.success) {
                setSegmentCounts(segRes.counts || {})
            }
        } catch (err) {
            console.error("Broadcast recipient lookup failed:", err)
        }
    }

    useEffect(() => {
        loadRecipients()
    }, [])

    const setMsg = (type: "success" | "error" | "info", text: string) => setStatus({ type, text })

    const sendBroadcast = async () => {
        if (!form.title || !form.body) return
        setLoading(true)
        setMsg("info", "Synchronizing with FCM push servers...")
        try {
            const res = await fetch("/api/admin/broadcast", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...form,
                    targetUserIds: targetMode === "users" ? targetUserIds : [],
                    segment: targetMode === "segment" ? selectedSegment : null,
                }),
            })
            const data = await res.json()
            if (data.success) {
                if (data.totalDevices === 0 && !data.userCount) setMsg("info", data.details || "No FCM devices found")
                else if (data.targeted) setMsg("success", `Saved to ${data.userCount} inbox(es) and pushed to ${data.totalDevices} device(s)${data.failedDevices ? ` · ${data.failedDevices} failed` : ""}`)
                else setMsg("success", `Firebase accepted the broadcast for ${data.totalDevices} device${data.totalDevices === 1 ? "" : "s"}${data.failedDevices ? ` · ${data.failedDevices} failed` : ""}`)
                setForm({ title: "", body: "", url: "", imageUrl: "" })
                setTargetUserIds([])
                loadRecipients()
            } else {
                setMsg("error", data.error || "Broadcast failed.")
            }
        } catch {
            setMsg("error", "Dispatch failed.")
        } finally {
            setLoading(false)
        }
    }

    const sendTestRequest = async (endpoint: "/api/admin/broadcast/test" | "/api/admin/broadcast/test-topic", infoMsg: string) => {
        if (!form.title || !form.body) return
        setLoading(true)
        setMsg("info", infoMsg)
        try {
            const res = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(form),
            })
            const data = await res.json()
            if (data.success) {
                setMsg("success", data.message || `Sent to ${data.sent} device(s)`)
            } else {
                setMsg("error", data.error || "Test failed.")
            }
        } catch {
            setMsg("error", "Test failed.")
        } finally {
            setLoading(false)
        }
    }

    const handleBannerUpload = async (file: File | undefined) => {
        if (!file || uploadingBanner) return
        setUploadingBanner(true)
        try {
            const fd = new FormData()
            fd.set("file", file)
            const res = await uploadBroadcastBanner(fd)
            if (!res.ok) {
                toast.error(res.error)
                return
            }
            if (form.imageUrl) {
                void removeBroadcastBanner(form.imageUrl).catch(() => {})
            }
            setForm((prev) => ({ ...prev, imageUrl: res.url }))
            toast.success("Banner image uploaded")
        } catch {
            toast.error("Failed to upload banner image")
        } finally {
            setUploadingBanner(false)
        }
    }

    const handleBannerRemove = async () => {
        const prevUrl = form.imageUrl
        setForm((prev) => ({ ...prev, imageUrl: "" }))
        if (prevUrl) {
            await removeBroadcastBanner(prevUrl).catch(() => {})
        }
    }

    const fieldClass = "w-full h-11 px-4 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-pink-100 focus:border-pink-300 focus:bg-white transition-all"

    return (
        <div className="space-y-6">
            {/* HEADER */}
            <div className="flex items-center gap-4">
                <Link
                    href="/admin/broadcast"
                    aria-label="Back to broadcast overview"
                    className="rounded-xl h-10 w-10 border border-slate-200 bg-white inline-flex items-center justify-center shrink-0 hover:bg-slate-50 transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 text-slate-600" />
                </Link>
                <div className="space-y-1">
                    <h1 className="text-slate-900 text-2xl font-black tracking-tight">New Broadcast</h1>
                    <p className="text-sm text-slate-500">Compose an FCM push notification and customer inbox message.</p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* COMPOSER */}
                <div className="lg:col-span-7 rounded-2xl border bg-white p-6 md:p-8 shadow-sm space-y-6">
                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-500 tracking-normal">Title</label>
                        <input
                            className={fieldClass}
                            value={form.title}
                            onChange={(e) => setForm({ ...form, title: e.target.value })}
                            placeholder="Summer Sale is Live"
                        />
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-500 tracking-normal">Message Body</label>
                        <textarea
                            className={`${fieldClass} h-28 resize-none pt-3`}
                            value={form.body}
                            onChange={(e) => setForm({ ...form, body: e.target.value })}
                            placeholder="Get 20% off all collections starting now..."
                        />
                    </div>

                    <div className="space-y-4">
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-slate-500 tracking-normal">Redirect Link</label>
                            <div className="relative">
                                <Link2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 stroke-[1.5]" />
                                <input
                                    className={`${fieldClass} pl-10`}
                                    value={form.url}
                                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                                    placeholder="/shop"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-slate-500 tracking-normal">Banner Image (Optional)</label>
                            {form.imageUrl ? (
                                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                                    <img
                                        src={form.imageUrl}
                                        alt="Uploaded banner"
                                        className="w-16 h-12 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                                    />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-slate-800 truncate">Stored in Supabase Storage</p>
                                        <p className="text-[11px] text-slate-500 truncate">Ready for push &amp; customer inbox</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleBannerRemove}
                                        className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 inline-flex items-center gap-1.5 transition-colors shrink-0"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        Remove
                                    </button>
                                </div>
                            ) : (
                                <label className={`flex items-center justify-center gap-2.5 h-14 px-4 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 hover:border-pink-300 hover:bg-pink-50/30 cursor-pointer transition-colors ${uploadingBanner ? "opacity-60 pointer-events-none" : ""}`}>
                                    {uploadingBanner ? (
                                        <Loader2 className="w-4 h-4 animate-spin text-pink-600" />
                                    ) : (
                                        <Upload className="w-4 h-4 text-slate-500" />
                                    )}
                                    <span className="text-xs font-semibold text-slate-600">
                                        {uploadingBanner ? "Uploading image..." : "Upload promo image (JPEG, PNG, WebP · max 8MB)"}
                                    </span>
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                                        className="hidden"
                                        onChange={(e) => {
                                            handleBannerUpload(e.target.files?.[0])
                                            e.target.value = ""
                                        }}
                                    />
                                </label>
                            )}
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-500 tracking-normal">Audience</label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <button
                                type="button"
                                onClick={() => { setTargetMode("all"); setTargetUserIds([]) }}
                                className={`h-11 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                                    targetMode === "all"
                                        ? "border-pink-300 bg-pink-50 text-pink-700"
                                        : "border-slate-200 text-slate-500 hover:bg-slate-50"
                                }`}
                            >
                                <Users className="w-4 h-4 stroke-[1.5]" />
                                All ({stats.users})
                            </button>
                            <button
                                type="button"
                                onClick={() => { setTargetMode("segment"); setTargetUserIds([]) }}
                                className={`h-11 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                                    targetMode === "segment"
                                        ? "border-pink-300 bg-pink-50 text-pink-700"
                                        : "border-slate-200 text-slate-500 hover:bg-slate-50"
                                }`}
                            >
                                <Sparkles className="w-4 h-4 stroke-[1.5]" />
                                Smart Segment
                            </button>
                            <button
                                type="button"
                                onClick={() => setTargetMode("users")}
                                className={`h-11 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                                    targetMode === "users"
                                        ? "border-pink-300 bg-pink-50 text-pink-700"
                                        : "border-slate-200 text-slate-500 hover:bg-slate-50"
                                }`}
                            >
                                <Smartphone className="w-4 h-4 stroke-[1.5]" />
                                Specific Users
                            </button>
                        </div>

                        {targetMode === "segment" && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                {BROADCAST_SEGMENTS.map((seg) => {
                                    const active = selectedSegment === seg.id
                                    const count = segmentCounts[seg.id] ?? 0
                                    return (
                                        <button
                                            key={seg.id}
                                            type="button"
                                            onClick={() => setSelectedSegment(seg.id)}
                                            className={`text-left rounded-xl border p-3 transition-colors ${
                                                active
                                                    ? "border-pink-300 bg-pink-50/70"
                                                    : "border-slate-200 bg-slate-50/60 hover:bg-white"
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-bold text-slate-900">{seg.label}</span>
                                                <span className="text-[11px] font-bold text-[#fc2779]">{count} users</span>
                                            </div>
                                            <p className="text-[11px] text-slate-500 mt-0.5">{seg.description}</p>
                                        </button>
                                    )
                                })}
                            </div>
                        )}

                        {targetMode === "users" && (
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 space-y-2 max-h-56 overflow-y-auto">
                                {userOptions.length === 0 && (
                                    <p className="px-2 py-1 text-xs text-slate-500 font-medium">No registered devices yet</p>
                                )}
                                {userOptions.map((u) => (
                                    <label key={u.user_id} className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-white cursor-pointer transition-colors">
                                        <input
                                            type="checkbox"
                                            checked={targetUserIds.includes(u.user_id)}
                                            onChange={(e) => {
                                                if (e.target.checked) setTargetUserIds((ids) => [...ids, u.user_id])
                                                else setTargetUserIds((ids) => ids.filter((id) => id !== u.user_id))
                                            }}
                                            className="accent-pink-600 w-4 h-4"
                                        />
                                        <span className={`text-xs font-medium truncate ${targetUserIds.includes(u.user_id) ? "text-slate-800" : "text-slate-500"}`}>
                                            {u.full_name}
                                        </span>
                                    </label>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="space-y-3 pt-1">
                        <button
                            type="button"
                            onClick={sendBroadcast}
                            disabled={uploadingBanner || loading || !form.title || !form.body || (targetMode === "all" && stats.devices === 0) || (targetMode === "users" && targetUserIds.length === 0) || (targetMode === "segment" && (segmentCounts[selectedSegment] ?? 0) === 0)}
                            className="w-full h-11 bg-pink-600 hover:bg-pink-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold tracking-normal rounded-xl flex items-center justify-center gap-2 transition-colors"
                        >
                            {loading ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : <Send className="w-4 h-4 stroke-[1.5]" />}
                            {loading
                                ? "SENDING..."
                                : targetMode === "segment"
                                ? `Send to ${segmentCounts[selectedSegment] ?? 0} ${BROADCAST_SEGMENTS.find((s) => s.id === selectedSegment)?.label || "users"}`
                                : targetUserIds.length > 0
                                ? `Send to ${targetUserIds.length} user${targetUserIds.length === 1 ? "" : "s"}`
                                : `Broadcast to ${stats.devices} device${stats.devices === 1 ? "" : "s"}`}
                        </button>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => sendTestRequest("/api/admin/broadcast/test", "Sending to your devices...")}
                                disabled={loading || stats.devices === 0}
                                className="h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                            >
                                {loading ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : <Radio className="w-4 h-4 stroke-[1.5]" />}
                                Send Test to My Devices
                            </button>
                            <button
                                type="button"
                                onClick={() => sendTestRequest("/api/admin/broadcast/test-topic", "Sending to admin devices...")}
                                disabled={loading || stats.devices === 0}
                                className="h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                            >
                                {loading ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : <Radio className="w-4 h-4 stroke-[1.5]" />}
                                Test Admin Devices
                            </button>
                        </div>
                    </div>

                    {status && (
                        <div className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-medium ${
                            status.type === "success" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                            status.type === "error" ? "bg-red-50 text-red-600 border border-red-200" :
                            "bg-slate-50 text-slate-600 border border-slate-200"
                        }`}>
                            <div className="flex items-start gap-2.5">
                                {status.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.5]" /> :
                                 status.type === "error" ? <XCircle className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.5]" /> :
                                 <Info className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.5]" />}
                                <span>{status.text}</span>
                            </div>
                            {status.type === "success" && (
                                <Link href="/admin/broadcast" className="shrink-0 font-bold underline">
                                    View History
                                </Link>
                            )}
                        </div>
                    )}
                </div>

                {/* PHONE PREVIEW */}
                <div className="lg:col-span-5 rounded-2xl border bg-white p-6 shadow-sm">
                    <p className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Lock-Screen Preview</p>
                    <div className="rounded-2xl bg-slate-100 border-4 border-slate-200 px-4 pt-10 pb-8 relative overflow-hidden">
                        <div className="absolute top-0 inset-x-0 mx-auto w-24 h-5 bg-slate-200 rounded-b-2xl" />
                        <div className="bg-white rounded-xl shadow p-4">
                            <div className="flex items-center gap-2 mb-1.5">
                                <div className="w-5 h-5 bg-[#fc2779] rounded-md flex items-center justify-center text-[11px] font-black text-white">
                                    M
                                </div>
                                <span className="text-xs font-semibold tracking-normal text-slate-500">The Makeup Store</span>
                                <span className="text-xs text-slate-400 ml-auto">now</span>
                            </div>
                            <h4 className="text-xs font-semibold text-slate-900 tracking-tight truncate">
                                {form.title || "Headline Preview"}
                            </h4>
                            <p className="text-xs text-slate-500 leading-snug line-clamp-2 mt-1">
                                {form.body || "Your message will appear here — exactly as users see it on their lock screen."}
                            </p>
                            {form.imageUrl.trim().startsWith("https://") && (
                                <div className="mt-2.5 rounded-lg overflow-hidden border border-slate-100 bg-slate-50">
                                    <img
                                        src={form.imageUrl.trim()}
                                        alt="Notification banner preview"
                                        className="w-full h-28 object-cover"
                                    />
                                </div>
                            )}
                        </div>
                        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-16 h-1 rounded-full bg-slate-300" />
                    </div>
                </div>
            </div>
        </div>
    )
}
