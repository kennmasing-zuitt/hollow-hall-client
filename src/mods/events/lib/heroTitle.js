// Figma sets the big hollow titles on two lines: split at the space nearest the middle
// ("WAKAS AT" / "SIMULA"). A one-word title stays on one line.
export function splitTitle(title) {
    const text = String(title ?? "")
        .trim()
        .replace(/\s+/g, " ");
    const middle = text.length / 2;
    let at = -1;
    for (let i = 0; i < text.length; i += 1) {
        if (text[i] === " " && (at < 0 || Math.abs(i - middle) < Math.abs(at - middle))) {
            at = i;
        }
    }
    return at < 0 ? [text] : [text.slice(0, at), text.slice(at + 1)];
}
