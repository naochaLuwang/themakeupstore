"use client"

import { FormEvent, useEffect, useState } from "react"
import type { User } from "@supabase/supabase-js"
import { Lock, Loader2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { createClient } from "@/utils/supabase/client"

export default function ResetPasswordPage() {
    const router = useRouter()
    const supabase = createClient()
    const [password, setPassword] = useState("")
    const [confirmation, setConfirmation] = useState("")
    const [loading, setLoading] = useState(false)
    const [checkingSession, setCheckingSession] = useState(true)

    useEffect(() => {
        supabase.auth.getUser().then(({ data: { user } }: { data: { user: User | null } }) => {
            if (!user) router.replace('/login')
            setCheckingSession(false)
        })
    }, [router, supabase])

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (password.length < 6) return toast.error('Password must be at least 6 characters')
        if (password !== confirmation) return toast.error('Passwords do not match')

        setLoading(true)
        const { error } = await supabase.auth.updateUser({ password })
        setLoading(false)

        if (error) {
            toast.error(error.message)
            return
        }

        toast.success('Password updated')
        router.replace('/')
    }

    if (checkingSession) return null

    return (
        <main className="min-h-[100dvh] w-full bg-white px-6 py-12 flex items-center justify-center">
            <div className="w-full max-w-md rounded-[2rem] border border-pink-50/70 bg-white p-6 pb-8 shadow-[0_24px_80px_-24px_rgba(252,39,121,0.25)] md:p-8">
                <div className="mb-7">
                    <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#fc2779] to-[#d91d64] shadow-lg shadow-pink-200">
                        <span className="font-daciana text-[26px] leading-none text-white">M</span>
                    </div>
                    <h1 className="font-daciana text-3xl tracking-tight text-slate-950">Choose a new password</h1>
                    <p className="mt-2 text-sm leading-6 text-slate-500">Use at least 6 characters for your new password.</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                    <div className="relative">
                        <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="New password" autoComplete="new-password" required className="h-12 rounded-2xl border-slate-200 pl-11 text-[13px] font-medium placeholder:text-slate-400 focus:border-[#fc2779] focus:ring-4 focus:ring-pink-100" />
                    </div>
                    <div className="relative">
                        <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <Input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Confirm new password" autoComplete="new-password" required className="h-12 rounded-2xl border-slate-200 pl-11 text-[13px] font-medium placeholder:text-slate-400 focus:border-[#fc2779] focus:ring-4 focus:ring-pink-100" />
                    </div>
                    <button type="submit" disabled={loading} className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#fc2779] text-[11px] font-black uppercase tracking-widest text-white shadow-lg shadow-pink-200/60 transition-all hover:bg-[#d91d64] disabled:cursor-not-allowed disabled:opacity-60">
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Update password'}
                    </button>
                </form>
            </div>
        </main>
    )
}
