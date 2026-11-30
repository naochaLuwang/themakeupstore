import { type EmailOtpType } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { safeReturnPath } from '@/lib/storefront-navigation'
import { createClient } from '@/utils/supabase/server'

export async function GET(request: Request) {
    const requestUrl = new URL(request.url)
    const tokenHash = requestUrl.searchParams.get('token_hash')
    const type = requestUrl.searchParams.get('type') as EmailOtpType | null
    const code = requestUrl.searchParams.get('code')
    const next = safeReturnPath(requestUrl.searchParams.get('next'), '/reset-password')
    // Behind Hostinger, request.url reflects the internal bind host (0.0.0.0:3000), so use the canonical site origin.
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(requestUrl.hostname)
    const origin = local && process.env.NODE_ENV !== 'production'
        ? requestUrl.origin
        : new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://themakeupstorewangkhei.com').origin
    const supabase = await createClient()

    const result = tokenHash && type
        ? await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
        : code
            ? await supabase.auth.exchangeCodeForSession(code)
            : { error: { message: 'Missing recovery token' } }

    if (!result.error) return NextResponse.redirect(new URL(next, origin))

    return NextResponse.redirect(new URL('/login?error=auth-recovery-failed', origin))
}
