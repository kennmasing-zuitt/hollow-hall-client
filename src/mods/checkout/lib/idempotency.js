// One key per intent to make a hold: the same key is sent again when an answer is lost, so
// the server hands back the hold it already made (200) instead of making a second one.
// The server accepts 1 to 100 characters (Idempotency-Key, holds module).
export function newIdempotencyKey() {
    const uuid = globalThis.crypto?.randomUUID?.();
    if (uuid) return uuid;
    // Browsers without randomUUID, and jsdom: random enough for one user's own holds.
    const part = () => Math.random().toString(36).slice(2, 10);
    return `hold-${Date.now().toString(36)}-${part()}${part()}`;
}
