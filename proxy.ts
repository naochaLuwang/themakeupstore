import { NextResponse, type NextRequest } from "next/server"
import { updateSession } from "@/utils/supabase/middleware"
import { wantsMarkdownResponse } from "@/lib/site-agent-metadata"

const MARKDOWN_SKIP_PREFIXES = [
  "/api/",
  "/admin",
  "/profile",
  "/checkout",
  "/rewards",
  "/pos",
  "/track",
  "/wholesale",
  "/login",
  "/signup",
  "/auth",
  "/forgot-password",
  "/reset-password",
]

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  if (
    (request.method === "GET" || request.method === "HEAD") &&
    !MARKDOWN_SKIP_PREFIXES.some((prefix) => pathname.startsWith(prefix)) &&
    wantsMarkdownResponse(request.headers.get("accept"))
  ) {
    const markdownUrl = new URL("/api/markdown", request.url)
    markdownUrl.searchParams.set("path", `${pathname}${search}`)
    return NextResponse.rewrite(markdownUrl)
  }

  const response = await updateSession(request)
  if (!pathname.startsWith("/api/")) {
    const currentVary = response.headers.get("vary")
    if (!currentVary) {
      response.headers.set("vary", "Accept")
    } else if (!currentVary.toLowerCase().includes("accept")) {
      response.headers.set("vary", `${currentVary}, Accept`)
    }
  }
  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for static, well-known, and machine discovery files:
     */
    "/((?!_next/static|_next/image|legal|favicon.ico|robots\\.txt|sitemap\\.xml|llms\\.txt|manifest\\.webmanifest|manifest\\.json|\\.well-known|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
