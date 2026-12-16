"use client"

import * as React from "react"
import { useState, useEffect, useCallback, useRef } from "react"
import Link from "next/link"
import { createClient } from "@/utils/supabase/client"
import { useRouter } from "next/navigation"
import { motion, useReducedMotion } from "framer-motion"
import { Input } from "@/components/ui/input"
import { toast } from "sonner"
import { rememberReturnPath, consumeReturnPath, pendingReturnPath, hardNavigate } from "@/lib/storefront-navigation"
import { discoveryEvent } from "@/lib/storefront-events"
import { PENDING_REFERRAL_COOKIE, PENDING_REFERRAL_STORAGE_KEY, normalizeReferralCode } from "@/lib/growth-rewards"
import {
    Mail, Lock, User, Phone, ArrowRight,
    Loader2, Eye, EyeOff, Gift, Check
} from "lucide-react"

type CapacitorBridge = {
    isNativePlatform?: () => boolean
    getPlatform?: () => string
    isPluginAvailable?: (name: string) => boolean
}

function getCapacitor(): CapacitorBridge | undefined {
    if (typeof window === "undefined") return undefined
    return (window as Window & { Capacitor?: CapacitorBridge }).Capacitor
}

export default function AuthPage() {
    const [mode, setMode] = useState<'login' | 'signup'>('login')
    const [referralCode, setReferralCode] = useState('')
    const [loading, setLoading] = useState(false)
    const [socialBusy, setSocialBusy] = useState<'google' | 'apple' | null>(null)
    const [socialStatus, setSocialStatus] = useState<string | null>(null)
    const [redirectDest, setRedirectDest] = useState<string | null>(null)
    const [showPassword, setShowPassword] = useState(false)
    const [mounted, setMounted] = useState(false)
    const reduceMotion = useReducedMotion()
    const navigatedRef = useRef(false)

    const supabase = createClient()
    const router = useRouter()

    const completeSignInRedirect = useCallback((rawTarget?: string | null) => {
        if (navigatedRef.current) return
        navigatedRef.current = true
        const fallbackNext = rawTarget ?? new URLSearchParams(window.location.search).get('next')
        const target = consumeReturnPath(fallbackNext)
        setRedirectDest(target)
        setSocialStatus('Signed in! Opening store…')

        const cap = getCapacitor()
        try {
            if (cap?.isPluginAvailable?.('Haptics')) {
                void import('@capacitor/haptics')
                    .then(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Success }))
                    .catch(() => {})
            }
        } catch { /* ignore */ }

        try {
            discoveryEvent('login_continue', { destination: new URL(target, window.location.origin).pathname })
        } catch { /* ignore */ }
        if (cap?.isNativePlatform?.()) {
            hardNavigate(target)
            return
        }
        router.replace(target)
        router.refresh()
    }, [router])

    const runSocial = async (provider: 'google' | 'apple', action: () => Promise<void>) => {
        setSocialBusy(provider)
        setSocialStatus(provider === 'google' ? 'Connecting to Google…' : 'Connecting to Apple…')
        try {
            await action()
        } finally {
            if (!navigatedRef.current) {
                setSocialBusy(null)
                setSocialStatus(null)
            }
        }
    }

    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const next = params.get('next')
        if (next) rememberReturnPath(next)
        const prefetchTarget = pendingReturnPath(next)
        try {
            router.prefetch?.(prefetchTarget)
        } catch { /* ignore in test/offline environments */ }
        if (params.get('mode') === 'signup') setMode('signup')
        const refParam = normalizeReferralCode(params.get('ref'))
        let storedRef: string | null = null
        try {
            storedRef = normalizeReferralCode(localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY))
        } catch { /* ignore */ }
        const resolvedRef = refParam || storedRef
        if (resolvedRef) {
            setReferralCode(resolvedRef)
            try {
                localStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, resolvedRef)
                document.cookie = `${PENDING_REFERRAL_COOKIE}=${encodeURIComponent(resolvedRef)}; Path=/; Max-Age=${60 * 60 * 24 * 7}; SameSite=Lax`
            } catch { /* ignore */ }
        }
        setMounted(true)
        document.title = "Sign In | THE MAKEUP STORE WANGKHEI"
    }, [router])

    const persistReferralInput = useCallback((raw: string) => {
        setReferralCode(raw.toUpperCase())
        const normalized = normalizeReferralCode(raw)
        try {
            if (normalized) {
                localStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, normalized)
                document.cookie = `${PENDING_REFERRAL_COOKIE}=${encodeURIComponent(normalized)}; Path=/; Max-Age=${60 * 60 * 24 * 7}; SameSite=Lax`
            } else {
                localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY)
            }
        } catch { /* ignore */ }
    }, [])

    useEffect(() => {
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event: string, session: unknown) => {
            if (event === 'SIGNED_IN' && session) {
                completeSignInRedirect()
            }
        })
        return () => subscription.unsubscribe()
    }, [supabase, completeSignInRedirect])

    const handleGoogleLogin = useCallback(async () => {
        rememberReturnPath(pendingReturnPath(new URLSearchParams(window.location.search).get('next')))
        const cap = getCapacitor()
        const isNative = Boolean(cap?.isNativePlatform?.())
        if (isNative) {
            // Detect platform: use Google One Tap only on Android; use web OAuth on iOS
            const isAndroid = cap?.getPlatform?.()?.toLowerCase() === 'android'
            if (isAndroid) {
                try {
                    const { nativeGoogleSignIn } = await import('@/lib/capacitor-google-auth')
                    const result = await nativeGoogleSignIn()
                    if (!result) {
                        toast.error('Google sign-in cancelled')
                        return
                    }
                    setSocialStatus('Signing you in…')
                    const { error } = await supabase.auth.signInWithIdToken({
                        provider: 'google',
                        token: result.idToken,
                        nonce: result.nonce,
                    })
                    if (error) {
                        toast.error('Supabase error: ' + error.message)
                        return
                    }
                    completeSignInRedirect()
                } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : 'Google sign-in failed')
                }
            } else {
                const { signInIOSGoogle } = await import('@/lib/ios-auth')
                setSocialStatus('Signing you in…')
                await signInIOSGoogle({
                    success: () => completeSignInRedirect(),
                    failure: () => toast.error('Google sign-in could not be completed. Please try again.'),
                })
            }
        } else {
            // Web
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: { redirectTo: `${window.location.origin}/auth/callback` },
            })
            if (error) toast.error(error.message)
        }
    }, [supabase, completeSignInRedirect])

    const handleAppleLogin = useCallback(async () => {
        rememberReturnPath(pendingReturnPath(new URLSearchParams(window.location.search).get('next')))
        const cap = getCapacitor()
        const isNative = Boolean(cap?.isNativePlatform?.())
        const capPlatform = cap?.getPlatform?.()?.toLowerCase()
        try {
            if (isNative) {
                // Native Apple sign-in (iOS only) — Android has no native Apple login
                if (capPlatform !== 'ios') return
                const { SignInWithApple } = await import('@capacitor-community/apple-sign-in')
                const bytes = new Uint8Array(32)
                crypto.getRandomValues(bytes)
                const rawNonce = btoa(String.fromCharCode(...bytes))
                    .replace(/\+/g, '-')
                    .replace(/\//g, '_')
                    .replace(/=+$/, '')
                const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce))
                const hashedNonce = Array.from(new Uint8Array(hashBuffer))
                    .map(b => b.toString(16).padStart(2, '0')).join('')
                const result = await SignInWithApple.authorize({
                    clientId: 'com.themakeupstorewangkhei.twa',
                    redirectURI: 'https://themakeupstorewangkhei.com',
                    scopes: 'name email',
                    nonce: hashedNonce,
                })
                const { error } = await supabase.auth.signInWithIdToken({
                    provider: 'apple',
                    token: result.response.identityToken,
                    nonce: rawNonce,
                })
                if (error) {
                    toast.error(error.message)
                    return
                }
                // Apple only returns the full name on the first sign-in — save it now
                const { givenName, familyName } = result.response
                if (givenName || familyName) {
                    const fullName = [givenName, familyName].filter(Boolean).join(' ')
                    const { error: nameError } = await supabase.auth.updateUser({
                        data: {
                            full_name: fullName,
                            given_name: givenName || undefined,
                            family_name: familyName || undefined,
                        },
                    })
                    if (nameError) console.warn('Failed to save Apple name:', nameError.message)
                }
            } else {
                // Web — OAuth flow via Services ID
                const { error } = await supabase.auth.signInWithOAuth({
                    provider: 'apple',
                    options: { redirectTo: `${window.location.origin}/auth/callback` },
                })
                if (error) toast.error(error.message)
            }
        } catch (err: unknown) {
            const { isAppleSignInCancelled } = await import('@/lib/ios-auth')
            if (isAppleSignInCancelled(err)) return
            toast.error('Sign in with Apple failed. Please try again.')
        }
    }, [supabase])

    const handleAuth = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        setLoading(true)
        const formData = new FormData(e.currentTarget)
        const email = formData.get('email') as string
        const password = formData.get('password') as string

        try {
            if (mode === 'signup') {
                const normalizedRef = normalizeReferralCode(referralCode)
                const { error } = await supabase.auth.signUp({
                    email, password,
                    options: {
                        data: {
                            full_name: formData.get('fullName'),
                            phone: formData.get('phone'),
                            ...(normalizedRef ? { referral_code: normalizedRef } : {}),
                        }
                    }
                })
                if (error) throw error
                toast.success("Check your email!")
                setLoading(false)
            } else {
                const { error } = await supabase.auth.signInWithPassword({ email, password })
                if (error) throw error
            }
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : 'Unable to complete request')
            setLoading(false)
        }
    }

    const cap = mounted ? getCapacitor() : undefined
    const isCapacitor = Boolean(cap?.isNativePlatform?.())
    const capPlatform = cap?.getPlatform?.()?.toLowerCase()

    return (
        <div className="min-h-[100dvh] w-full bg-white relative overflow-x-hidden">
            {/* SOFT PINK WASHES */}
            <div
                aria-hidden
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{
                    backgroundImage: [
                        "radial-gradient(1100px 700px at 90% -10%, rgba(252,39,121,0.09), transparent 60%)",
                        "radial-gradient(900px 600px at -5% 110%, rgba(252,39,121,0.06), transparent 55%)",
                    ].join(", "),
                }}
            />

            {/* FLOATING WATERMARK — signature Anders M */}
            <motion.div
                aria-hidden
                animate={reduceMotion ? undefined : { y: [0, -10, 0] }}
                transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                className="pointer-events-none absolute inset-0 overflow-hidden md:right-[60%] flex items-center justify-center"
            >
                <span
                    className="font-daciana text-[46vw] md:text-[26vw] xl:text-[360px] 2xl:text-[420px] leading-none select-none bg-clip-text text-transparent"
                    style={{
                        backgroundImage: "linear-gradient(180deg, rgba(252,39,121,0.16) 0%, rgba(252,39,121,0.05) 70%)",
                    }}
                >
                    M
                </span>
            </motion.div>

            <div className="relative flex flex-col items-center min-h-[100dvh] max-w-md mx-auto w-full px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] md:items-stretch md:max-w-none md:mx-0 md:p-0 md:grid md:grid-cols-[2fr_3fr]">
                {/* BRAND HEADER — top of centered mobile stack, left panel on md+ */}
                <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                    className="mt-auto md:mt-0 w-full px-2 pb-4 text-center flex flex-col items-center md:justify-center md:py-10 md:px-6 lg:px-10"
                >
                    <div className="w-11 h-11 md:w-14 md:h-14 rounded-2xl bg-gradient-to-br from-[#fc2779] to-[#d91d64] shadow-lg shadow-pink-200 flex items-center justify-center mb-3 md:mb-4">
                        <span className="font-daciana text-[22px] md:text-[26px] text-white leading-none pt-0.5">M</span>
                    </div>
                    <h1 className="text-xl md:text-2xl lg:text-3xl xl:text-4xl font-daciana text-slate-950 tracking-tight leading-none md:leading-tight">
                        THE MAKEUP STORE
                    </h1>
                    <p className="text-[10px] font-black uppercase tracking-[0.42em] text-[#fc2779] mt-1">
                        Wangkhei
                    </p>
                </motion.div>

                {/* FORM BLOCK — card + footer */}
                <motion.div
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
                    className="mb-auto md:mb-0 w-full flex flex-col items-center md:items-stretch md:px-8 md:py-8 lg:px-10 md:justify-center"
                >
                    <div className="relative w-full max-w-[400px] mx-auto bg-white rounded-[1.75rem] border border-pink-50/70 p-5 shadow-[0_24px_80px_-24px_rgba(252,39,121,0.25)] md:p-6 overflow-hidden">
                        {redirectDest && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.2 }}
                                role="status"
                                aria-live="polite"
                                data-auth-redirecting
                                className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/95 p-6 text-center backdrop-blur-md"
                            >
                                <div className="relative flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#fc2779] to-[#d91d64] text-white shadow-md shadow-pink-200/80 ring-4 ring-pink-50">
                                    <Check className="h-5 w-5 stroke-[2.75]" />
                                </div>
                                <p className="mt-4 text-base font-black tracking-tight text-slate-900">
                                    Signed in!
                                </p>
                                <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#fc2779]" />
                                    Returning to store…
                                </div>
                                <Link
                                    href={redirectDest}
                                    className="mt-5 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-[11px] font-semibold text-slate-600 transition-colors hover:border-[#fc2779]/40 hover:text-[#fc2779]"
                                >
                                    Continue <ArrowRight className="h-3 w-3" />
                                </Link>
                            </motion.div>
                        )}

                        {/* MODE TOGGLE */}
                        <div
                            role="tablist"
                            aria-label="Account access mode"
                            className="flex bg-slate-50/80 rounded-2xl p-1 mb-4 border border-slate-100"
                        >
                            {(['login', 'signup'] as const).map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    role="tab"
                                    aria-selected={mode === m}
                                    onClick={() => setMode(m)}
                                    disabled={loading}
                                    className={`flex-1 py-2 text-[11px] font-black uppercase tracking-widest rounded-xl transition-all ${
                                        mode === m
                                            ? 'bg-[#fc2779] text-white shadow-sm shadow-pink-200'
                                            : 'text-slate-400 hover:text-slate-600'
                                    } ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
                                >
                                    {m === 'login' ? 'Log In' : 'Sign Up'}
                                </button>
                            ))}
                        </div>

                        <form onSubmit={handleAuth} className="space-y-2.5">
                            {mode === 'signup' && (
                                <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    className="space-y-2.5"
                                >
                                    <div className="relative">
                                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input name="fullName" autoComplete="name" placeholder="Full name" className="h-11 pl-10 rounded-xl border-slate-200 bg-white text-[13px] font-medium placeholder:text-slate-400 focus:border-[#fc2779] focus:ring-4 focus:ring-pink-100 transition-all" required />
                                    </div>
                                    <div className="relative">
                                        <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="Phone number" className="h-11 pl-10 rounded-xl border-slate-200 bg-white text-[13px] font-medium placeholder:text-slate-400 focus:border-[#fc2779] focus:ring-4 focus:ring-pink-100 transition-all" required />
                                    </div>
                                    <div className="relative">
                                        <Gift className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input
                                            name="referralCode"
                                            autoComplete="off"
                                            value={referralCode}
                                            onChange={(e) => persistReferralInput(e.target.value)}
                                            placeholder="Referral code (optional)"
                                            className="h-11 pl-10 rounded-xl border-slate-200 bg-white text-[13px] font-medium uppercase placeholder:normal-case placeholder:text-slate-400 focus:border-[#fc2779] focus:ring-4 focus:ring-pink-100 transition-all"
                                        />
                                    </div>
                                </motion.div>
                            )}

                            <div className="relative">
                                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                <Input name="email" type="email" inputMode="email" autoComplete="email" placeholder="Email address" className="h-11 pl-10 rounded-xl border-slate-200 bg-white text-[13px] font-medium placeholder:text-slate-400 focus:border-[#fc2779] focus:ring-4 focus:ring-pink-100 transition-all" required />
                            </div>

                            <div className="relative">
                                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                <Input
                                    name="password"
                                    type={showPassword ? "text" : "password"}
                                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                                    placeholder="Password"
                                    className="h-11 pl-10 pr-10 rounded-xl border-slate-200 bg-white text-[13px] font-medium placeholder:text-slate-400 focus:border-[#fc2779] focus:ring-4 focus:ring-pink-100 transition-all"
                                    required
                                />
                                <button
                                    type="button"
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#fc2779] transition-colors"
                                >
                                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>

                            {mode === 'login' && (
                                <div className="text-right -mt-0.5">
                                    <Link href="/forgot-password" className="text-[11px] font-bold text-[#fc2779] hover:text-[#d91d64]">
                                        Forgot password?
                                    </Link>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full h-11 mt-1 rounded-xl bg-[#fc2779] text-white hover:bg-[#d91d64] transition-all font-black uppercase tracking-widest text-[11px] flex items-center justify-center gap-2 shadow-lg shadow-pink-200/60 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {loading ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    <>{mode === 'login' ? 'Log In' : 'Create Account'} <ArrowRight className="w-4 h-4" /></>
                                )}
                            </button>
                        </form>

                        {/* DIVIDER */}
                        <div className="flex items-center gap-3 my-4">
                            <div className="flex-1 h-px bg-slate-200" />
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">or</span>
                            <div className="flex-1 h-px bg-slate-200" />
                        </div>

                        {/* SOCIAL LOGIN */}
                        {(!isCapacitor || capPlatform === 'ios') && (
                            <button
                                type="button"
                                onClick={() => runSocial('apple', handleAppleLogin)}
                                disabled={loading || socialBusy !== null}
                                aria-busy={socialBusy === 'apple'}
                                className="w-full h-11 mb-2.5 rounded-xl bg-black text-white hover:bg-slate-800 transition-all font-semibold text-[13px] flex items-center justify-center gap-3 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {socialBusy === 'apple' ? <Loader2 className="w-4 h-4 animate-spin" /> : (
                                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                        <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.53 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
                                    </svg>
                                )}
                                {socialBusy === 'apple' ? 'Connecting to Apple…' : 'Continue with Apple'}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => runSocial('google', handleGoogleLogin)}
                            disabled={loading || socialBusy !== null}
                            aria-busy={socialBusy === 'google'}
                            className="w-full h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 transition-all font-semibold text-[13px] text-slate-700 flex items-center justify-center gap-3 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {socialBusy === 'google' ? <Loader2 className="w-4 h-4 animate-spin text-slate-500" /> : (
                                <svg className="w-4 h-4" viewBox="0 0 24 24">
                                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
                                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                                </svg>
                            )}
                            {socialBusy === 'google' ? (socialStatus || 'Connecting to Google…') : 'Continue with Google'}
                        </button>
                    </div>

                    {/* FOOTER */}
                    <motion.p
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.6, delay: 0.3 }}
                        className="mt-4 md:mt-0 py-1 md:py-5 text-center text-[9px] font-bold text-slate-300 uppercase tracking-[0.4em] w-full max-w-[400px] mx-auto"
                    >
                        The Makeup Store Wangkhei &copy; 2026
                    </motion.p>
                </motion.div>
            </div>
        </div>
    )
}
