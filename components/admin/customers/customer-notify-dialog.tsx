"use client"

import { useState, useTransition } from "react"
import { Bell, Send, X } from "lucide-react"
import { toast } from "sonner"
import { sendAdminCustomerNotification } from "@/app/actions/notifications"

export function CustomerNotifyDialog({
    userId,
    customerName,
    deviceCount,
}: {
    userId: string
    customerName: string
    deviceCount: number
}) {
    const [open, setOpen] = useState(false)
    const [title, setTitle] = useState("")
    const [body, setBody] = useState("")
    const [url, setUrl] = useState("/shop")
    const [isPending, startTransition] = useTransition()

    const handleSend = (e: React.FormEvent) => {
        e.preventDefault()
        if (!title.trim() || !body.trim() || isPending) return
        startTransition(async () => {
            const res = await sendAdminCustomerNotification({
                userId,
                title,
                body,
                url,
            })
            if (!res.ok) {
                toast.error(res.error)
                return
            }
            toast.success(
                res.deviceCount > 0
                    ? `Sent to inbox & ${res.pushSent}/${res.deviceCount} device(s)`
                    : "Saved to customer notification inbox (no push device registered)"
            )
            setTitle("")
            setBody("")
            setOpen(false)
        })
    }

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="rounded-xl h-10 px-4 bg-pink-600 text-white text-xs font-semibold hover:bg-pink-700 inline-flex items-center gap-2 transition-colors"
            >
                <Bell className="w-4 h-4" />
                Send Notification
            </button>

            {open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
                    <form
                        onSubmit={handleSend}
                        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Notify {customerName}</h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Delivers to their in-app inbox{deviceCount > 0 ? ` and ${deviceCount} app device(s)` : ""}.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="h-8 w-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-50"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-slate-600">Title</label>
                            <input
                                type="text"
                                required
                                maxLength={120}
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Special update for you"
                                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:bg-white focus:outline-none focus:border-pink-400"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-slate-600">Message</label>
                            <textarea
                                required
                                maxLength={600}
                                rows={3}
                                value={body}
                                onChange={(e) => setBody(e.target.value)}
                                placeholder="Write a message..."
                                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm focus:bg-white focus:outline-none focus:border-pink-400 resize-none"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-slate-600">Destination Link</label>
                            <input
                                type="text"
                                value={url}
                                onChange={(e) => setUrl(e.target.value)}
                                placeholder="/shop"
                                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:bg-white focus:outline-none focus:border-pink-400"
                            />
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={isPending}
                                className="h-10 px-4 rounded-xl bg-pink-600 text-white text-xs font-semibold hover:bg-pink-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                            >
                                <Send className="w-3.5 h-3.5" />
                                {isPending ? "Sending..." : "Send"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </>
    )
}
