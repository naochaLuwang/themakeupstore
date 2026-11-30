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
    const supabase = await createClient()

    const result = tokenHash && type
        ? await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
        : code
            ? await supabase.auth.exchangeCodeForSession(code)
            : { error: { message: 'Missing recovery token' } }

    if (!result.error) return NextResponse.redirect(new URL(next, requestUrl.origin))

    return NextResponse.redirect(new URL('/login?error=auth-recovery-failed', requestUrl.origin))
}
