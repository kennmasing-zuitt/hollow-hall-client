// Only follow redirects that stay inside this app: a path that starts with a
// single "/". Anything else ("//evil.com", "https://x", "/\evil") uses the fallback.
export function safeRedirect(value, fallback = "/") {
    if (typeof value !== "string") return fallback;
    if (!value.startsWith("/") || value.startsWith("//")) return fallback;
    if (value.includes("\\")) return fallback;
    if ([...value].some((char) => char.charCodeAt(0) < 32)) return fallback;
    return value;
}
