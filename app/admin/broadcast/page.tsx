"use client"

import { useState, useEffect, useMemo } from "react"
import {
    Send,
    Activity,
    Link2,
    Bell,
    Smartphone,
    Users,
    Radio,
    Loader2,
    CheckCircle2,
    XCircle,
    Info,
    Trash2,
    Image as ImageIcon,
    Sparkles,
    History
} from "lucide-react"
import { createClient } from "@/utils/supabase/client"
import { toast } from "sonner"
import { BROADCAST_SEGMENTS, type BroadcastHistorySummary, type BroadcastSegmentId } from "@/lib/broadcast-segments"


export default function AdminBroadcastForm() {
    const supabase = createClient()
    const [form, setForm] = useState({ title: "", body: "", url: "", imageUrl: "" })
    const [targetUserIds, setTargetUserIds] = useState<string[]>([])
    const [targetMode, setTargetMode] = useState<"all" | "segment" | "users">("all")
    const [selectedSegment, setSelectedSegment] = useState<BroadcastSegmentId>("vip_tier")
    const [segmentCounts, setSegmentCounts] = useState<Record<string, number>>({})
    const [broadcastHistory, setBroadcastHistory] = useState<BroadcastHistorySummary[]>([])
    const [loading, setLoading] = useState(false)
    const [status, setStatus] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null)
    const [stats, setStats] = useState({ devices: 0, users: 0 })
    const [devices, setDevices] = useState<any[]>([])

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

    const fetchNetworkStats = async () => {
        try {
            const { data, error } = await supabase
                .from('push_subscriptions')
                .select('id, user_id, fcm_token, platform, created_at')

            if (error) throw error

            if (data) {
                const rows = data as { id: string; user_id: string; fcm_token: string | null; platform: string; created_at: string }[]
                const ids = [...new Set(rows.map(device => device.user_id).filter(Boolean))]
                const { data: profiles, error: profileError } = ids.length
                    ? await supabase.from('profiles').select('id, full_name').in('id', ids)
                    : { data: [], error: null }
                if (profileError) throw profileError
                const names = new Map(((profiles || []) as { id: string; full_name: string | null }[]).map(profile => [profile.id, profile]))
                const uniqueIds = new Set(data.map((d: any) => d.user_id)).size
                setStats({
                    devices: data.length,
                    users: uniqueIds
                })
                setDevices(rows.map(device => ({ ...device, profiles: names.get(device.user_id) })))
            }
        } catch (err) {
            console.error("Admin RLS fetch failed:", err)
        }
    }

    const fetchSegmentInsights = async () => {
        try {
            const res = await fetch('/api/admin/broadcast/segments')
            if (!res.ok) return
            const data = await res.json()
            if (data.success) {
                setSegmentCounts(data.counts || {})
                setBroadcastHistory(data.history || [])
            }
        } catch { /* ignore */ }
    }

    useEffect(() => {
        fetchNetworkStats()
        fetchSegmentInsights()
        const interval = setInterval(fetchNetworkStats, 30000)
        return () => clearInterval(interval)
    }, [])

    const setMsg = (type: "success" | "error" | "info", text: string) => setStatus({ type, text })

    const sendBroadcast = async () => {
        if (!form.title || !form.body) return
        setLoading(true)
        setMsg("info", "Synchronizing with FCM push servers...")
        try {
            const res = await fetch('/api/admin/broadcast', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...form,
                    targetUserIds: targetMode === "users" ? targetUserIds : [],
                    segment: targetMode === "segment" ? selectedSegment : null,
                })
            })
            const data = await res.json()
            if (data.success) {
                if (data.totalDevices === 0 && !data.userCount) setMsg("info", data.details || "No FCM devices found")
                else if (data.targeted) setMsg("success", `Saved to ${data.userCount} inbox(es) and pushed to ${data.totalDevices} device(s)${data.failedDevices ? ` · ${data.failedDevices} failed` : ""}`)
                else setMsg("success", `Firebase accepted the broadcast for ${data.totalDevices} device${data.totalDevices === 1 ? "" : "s"}${data.failedDevices ? ` · ${data.failedDevices} failed` : ""}`)
                setForm({ title: "", body: "", url: "", imageUrl: "" })
                setTargetUserIds([])
                fetchNetworkStats()
                fetchSegmentInsights()
            } else {
                setMsg("error", data.error || "Broadcast failed.")
            }
        } catch (e) {
            setMsg("error", "Dispatch failed.")
        } finally {
            setLoading(false)
        }
    }

    const sendTest = async () => {
        if (!form.title || !form.body) return
        setLoading(true)
        setMsg("info", "Sending to your devices...")
        try {
            const res = await fetch('/api/admin/broadcast/test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form)
            })
            const data = await res.json()
            if (data.success) {
                setMsg("success", `Sent to ${data.sent} of your ${data.devices} device(s)`)
            } else {
                setMsg("error", data.error || "Test failed.")
            }
        } catch {
            setMsg("error", "Test failed.")
        } finally {
            setLoading(false)
        }
    }

    const sendTopicTest = async () => {
        if (!form.title || !form.body) return
        setLoading(true)
        setMsg("info", "Sending to admin devices...")
        try {
            const res = await fetch('/api/admin/broadcast/test-topic', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form)
            })
            const data = await res.json()
            if (data.success) {
                setMsg(data.sent ? "success" : "info", data.message)
            } else {
                setMsg("error", data.error || "Admin device test failed.")
            }
        } catch {
            setMsg("error", "Admin device test failed.")
        } finally {
            setLoading(false)
        }
    }

    const [fcmTestLoading, setFcmTestLoading] = useState(false)
    const [fcmTestResult, setFcmTestResult] = useState<{ ok: boolean; text: string } | null>(null)
    const [regLoading, setRegLoading] = useState(false)
    const [regStatus, setRegStatus] = useState<string | null>(null)

    const registerFCM = async () => {
        setRegLoading(true)
        setRegStatus(null)
        try {
            const isCap = !!(window as any).Capacitor?.isNativePlatform()
            if (!isCap) {
                setRegStatus("FCM registration requires the Capacitor app — open this admin on your phone app to register.")
                return
            }
            const { registerForFCM } = await import('@/lib/capacitor-push')
            const result = await registerForFCM({ enable: true })
            if (result.ok) {
                setRegStatus("FCM registered successfully for this device.")
                fetchNetworkStats()
            } else {
                setRegStatus(`Registration failed: ${result.reason}`)
            }
        } catch (e: any) {
            setRegStatus(`Failed: ${e.message}`)
        } finally {
            setRegLoading(false)
        }
    }

    const testFcmKey = async () => {
        setFcmTestLoading(true)
        setFcmTestResult(null)
        try {
            const res = await fetch('/api/admin/broadcast/test-fcm', { method: 'POST' })
            const data = await res.json()
            const diag = data.results
                ? `[key len=${data.results.envVarLength} project=${data.results.projectId ?? "?"}]`
                : ''
            if (data.success) {
                setFcmTestResult({ ok: true, text: data.message || `Firebase accepted the message for ${data.sentCount} device(s)` })
            } else if (data.warning) {
                setFcmTestResult({ ok: true, text: `Key valid but: ${data.warning} ${diag}` })
            } else {
                setFcmTestResult({ ok: false, text: `Step "${data.step || 'unknown'}": ${data.error}${data.detail ? ` — ${typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)}` : ''} ${diag}` })
            }
        } catch (e: any) {
            setFcmTestResult({ ok: false, text: `Network error: ${e.message}` })
        } finally {
            setFcmTestLoading(false)
        }
    }

    const StatusBanner = () => (
        <div className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-xs font-medium ${
            status?.type === "success" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
            status?.type === "error" ? "bg-red-50 text-red-600 border border-red-200" :
            status?.type === "info" ? "bg-slate-50 text-slate-600 border border-slate-200" :
            "hidden"
        }`}>
            {status?.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.5]" /> :
             status?.type === "error" ? <XCircle className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.5]" /> :
             status?.type === "info" ? <Info className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.5]" /> : null}
            <span>{status?.text}</span>
        </div>
    )

    const fieldClass = "w-full h-11 px-4 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-pink-100 focus:border-pink-300 focus:bg-white transition-all"

    return (
        <div className="space-y-6">

            {/* HEADER */}
            <div className="space-y-1">
                <h1 className="text-slate-900 text-2xl font-black tracking-tight">Broadcast</h1>
                <p className="text-sm text-slate-500">Send FCM push notifications to every installed device.</p>
            </div>

            {/* STAT STRIP */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border bg-white p-5 shadow-sm flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-pink-50 text-pink-600 flex items-center justify-center shrink-0">
                        <Smartphone className="w-4 h-4 stroke-[1.5]" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-semibold tracking-normal text-slate-500">Devices</p>
                        <p className="text-lg font-semibold text-slate-900 truncate">{stats.devices}</p>
                    </div>
                </div>
                <div className="rounded-2xl border bg-white p-5 shadow-sm flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-slate-50 text-slate-700 flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4 stroke-[1.5]" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-semibold tracking-normal text-slate-500">Users</p>
                        <p className="text-lg font-semibold text-slate-900 truncate">{stats.users}</p>
                    </div>
                </div>
                <div className="rounded-2xl border bg-white p-5 shadow-sm flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <Activity className="w-4 h-4 stroke-[1.5]" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-semibold tracking-normal text-slate-500">FCM Service</p>
                        <p className="text-lg font-semibold text-emerald-600 truncate flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            Live
                        </p>
                    </div>
                </div>
            </div>

            {/* REGISTERED DEVICES */}
            <div className="rounded-2xl border bg-white overflow-hidden shadow-sm">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900">Registered Devices</h2>
                        <p className="text-xs text-slate-500 mt-0.5">Every active FCM token in the app.</p>
                    </div>
                    <span className="text-xs font-semibold tracking-normal text-slate-500">{stats.devices} token{stats.devices === 1 ? "" : "s"}</span>
                </div>
                {devices.length === 0 ? (
                    <div className="p-12 text-center">
                        <Smartphone className="w-10 h-10 text-slate-200 mx-auto mb-3 stroke-[1.5]" />
                        <p className="text-sm font-medium text-slate-500">No devices registered yet.</p>
                        <p className="text-xs text-slate-500 mt-1">Open the app, log in, and grant notification permission.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto min-w-0 max-w-full">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50/50 border-b border-slate-100">
                                <tr>
                                    <th className="text-left py-3 px-6 font-semibold text-slate-600 text-xs tracking-normal">User</th>
                                    <th className="text-left py-3 px-6 font-semibold text-slate-600 text-xs tracking-normal">Token</th>
                                    <th className="text-left py-3 px-6 font-semibold text-slate-600 text-xs tracking-normal">Platform</th>
                                    <th className="text-left py-3 px-6 font-semibold text-slate-600 text-xs tracking-normal">Registered</th>
                                    <th className="text-right py-3 px-6 font-semibold text-slate-600 text-xs tracking-normal">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {devices.map((d: any) => (
                                    <tr key={d.id} className="border-b border-slate-50 hover:bg-slate-50/70 transition-colors">
                                        <td className="py-3 px-6 tabular-nums">
                                            <div className="flex flex-col">
                                                <span className="text-xs font-semibold text-slate-800">{d.profiles?.full_name || "Unknown user"}</span>
                                                <span className="text-xs font-mono text-slate-500">{d.user_id?.slice(0, 8) || "—"}</span>
                                            </div>
                                        </td>
                                        <td className="py-3 px-6 tabular-nums">
                                            <span className="font-mono text-xs text-slate-500">{d.fcm_token?.slice(0, 28)}...</span>
                                        </td>
                                        <td className="py-3 px-6 tabular-nums">
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold tracking-normal bg-slate-100 text-slate-600 border border-slate-200">
                                                {d.platform || "android"}
                                            </span>
                                        </td>
                                        <td className="py-3 px-6 text-xs text-slate-500 tabular-nums">{d.created_at ? new Date(d.created_at).toLocaleDateString() : "—"}</td>
                                        <td className="py-3 px-6 text-right tabular-nums">
                                            <button
                                                onClick={async () => {
                                                    const { error } = await supabase.from('push_subscriptions').delete().eq('id', d.id)
                                                    if (!error) { toast.success("Device removed"); fetchNetworkStats() }
                                                    else toast.error("Failed to remove device")
                                                }}
                                                className="rounded-lg h-8 w-8 border border-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors text-slate-500 flex items-center justify-center"
                                                title="Remove this device token"
                                            >
                                                <Trash2 className="w-4 h-4 stroke-[1.5]" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* COMPOSER */}
                <div className="lg:col-span-7 rounded-2xl border bg-white p-6 md:p-8 shadow-sm space-y-6">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900">New Notification</h2>
                        <p className="text-xs text-slate-500 mt-0.5">Reaches every registered device with the app installed.</p>
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-500 tracking-normal">Title</label>
                        <input
                            className={fieldClass}
                            value={form.title}
                            onChange={e => setForm({ ...form, title: e.target.value })}
                            placeholder="Summer Sale is Live"
                        />
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-500 tracking-normal">Message Body</label>
                        <textarea
                            className={`${fieldClass} h-28 resize-none pt-3`}
                            value={form.body}
                            onChange={e => setForm({ ...form, body: e.target.value })}
                            placeholder="Get 20% off all collections starting now..."
                        />
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-500 tracking-normal">Redirect Link</label>
                        <div className="relative">
                            <Link2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 stroke-[1.5]" />
                            <input
                                className={`${fieldClass} pl-10`}
                                value={form.url}
                                onChange={e => setForm({ ...form, url: e.target.value })}
                                placeholder="/shop"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-500 tracking-normal">Banner Image URL (Optional)</label>
                        <div className="relative">
                            <ImageIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 stroke-[1.5]" />
                            <input
                                className={`${fieldClass} pl-10`}
                                value={form.imageUrl}
                                onChange={e => setForm({ ...form, imageUrl: e.target.value })}
                                placeholder="https://... (product or campaign banner)"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-500 tracking-normal">Audience</label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <button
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
                                {userOptions.map(u => (
                                    <label key={u.user_id} className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-white cursor-pointer transition-colors">
                                        <input
                                            type="checkbox"
                                            checked={targetUserIds.includes(u.user_id)}
                                            onChange={(e) => {
                                                if (e.target.checked) setTargetUserIds(ids => [...ids, u.user_id])
                                                else setTargetUserIds(ids => ids.filter(id => id !== u.user_id))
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
                            onClick={sendBroadcast}
                            disabled={loading || !form.title || !form.body || (targetMode === "all" && stats.devices === 0) || (targetMode === "users" && targetUserIds.length === 0) || (targetMode === "segment" && (segmentCounts[selectedSegment] ?? 0) === 0)}
                            className="w-full h-11 bg-pink-600 hover:bg-pink-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold tracking-normal rounded-xl flex items-center justify-center gap-2 transition-colors"
                        >
                            {loading ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : <Send className="w-4 h-4 stroke-[1.5]" />}
                            {loading
                                ? "SENDING..."
                                : targetMode === "segment"
                                ? `Send to ${segmentCounts[selectedSegment] ?? 0} ${BROADCAST_SEGMENTS.find(s => s.id === selectedSegment)?.label || "users"}`
                                : targetUserIds.length > 0
                                ? `Send to ${targetUserIds.length} user${targetUserIds.length === 1 ? "" : "s"}`
                                : `Broadcast to ${stats.devices} device${stats.devices === 1 ? "" : "s"}`}
                        </button>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                                onClick={sendTest}
                                disabled={loading || stats.devices === 0}
                                className="h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                            >
                                {loading ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : <Radio className="w-4 h-4 stroke-[1.5]" />}
                                Send Test to My Devices
                            </button>
                            <button
                                onClick={sendTopicTest}
                                disabled={loading || stats.devices === 0}
                                className="h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                            >
                                {loading ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : <Radio className="w-4 h-4 stroke-[1.5]" />}
                                Test Admin Devices
                            </button>
                        </div>
                    </div>

                    <StatusBanner />
                </div>

                {/* PREVIEW + DIAGNOSTICS */}
                <div className="lg:col-span-5 space-y-6">
                    {/* PHONE PREVIEW */}
                    <div className="rounded-2xl border bg-white p-6 shadow-sm">
                        <p className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Preview</p>
                        <div className="rounded-2xl bg-slate-100 border-4 border-slate-200 px-4 pt-10 pb-4 relative overflow-hidden">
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

                    {/* FCM KEY DIAGNOSTICS */}
                    <div className="rounded-2xl border bg-white p-6 shadow-sm space-y-3">
                        <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold tracking-normal text-slate-500">FCM Diagnostics</p>
                            <Bell className="w-4 h-4 text-slate-400 stroke-[1.5]" />
                        </div>
                        <button
                            onClick={testFcmKey}
                            disabled={fcmTestLoading}
                            className="w-full h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                        >
                            {fcmTestLoading ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : <Activity className="w-4 h-4 stroke-[1.5]" />}
                            {fcmTestLoading ? "TESTING..." : "Test FCM Service Key"}
                        </button>
                        {fcmTestResult && (
                            <p className={`text-xs font-medium px-3 py-2.5 rounded-lg border ${
                                fcmTestResult.ok ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-600 border-red-200"
                            }`}>
                                {fcmTestResult.text}
                            </p>
                        )}
                        <button
                            onClick={registerFCM}
                            disabled={regLoading}
                            className="w-full h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                        >
                            {regLoading ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : <Smartphone className="w-4 h-4 stroke-[1.5]" />}
                            {regLoading ? "REGISTERING..." : "Register This Device for FCM"}
                        </button>
                        {regStatus && (
                            <p className={`text-xs font-medium px-3 py-2.5 rounded-lg border ${
                                regStatus.startsWith("Failed") || regStatus.includes("denied") || regStatus.includes("requires")
                                    ? "bg-amber-50 text-amber-700 border-amber-200"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}>
                                {regStatus}
                            </p>
                        )}
                    </div>
                </div>
            </div>

            {/* RECENT BROADCAST HISTORY */}
            <div className="rounded-2xl border bg-white overflow-hidden shadow-sm">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900">Recent Broadcasts</h2>
                        <p className="text-xs text-slate-500 mt-0.5">Campaign deliveries recorded in customer notification inboxes.</p>
                    </div>
                    <History className="w-4 h-4 text-slate-400" />
                </div>
                {broadcastHistory.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                        No broadcasts recorded yet.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50/50 border-b border-slate-100">
                                <tr>
                                    <th className="py-3 px-6 text-left text-xs font-semibold text-slate-600">Campaign</th>
                                    <th className="py-3 px-6 text-left text-xs font-semibold text-slate-600">Recipients</th>
                                    <th className="py-3 px-6 text-left text-xs font-semibold text-slate-600">Opened</th>
                                    <th className="py-3 px-6 text-right text-xs font-semibold text-slate-600">Sent</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {broadcastHistory.map((item, idx) => (
                                    <tr key={`${item.title}-${idx}`} className="hover:bg-slate-50/50">
                                        <td className="py-3.5 px-6 max-w-md">
                                            <p className="font-semibold text-slate-900 text-xs">{item.title}</p>
                                            <p className="text-xs text-slate-500 truncate">{item.body}</p>
                                        </td>
                                        <td className="py-3.5 px-6 text-xs font-semibold text-slate-700 tabular-nums">
                                            {item.recipients}
                                        </td>
                                        <td className="py-3.5 px-6 text-xs text-slate-600 tabular-nums">
                                            {item.readCount} ({item.recipients > 0 ? Math.round((item.readCount / item.recipients) * 100) : 0}%)
                                        </td>
                                        <td className="py-3.5 px-6 text-right text-xs text-slate-500 tabular-nums">
                                            {new Date(item.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    )
}
