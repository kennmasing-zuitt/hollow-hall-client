// The emailed link is /reset-password#token=<43 characters>. A fragment is never sent in an HTTP
// request, a server log or a Referer, but it stays in the address bar and in browser history.
// So the page takes the token out at once: it reads it, removes the fragment from the address
// (replaceState adds no history entry) and hands the token back. The caller keeps it in a local
// variable and sends it only in the POST body. Returns "" when the link carries no token.
export function takeResetToken(location, history) {
    const hash = String(location.hash ?? "");
    if (!hash) return "";
    const token = new URLSearchParams(hash.slice(1)).get("token") ?? "";
    // Any fragment goes, not only a good one.
    history.replaceState(history.state, "", location.pathname + location.search);
    return token;
}
