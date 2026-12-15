import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { NextResponse } from "next/server"
import { rateLimit } from "@/lib/rate-limit"
import { safePushUrl } from "@/lib/push-url"
import { cleanNotificationImageUrl, recordUserNotifications } from "@/lib/user-notifications"
import { isBroadcastSegmentId, resolveBroadcastSegmentUserIds } from "@/lib/broadcast-segments"

const broadcastLimiter = rateLimit("admin-broadcast", { windowMs: 60_000, max: 10 })

function cleanString(value: unknown, max: number): string {
    if (typeof value !== "string") return ""
    return value.trim().slice(0, max)
}

function isSafeUrl(url: string): boolean {
    if (!url) return true
    return !!safePushUrl(url)
}

export async function POST(req: Request) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            return NextResponse.json({ error: "Authentication required" }, { status: 401 })
        }

        const { data: profile } = await supabase
            .from('profiles')
            .select('is_admin, user_type, deleted_at')
            .eq('id', user.id)
            .single()

        if (profile?.deleted_at || (!profile?.is_admin && profile?.user_type !== 'admin')) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
        }

        const limit = broadcastLimiter.check(user.id)
        if (!limit.success) {
            return NextResponse.json(
                { success: false, error: "Too many broadcasts — wait a minute and try again." },
                { status: 429 }
            )
        }

        const raw = await req.json()
        const title = cleanString(raw.title, 120)
        const body = cleanString(raw.body, 600)
        const url = cleanString(raw.url, 2048)
        const rawImageUrl = cleanString(raw.imageUrl, 2048)
        const imageUrl = cleanNotificationImageUrl(rawImageUrl)
        const segment = isBroadcastSegmentId(raw.segment) ? raw.segment : null
        const targetUserIds = Array.isArray(raw.targetUserIds) ? raw.targetUserIds : []

        if (!title || !body) {
            return NextResponse.json(
                { success: false, error: "Title and message are required." },
                { status: 400 }
            )
        }
        if (!isSafeUrl(url)) {
            return NextResponse.json(
                { success: false, error: "Invalid notification link." },
                { status: 400 }
            )
        }
        if (rawImageUrl && !imageUrl) {
            return NextResponse.json(
                { success: false, error: "Notification image must be a valid https:// URL." },
                { status: 400 }
            )
        }

        const adminDb = await createAdminClient()

        let resolvedTargetIds: string[] | null = null
        if (segment) {
            resolvedTargetIds = await resolveBroadcastSegmentUserIds(adminDb, segment)
        } else if (targetUserIds.length > 0) {
            resolvedTargetIds = targetUserIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
        }

        if (resolvedTargetIds !== null) {
            if (resolvedTargetIds.length === 0) {
                return NextResponse.json({ success: true, totalDevices: 0, userCount: 0, targeted: true, details: "No customers found in this audience." })
            }

            const [{ data: profiles }, { data: targetTokens, error: tokenErr }] = await Promise.all([
                adminDb.from('profiles').select('id, full_name').in('id', resolvedTargetIds),
                adminDb.from('push_subscriptions').select('fcm_token, user_id').not('fcm_token', 'is', null).in('user_id', resolvedTargetIds),
            ])

            if (tokenErr) {
                return NextResponse.json({ success: false, error: "Target token lookup failed" }, { status: 500 })
            }

            const fcmTokens = (targetTokens || []).map((s: { fcm_token: string | null }) => s.fcm_token).filter(Boolean) as string[]
            let sentCount = 0
            let failedCount = 0
            if (fcmTokens.length > 0) {
                const { sendFcmMulticast } = await import('@/lib/fcm-send')
                const result = await sendFcmMulticast(
                    fcmTokens,
                    title || "Broadcast",
                    body || "New Message",
                    url || "/",
                    imageUrl || undefined
                )
                sentCount = result.sentCount
                failedCount = result.failedCount
                if (result.invalidTokens.length > 0) {
                    await adminDb.from('push_subscriptions').delete().in('fcm_token', result.invalidTokens)
                }
            }

            await recordUserNotifications(adminDb, resolvedTargetIds, {
                title,
                body,
                type: "broadcast",
                linkUrl: url || "/",
                imageUrl,
            })

            const targetNames = (profiles || []).map((p: { full_name: string | null }) => p.full_name).filter(Boolean)

            return NextResponse.json({
                success: true,
                totalDevices: sentCount,
                failedDevices: failedCount,
                targeted: true,
                segment,
                userCount: resolvedTargetIds.length,
                users: [...new Set(targetNames)].slice(0, 15),
                details: `TARGETED: SAVED TO ${resolvedTargetIds.length} INBOX(ES), PUSHED TO ${sentCount} DEVICE(S)`
            })
        }

        const { data: subs, error: subError } = await adminDb
            .from('push_subscriptions')
            .select('fcm_token, user_id')
            .not('fcm_token', 'is', null)

        if (subError || !subs) {
            return NextResponse.json({ success: false, error: "Database unreachable" }, { status: 500 })
        }

        const fcmTokens = subs.map((s: { fcm_token: string | null }) => s.fcm_token).filter(Boolean) as string[]

        if (fcmTokens.length === 0) {
            return NextResponse.json({ success: true, totalDevices: 0, details: "No FCM devices found" })
        }

        const { sendFcmMulticast } = await import('@/lib/fcm-send')
        const result = await sendFcmMulticast(
            fcmTokens,
            title || "Broadcast",
            body || "New Message",
            url || "/",
            imageUrl || undefined
        )

        const broadcastUserIds = [...new Set(subs.map((s: { user_id: string | null }) => s.user_id).filter(Boolean))] as string[]
        await recordUserNotifications(adminDb, broadcastUserIds, {
            title,
            body,
            type: "broadcast",
            linkUrl: url || "/",
            imageUrl,
        })

        if (result.invalidTokens.length > 0) {
            await adminDb.from('push_subscriptions').delete().in('fcm_token', result.invalidTokens)
        }

        return NextResponse.json({
            success: true,
            totalDevices: result.sentCount,
            failedDevices: result.failedCount,
            details: `SUCCESS: ${result.sentCount} DEVICES REACHED`
        })
    } catch (err: unknown) {
        console.error('Broadcast error:', err)
        return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "Internal server error" }, { status: 500 })
    }
}
