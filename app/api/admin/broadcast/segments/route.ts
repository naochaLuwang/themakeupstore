import { NextResponse } from "next/server"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import {
  BROADCAST_SEGMENTS,
  resolveBroadcastSegmentUserIds,
  summarizeBroadcastHistory,
} from "@/lib/broadcast-segments"

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data: profile } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", user.id)
      .single()

    if (!profile?.is_admin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const db = await createAdminClient()
    const [segmentCountsEntries, historyRows] = await Promise.all([
      Promise.all(
        BROADCAST_SEGMENTS.map(async (seg) => {
          const ids = await resolveBroadcastSegmentUserIds(db, seg.id)
          return [seg.id, ids.length] as const
        })
      ),
      db
        .from("user_notifications")
        .select("title, body, link_url, image_url, is_read, created_at")
        .eq("type", "broadcast")
        .order("created_at", { ascending: false })
        .limit(400),
    ])

    const counts = Object.fromEntries(segmentCountsEntries)
    const history = summarizeBroadcastHistory(historyRows.data || [], 10)

    return NextResponse.json({ success: true, counts, history })
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to load broadcast insights" },
      { status: 500 }
    )
  }
}
