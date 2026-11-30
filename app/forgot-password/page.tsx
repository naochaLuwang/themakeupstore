"use client"

import Link from "next/link"
import { FormEvent, useState } from "react"
import { ArrowLeft, ArrowRight, Loader2, Mail } from "lucide-react"
import { Input } from "@/components/ui/input"
import { toast } from "sonner"
import { createClient } from "@/utils/supabase/client"

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState("")
    const [loading, setLoading] = useState(false)
    const [sent, setSent] = useState(false)
    const supabase = createClient()

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        setLoading(true)

        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
        })

        setLoading(false)
        if (error) {
            toast.error("We couldn't send the reset email. Please try again.")
            return
        }

        setSent(true)
    }

    return (
        <main className="min-h-[100dvh] w-full bg-white px-6 py-12 flex items-center justify-center">
            <div className="w-full max-w-md">
                <Link href="/login" className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-slate-900">
                    <ArrowLeft className="h-4 w-4" />
                    Back to login
                </Link>

                <div className="mt-8 rounded-[2rem] border border-pink-50/70 bg-white p-6 pb-8 shadow-[0_24px_80px_-24px_rgba(252,39,121,0.25)] md:p-8">
                    <div className="mb-7">
                        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#fc2779] to-[#d91d64] shadow-lg shadow-pink-200">
                            <span className="font-daciana text-[26px] leading-none text-white">M</span>
                        </div>
                        <h1 className="font-daciana text-3xl tracking-tight text-slate-950">Reset your password</h1>
                        <p className="mt-2 text-sm leading-6 text-slate-500">
                            Enter your email and we&apos;ll send you a secure reset link.
                        </p>
                    </div>

                    {sent ? (
                        <div className="rounded-2xl bg-pink-50 p-4 text-sm leading-6 text-slate-700">
                            If an account exists for that email, you&apos;ll receive a reset link shortly. Check your spam folder too.
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="relative">
                                <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    type="email"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    placeholder="Email address"
                                    autoComplete="email"
                                    required
                                    className="h-12 rounded-2xl border-slate-200 pl-11 text-[13px] font-medium placeholder:text-slate-400 focus:border-[#fc2779] focus:ring-4 focus:ring-pink-100"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={loading}
                                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#fc2779] text-[11px] font-black uppercase tracking-widest text-white shadow-lg shadow-pink-200/60 transition-all hover:bg-[#d91d64] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Send reset link <ArrowRight className="h-4 w-4" /></>}
                            </button>
                        </form>
                    )}
                </div>
            </div>
        </main>
    )
}
