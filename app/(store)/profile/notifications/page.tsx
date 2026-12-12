import { createClient } from "@/utils/supabase/server";
import { NotificationSettings } from "@/components/profile/NotificationSettings";
import { NotificationsInbox } from "@/components/store/notifications-inbox";
import { WatchedStockAlerts } from "@/components/store/watched-stock-alerts";
import { getMyStockAlerts } from "@/app/actions/stock-alerts";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export default async function NotificationsPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-white px-6 text-center">
                <div className="max-w-sm">
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Notifications</h1>
                    <p className="mt-2 text-sm text-slate-500">Log in to see your order updates, rewards and restock alerts.</p>
                    <Link
                        href="/login"
                        className="mt-5 inline-flex rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
                    >
                        Log in
                    </Link>
                </div>
            </div>
        );
    }

    const [{ data: inboxRows }, { count: unreadCount }, stockAlerts] = await Promise.all([
        supabase
            .from("user_notifications")
            .select("id, title, body, type, link_url, image_url, is_read, created_at")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(40),
        supabase
            .from("user_notifications")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id)
            .eq("is_read", false),
        getMyStockAlerts().catch(() => []),
    ]);

    return (
        <div className="min-h-screen bg-white pb-16">
            <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
                <Link
                    href="/profile"
                    className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900"
                >
                    <ArrowLeft className="h-4 w-4" />
                    Profile
                </Link>

                <header className="mt-6 border-b border-slate-200 pb-5">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                        <div>
                            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Notifications</h1>
                            <p className="mt-1 text-sm text-slate-500">Order updates, rewards, offers and restock alerts.</p>
                        </div>
                        <p className="text-sm text-slate-500">
                            {unreadCount ?? 0} unread · {stockAlerts.length} restock alert{stockAlerts.length === 1 ? "" : "s"}
                        </p>
                    </div>
                </header>

                <div className="mt-6 space-y-6">
                    <NotificationsInbox initialNotifications={inboxRows || []} />
                    <WatchedStockAlerts initialAlerts={stockAlerts} />
                    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
                        <NotificationSettings />
                    </section>
                </div>
            </div>
        </div>
    );
}
