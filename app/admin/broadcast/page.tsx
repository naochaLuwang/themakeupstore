"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import {
    Activity,
    Bell,
    Smartphone,
    Users,
    Loader2,
    Trash2,
    Plus,
    History,
} from "lucide-react"
import { createClient } from "@/utils/supabase/client"
import { toast } from "sonner"
import type { BroadcastHistorySummary } from "@/lib/broadcast-segments"

interface DeviceRow {
    id: string
    user_id: string
    fcm_token: string | null
    platform: string | null
    created_at: string
    profiles?: { id: string; full_name: string | null }
}

export default function AdminBroadcastOverviewPage() {
    const supabase = createClient()
    const [stats, setStats] = useState({ devices: 0, users: 0 })
    const [devices, setDevices] = useState<DeviceRow[]>([])
    const [platformFilter, setPlatformFilter] = useState<string>("all")
    const [broadcastHistory, setBroadcastHistory] = useState<BroadcastHistorySummary[]>([])
    const [fcmTestLoading, setFcmTestLoading] = useState(false)
    const [fcmTestResult, setFcmTestResult] = useState<{ ok: boolean; text: string } | null>(null)
    const [regLoading, setRegLoading] = useState(false)
    const [regStatus, setRegStatus] = useState<string | null>(null)

    const fetchNetworkStats = async () => {
        try {
            const { data, error } = await supabase
                .from("push_subscriptions")
                .select("id, user_id, fcm_token, platform, created_at")
            if (error) throw error

            if (data) {
                const rows = data as DeviceRow[]
                const ids = [...new Set(rows.map((d) => d.user_id).filter(Boolean))]
                const { data: profiles, error: profileError } = ids.length
                    ? await supabase.from("profiles").select("id, full_name").in("id", ids)
                    : { data: [], error: null }
                if (profileError) throw profileError
                const names = new Map(((profiles || []) as Array<{ id: string; full_name: string | null }>).map((p) => [p.id, p]))
                setStats({
                    devices: rows.length,
                    users: ids.length,
                })
                setDevices(rows.map((d) => ({ ...d, profiles: names.get(d.user_id) })))
            }
        } catch (err) {
            console.error("Admin push devices fetch failed:", err)
        }
    }

    const fetchSegmentInsights = async () => {
        try {
            const res = await fetch("/api/admin/broadcast/segments")
            if (!res.ok) return
            const data = await res.json()
            if (data.success) {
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

    const registerFCM = async () => {
        setRegLoading(true)
        setRegStatus(null)
        try {
            const isCap = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
            if (!isCap) {
                setRegStatus("FCM registration requires the Capacitor app — open this admin on your phone app to register.")
                return
            }
            const { registerForFCM } = await import("@/lib/capacitor-push")
            const result = await registerForFCM({ enable: true })
            if (result.ok) {
                setRegStatus("FCM registered successfully for this device.")
                fetchNetworkStats()
            } else {
                setRegStatus(`Registration failed: ${result.reason}`)
            }
        } catch (e: unknown) {
            setRegStatus(`Failed: ${e instanceof Error ? e.message : "Unknown error"}`)
        } finally {
            setRegLoading(false)
        }
    }

    const testFcmKey = async () => {
        setFcmTestLoading(true)
        setFcmTestResult(null)
        try {
            const res = await fetch("/api/admin/broadcast/test-fcm", { method: "POST" })
            const data = await res.json()
            const diag = data.results
                ? `[key len=${data.results.envVarLength} project=${data.results.projectId ?? "?"}]`
                : ""
            if (data.success) {
                setFcmTestResult({ ok: true, text: data.message || `Firebase accepted the message for ${data.sentCount} device(s)` })
            } else if (data.warning) {
                setFcmTestResult({ ok: true, text: `Key valid but: ${data.warning} ${diag}` })
            } else {
                setFcmTestResult({ ok: false, text: `Step "${data.step || "unknown"}": ${data.error}${data.detail ? ` — ${typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail)}` : ""} ${diag}` })
            }
        } catch (e: unknown) {
            setFcmTestResult({ ok: false, text: `Network error: ${e instanceof Error ? e.message : "Unknown error"}` })
        } finally {
            setFcmTestLoading(false)
        }
    }

    const platformCounts = devices.reduce<Record<string, number>>((acc, d) => {
        const key = (d.platform || "android").toLowerCase()
        acc[key] = (acc[key] || 0) + 1
        return acc
    }, {})
    const platformKeys = Object.keys(platformCounts).sort()
    const filteredDevices = platformFilter === "all"
        ? devices
        : devices.filter((d) => (d.platform || "android").toLowerCase() === platformFilter)

    return (
        <div className="space-y-6">
            {/* HEADER */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                    <h1 className="text-slate-900 text-2xl font-black tracking-tight">Broadcast</h1>
                    <p className="text-sm text-slate-500">Send FCM push notifications, view campaign history, and inspect devices.</p>
                </div>
                <Link
                    href="/admin/broadcast/new"
                    className="rounded-xl h-11 px-5 bg-pink-600 hover:bg-pink-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors shadow-sm"
                >
                    <Plus className="w-4 h-4 stroke-[2]" />
                    New Broadcast
                </Link>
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

            {/* REGISTERED DEVICES + DIAGNOSTICS */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 rounded-2xl border bg-white overflow-hidden shadow-sm">
                    <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">Registered Devices</h2>
                            <p className="text-xs text-slate-500 mt-0.5">Every active FCM token in the app.</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setPlatformFilter("all")}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                    platformFilter === "all"
                                        ? "bg-slate-900 text-white"
                                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                }`}
                            >
                                All ({devices.length})
                            </button>
                            {platformKeys.map((platform) => (
                                <button
                                    key={platform}
                                    type="button"
                                    onClick={() => setPlatformFilter(platform)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold uppercase transition-colors ${
                                        platformFilter === platform
                                            ? "bg-pink-600 text-white"
                                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                    }`}
                                >
                                    {platform} ({platformCounts[platform]})
                                </button>
                            ))}
                        </div>
                    </div>
                    {filteredDevices.length === 0 ? (
                        <div className="p-12 text-center">
                            <Smartphone className="w-10 h-10 text-slate-200 mx-auto mb-3 stroke-[1.5]" />
                            <p className="text-sm font-medium text-slate-500">
                                {platformFilter === "all"
                                    ? "No devices registered yet."
                                    : `No ${platformFilter} devices registered.`}
                            </p>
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
                                    {filteredDevices.map((d) => (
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
                                                        const { error } = await supabase.from("push_subscriptions").delete().eq("id", d.id)
                                                        if (!error) { toast.success("Device removed"); fetchNetworkStats() }
                                                        else toast.error("Failed to remove device")
                                                    }}
                                                    className="rounded-lg h-8 w-8 border border-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors text-slate-500 flex items-center justify-center ml-auto"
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

                {/* FCM KEY DIAGNOSTICS */}
                <div className="lg:col-span-4 rounded-2xl border bg-white p-6 shadow-sm space-y-3">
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
    )
}
