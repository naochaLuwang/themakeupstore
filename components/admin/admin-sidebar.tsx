"use client"

import { adminConfig } from "@/config/admin"
import {
    filterSidebarGroups,
    resolveActiveHref,
    type SidebarCounts,
} from "@/lib/admin-sidebar-utils"
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    useSidebar,
} from "@/components/ui/sidebar"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronDown, ExternalLink, LogOut, Plus, Search, X } from "lucide-react"
import { createClient } from "@/utils/supabase/client"
import { toast } from "sonner"
import { useEffect, useMemo, useRef, useState } from "react"

export function AdminSidebar({ counts = {} }: { counts?: SidebarCounts }) {
    const supabase = createClient()
    const { isMobile, setOpenMobile, state } = useSidebar()
    const pathname = usePathname()
    const [search, setSearch] = useState("")
    const [toggledGroups, setToggledGroups] = useState<Record<string, boolean>>({})
    const searchInputRef = useRef<HTMLInputElement>(null)

    const isIconCollapsed = !isMobile && state === "collapsed"

    const activeHref = useMemo(
        () => resolveActiveHref(pathname, adminConfig.navItems),
        [pathname]
    )

    const activeGroupId = useMemo(
        () => adminConfig.navGroups.find((group) => group.items.some((item) => item.href === activeHref))?.id,
        [activeHref]
    )

    const filteredGroups = useMemo(
        () => filterSidebarGroups(adminConfig.navGroups, search),
        [search]
    )

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (isIconCollapsed) return

            const isModK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k"
            const target = event.target as HTMLElement | null
            const isTypingField =
                target?.tagName === "INPUT" ||
                target?.tagName === "TEXTAREA" ||
                target?.tagName === "SELECT" ||
                target?.isContentEditable

            if (isModK || (event.key === "/" && !isTypingField)) {
                event.preventDefault()
                searchInputRef.current?.focus()
            }
        }

        window.addEventListener("keydown", handleKeyDown)
        return () => window.removeEventListener("keydown", handleKeyDown)
    }, [isIconCollapsed])

    const handleNavClick = () => {
        if (isMobile) setOpenMobile(false)
    }

    const handleSignOut = async () => {
        const { error } = await supabase.auth.signOut()
        if (error) {
            toast.error("Error signing out")
        } else {
            toast.success("Signed out successfully")
            window.location.href = "/login"
        }
    }

    const toggleGroup = (groupId: string, currentlyExpanded: boolean) => {
        setToggledGroups((prev) => ({
            ...prev,
            [groupId]: !currentlyExpanded,
        }))
    }

    const isSearching = search.trim().length > 0

    return (
        <Sidebar collapsible="icon">
            <SidebarHeader className="border-b border-slate-200 bg-white px-4 py-5 space-y-4 group-data-[collapsible=icon]:px-2 group-data-[collapsible=icon]:py-3 group-data-[collapsible=icon]:space-y-0">
                <div className="flex items-center justify-between group-data-[collapsible=icon]:justify-center">
                    <Link
                        href="/admin"
                        onClick={handleNavClick}
                        className="flex items-center gap-2.5 min-w-0"
                    >
                        <div className="h-8 w-8 shrink-0 rounded-lg bg-pink-700 text-white font-black text-base flex items-center justify-center shadow-xs">
                            M
                        </div>
                        <div className="min-w-0 group-data-[collapsible=icon]:hidden">
                            <div className="font-semibold text-sm text-slate-900 truncate">The Makeup Store</div>
                            <div className="text-xs font-medium text-slate-500 tracking-normal">Admin Panel</div>
                        </div>
                    </Link>
                    <Link
                        href="/"
                        target="_blank"
                        className="flex items-center gap-1.5 text-xs font-semibold tracking-normal text-slate-500 hover:text-sidebar-foreground transition-colors group-data-[collapsible=icon]:hidden"
                    >
                        Store
                        <ExternalLink className="h-4 w-4 stroke-[1.5]" />
                    </Link>
                </div>

                {/* Search */}
                <div className="relative group-data-[collapsible=icon]:hidden">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 stroke-[1.5]" />
                    <input
                        ref={searchInputRef}
                        type="text"
                        placeholder="Search menus..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Escape" && search) {
                                setSearch("")
                            }
                        }}
                        aria-label="Search admin menus"
                        className="w-full h-10 pl-9 pr-12 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-pink-600 focus:ring-1 focus:ring-pink-600/20 transition-colors"
                    />
                    {search ? (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch("")
                                searchInputRef.current?.focus()
                            }}
                            aria-label="Clear menu search"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 flex items-center justify-center transition-colors"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    ) : (
                        <kbd className="pointer-events-none hidden md:inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2">
                            ⌘K
                        </kbd>
                    )}
                </div>
            </SidebarHeader>

            <SidebarContent className="bg-white px-2 py-3 space-y-3 group-data-[collapsible=icon]:space-y-1">
                {isIconCollapsed ? (
                    <SidebarMenu className="gap-1">
                        {adminConfig.navItems.map((item) => {
                            const active = activeHref === item.href
                            const badgeCount = item.badgeKey ? counts[item.badgeKey] ?? 0 : 0
                            return (
                                <SidebarMenuItem key={item.href}>
                                    <SidebarMenuButton
                                        asChild
                                        tooltip={badgeCount > 0 ? `${item.title} (${badgeCount})` : item.title}
                                        isActive={active}
                                        className="h-9 font-medium rounded-lg border-l-2 border-l-transparent data-[active=true]:border-l-pink-700 data-[active=true]:bg-pink-50 data-[active=true]:text-pink-700 transition-colors relative"
                                    >
                                        <Link href={item.href} onClick={handleNavClick}>
                                            <item.icon className={`h-4 w-4 shrink-0 stroke-[1.5] ${active ? "text-pink-700" : "text-slate-500"}`} />
                                            <span>{item.title}</span>
                                        </Link>
                                    </SidebarMenuButton>
                                    {badgeCount > 0 && (
                                        <span className="pointer-events-none absolute right-1 top-1 h-2 w-2 rounded-full bg-pink-600 ring-2 ring-white" />
                                    )}
                                </SidebarMenuItem>
                            )
                        })}
                    </SidebarMenu>
                ) : (
                    filteredGroups.map((group) => {
                        const isExpanded =
                            isSearching ||
                            (toggledGroups[group.id] ?? (group.defaultOpen !== false || group.id === activeGroupId))

                        return (
                            <div key={group.id} className="space-y-1">
                                <button
                                    type="button"
                                    onClick={() => toggleGroup(group.id, isExpanded)}
                                    aria-expanded={isExpanded}
                                    className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 transition-colors"
                                >
                                    <span>{group.label}</span>
                                    <ChevronDown
                                        className={`h-3.5 w-3.5 transition-transform duration-150 ${isExpanded ? "" : "-rotate-90"}`}
                                    />
                                </button>

                                {isExpanded && (
                                    <SidebarMenu className="gap-0.5">
                                        {group.items.map((item) => {
                                            const active = activeHref === item.href
                                            const badgeCount = item.badgeKey ? counts[item.badgeKey] ?? 0 : 0
                                            const hasQuickCreate = Boolean(item.quickCreateHref)

                                            return (
                                                <SidebarMenuItem key={item.href} className="group/menu-item relative">
                                                    <SidebarMenuButton
                                                        asChild
                                                        tooltip={item.title}
                                                        isActive={active}
                                                        className={`${isMobile ? "h-11 text-sm" : "h-9 text-[13px]"} ${hasQuickCreate ? "pr-8" : ""} font-medium rounded-lg border-l-2 border-l-transparent data-[active=true]:border-l-pink-700 data-[active=true]:bg-pink-50 data-[active=true]:text-pink-700 data-[active=true]:font-semibold transition-colors`}
                                                    >
                                                        <Link href={item.href} onClick={handleNavClick}>
                                                            <item.icon
                                                                className={`h-4 w-4 shrink-0 stroke-[1.5] ${active ? "text-pink-700" : "text-slate-500"}`}
                                                            />
                                                            <span className="truncate flex-1">{item.title}</span>
                                                            {badgeCount > 0 && (
                                                                <span
                                                                    className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                                                                        active
                                                                            ? "bg-pink-700 text-white"
                                                                            : "bg-pink-100 text-pink-700"
                                                                    }`}
                                                                >
                                                                    {badgeCount > 99 ? "99+" : badgeCount}
                                                                </span>
                                                            )}
                                                        </Link>
                                                    </SidebarMenuButton>
                                                    {item.quickCreateHref && (
                                                        <Link
                                                            href={item.quickCreateHref}
                                                            onClick={handleNavClick}
                                                            title={item.quickCreateLabel || `Create ${item.title}`}
                                                            aria-label={item.quickCreateLabel || `Create ${item.title}`}
                                                            className="absolute right-1.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded-md text-slate-400 hover:text-pink-700 hover:bg-pink-100/70 flex items-center justify-center transition-colors opacity-70 md:opacity-0 md:group-hover/menu-item:opacity-100 md:focus:opacity-100"
                                                        >
                                                            <Plus className="h-3.5 w-3.5" />
                                                        </Link>
                                                    )}
                                                </SidebarMenuItem>
                                            )
                                        })}
                                    </SidebarMenu>
                                )}
                            </div>
                        )
                    })
                )}

                {!isIconCollapsed && filteredGroups.length === 0 && (
                    <div className="px-4 py-8 text-center space-y-2">
                        <p className="text-xs text-slate-500 font-medium">
                            No menus match &ldquo;{search}&rdquo;
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setSearch("")
                                searchInputRef.current?.focus()
                            }}
                            className="text-xs font-semibold text-pink-700 hover:text-pink-800"
                        >
                            Clear search
                        </button>
                    </div>
                )}
            </SidebarContent>

            <SidebarFooter className="border-t border-slate-200 bg-white p-3 group-data-[collapsible=icon]:p-2">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton
                            onClick={handleSignOut}
                            tooltip="Sign Out"
                            className="text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                        >
                            <LogOut className="h-4 w-4 shrink-0 stroke-[1.5]" />
                            <span>Sign Out</span>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
        </Sidebar>
    )
}
