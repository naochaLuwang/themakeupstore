import { safeReturnPath } from '@/lib/storefront-navigation'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
    // This read-only guest endpoint validates its own session. Avoid a duplicate auth round trip.
    if (request.nextUrl.pathname === '/api/products/search' || request.nextUrl.pathname === '/api/cart/quote' || /^\/api\/offers\/[^/]+\/products$/.test(request.nextUrl.pathname)) return NextResponse.next({ request })
    let supabaseResponse = NextResponse.next({
        request,
    })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() { return request.cookies.getAll() },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                    supabaseResponse = NextResponse.next({ request })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    )
                },
            },
        }
    )

    const path = request.nextUrl.pathname;
    const isPublicApi =
        path === '/api/cart/quote' ||
        path === '/api/cart/shared' ||
        path === '/api/webhooks/razorpay' ||
        path === '/api/products/search' ||
        path === '/api/mcp' ||
        path === '/api/markdown' ||
        path.startsWith('/api/labels-verify') ||
        /^\/api\/offers\/[^/]+\/products$/.test(path);

    const requiresAuth =
        path.startsWith('/admin') ||
        (path.startsWith('/wholesale') && !path.startsWith('/wholesale/register')) ||
        path.startsWith('/profile') ||
        path.startsWith('/checkout') ||
        path.startsWith('/rewards') ||
        path.startsWith('/wallet') ||
        path.startsWith('/pos') ||
        path.startsWith('/track') ||
        (path.startsWith('/api/') && !isPublicApi);

    const loginUrl = () => {
        const url = new URL('/login', request.url)
        url.searchParams.set('next', safeReturnPath(request.nextUrl.pathname + request.nextUrl.search))
        return url
    }

    let user = null
    try {
        const { data } = await supabase.auth.getUser()
        user = data.user
    } catch {
        // A stale session must not block public browsing or erase unrelated cookies.
        const response = requiresAuth ? NextResponse.redirect(loginUrl()) : supabaseResponse
        request.cookies.getAll().forEach(({ name }) => {
            if (name.startsWith('sb-')) response.cookies.set(name, '', { maxAge: 0 })
        })
        return response
    }

    // --- ADMIN & WHOLESALE PROTECTION ---
    if (path.startsWith('/admin') || path.startsWith('/wholesale/portal')) {
        if (!user) {
            return NextResponse.redirect(loginUrl())
        }

        // Fetch profile data once for all role-based checks
        const { data: profile } = await supabase
            .from('profiles')
            .select('user_type, is_admin, deleted_at')
            .eq('id', user.id)
            .single()

        if (profile?.deleted_at) {
            return NextResponse.redirect(new URL('/403', request.url))
        }

        // 1. Check Admin Access (Check both columns to be safe)
        if (path.startsWith('/admin')) {
            if (profile?.user_type !== 'admin' && !profile?.is_admin) {
                return NextResponse.redirect(new URL('/403', request.url))
            }
        }

        // 2. Check Wholesale Access
        if (path.startsWith('/wholesale/portal')) {
            if (profile?.user_type !== 'wholesale' && !profile?.is_admin && profile?.user_type !== 'admin') {
                return NextResponse.redirect(new URL('/wholesale/register', request.url))
            }
        }
    }



    if (!user && requiresAuth) {
        return NextResponse.redirect(loginUrl())
    }

    return supabaseResponse
}
