import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { OrderNotification } from "@/components/admin/order-notification"
import { SidebarProvider, SidebarTrigger, SidebarInset } from "@/components/ui/sidebar"
import { createClient } from "@/utils/supabase/server"
import { redirect } from "next/navigation"
import { Separator } from "@/components/ui/separator"
import type { SidebarCounts } from "@/lib/admin-sidebar-utils"

export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const supabase = await createClient()

    // 1. Security Check
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect("/login")

    const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, is_admin, user_type, deleted_at")
        .eq("id", user.id)
        .single()

    const isAdmin = (profile?.is_admin || profile?.user_type === 'admin') && !profile?.deleted_at;
    if (!isAdmin) {
        redirect("/403")
    }

    let sidebarCounts: SidebarCounts = {}
    try {
        const [ordersRes, returnsRes, reviewsRes, messagesRes, qaRes] = await Promise.all([
            supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
            supabase.from("return_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
            supabase.from("product_reviews").select("id", { count: "exact", head: true }).eq("is_approved", false),
            supabase.from("contact_messages").select("id", { count: "exact", head: true }).eq("status", "unread"),
            supabase.from("product_questions").select("id", { count: "exact", head: true }).eq("is_published", true).is("answer", null),
        ])
        sidebarCounts = {
            orders: ordersRes.count ?? 0,
            returns: returnsRes.count ?? 0,
            reviews: reviewsRes.count ?? 0,
            messages: messagesRes.count ?? 0,
            qa: qaRes.count ?? 0,
        }
    } catch {
        sidebarCounts = {}
    }

    return (
        <SidebarProvider className="min-w-0 bg-slate-50 print:bg-white">
            <div className="print:hidden">
                <AdminSidebar counts={sidebarCounts} />
            </div>
            <SidebarInset className="min-w-0 bg-slate-50 print:bg-white">
                {/* Header Bar */}
                <header
                    style={{ paddingTop: "var(--safe-area-inset-top, env(safe-area-inset-top, 0px))" }}
                    className="sticky top-0 z-20 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur-sm print:hidden"
                >
                    <div className="flex h-14 sm:h-16 items-center gap-3 px-4 sm:px-6">
                        <SidebarTrigger
                            aria-label="Open admin menu"
                            className="h-11 w-11 md:h-9 md:w-9 -ml-1 rounded-xl border border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100 active:scale-95 transition-all shrink-0 [&_svg]:!size-5 md:[&_svg]:!size-4"
                        />
                        <Separator orientation="vertical" className="mr-2 h-4 hidden sm:block" />
                        <div className="flex-1 flex justify-between items-center min-w-0">
                            <h2 className="text-sm font-semibold text-slate-700 truncate">Admin Dashboard</h2>

                            {/* Displaying logged in user name */}
                            <div className="flex items-center gap-3">
                                <OrderNotification />
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-slate-500 font-medium">
                                        Hello, {profile.full_name?.split(' ')[0] || 'Admin'}
                                    </span>
                                    <div className="h-2 w-2 rounded-full bg-green-500" />
                                </div>
                            </div>
                        </div>
                    </div>
                </header>

                {/* Page Content */}
                <main className="min-w-0 flex-1 bg-slate-50/70 p-4 sm:p-6 lg:p-8">
                    <div className="mx-auto w-full min-w-0 max-w-[1440px]">
                        {children}
                    </div>
                </main>
            </SidebarInset>
        </SidebarProvider>
    )
}
