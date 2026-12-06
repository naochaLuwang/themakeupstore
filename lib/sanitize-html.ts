const DANGEROUS_CONTAINER_TAGS =
    /<\s*(script|style|iframe|object|embed|svg|math|form|textarea|select|option|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi
const DANGEROUS_STANDALONE_TAGS =
    /<\s*\/?\s*(script|style|iframe|object|embed|svg|math|form|input|button|meta|link|base|textarea|select|option|template)\b[^>]*>/gi
const EVENT_HANDLER_ATTRS = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi
const DANGEROUS_PROTOCOLS = /\b(href|src|xlink:href|formaction|action)\s*=\s*(["'])\s*(?:javascript:|vbscript:|data:(?!image\/(?:png|jpe?g|gif|webp|avif);base64,))[\s\S]*?\2/gi
const UNQUOTED_DANGEROUS_PROTOCOLS = /\b(href|src|xlink:href|formaction|action)\s*=\s*(?:javascript:|vbscript:|data:)[^\s>]*/gi
const UNSAFE_STYLE_EXPR = /\s+style\s*=\s*(["'])[\s\S]*?(?:expression\s*\(|javascript:|url\s*\(\s*['"]?\s*javascript:)[\s\S]*?\1/gi

/**
 * Strips executable markup, inline event handlers, and scriptable URI schemes
 * from stored product/job HTML before passing it to dangerouslySetInnerHTML.
 */
export function sanitizeRichHtml(rawHtml: string | null | undefined): string {
    if (!rawHtml) return ""
    let clean = String(rawHtml)
    clean = clean.replace(DANGEROUS_CONTAINER_TAGS, "")
    clean = clean.replace(DANGEROUS_STANDALONE_TAGS, "")
    clean = clean.replace(EVENT_HANDLER_ATTRS, "")
    clean = clean.replace(DANGEROUS_PROTOCOLS, '$1="#"')
    clean = clean.replace(UNQUOTED_DANGEROUS_PROTOCOLS, '$1="#"')
    clean = clean.replace(UNSAFE_STYLE_EXPR, "")
    return clean.trim()
}
