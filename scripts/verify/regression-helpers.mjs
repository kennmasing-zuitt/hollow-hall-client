// Pure helpers of the regression and release evidence (EBS-101 / FE-052): the secret scrubber, the
// mail classifier, the CSV checker, the width list and the archive writer. No browser, no network:
// tests/regression-flows.test.js covers them, regression-flows.mjs and release.mjs use them.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// The six widths of the release evidence: phone, tablet, laptop, and three wide screens.
export const WIDTHS = [390, 768, 1440, 1920, 2560, 3840];

// What must never reach a log, a JSON file or a PR: reset tokens, CSRF tokens, QR secrets, the
// session cookie and Stripe keys. Each pattern has a name so a failing check says which kind it saw.
const SECRET_PATTERNS = [
    ["stripe key", /\b(?:pk|sk|rk)_(?:test|live)_[A-Za-z0-9]+/g],
    ["stripe key", /\b(?:pk|sk|rk)_[A-Za-z0-9]{16,}/g],
    ["qr secret", /HHB1:[A-Za-z0-9._-]{6,}/g],
    ["session cookie", /\bhh\.sid=[^\s;"',]+/g],
    ["cookie header", /\b(?:Set-)?Cookie:\s*[^\n"]+/gi],
    // A token in a URL fragment or query, or as a JSON / header value ("token": "…", X-CSRF-Token: …).
    ["token", /\btoken(?:["']?\s*[:=]\s*["']?)[A-Za-z0-9_\-.]{16,}/gi],
    ["csrf header", /\bX-CSRF-Token["']?\s*[:=]\s*["']?[A-Za-z0-9_\-.]{8,}/gi],
];

// The names of the secret kinds found in `text` (empty when it is clean).
export function findSecrets(text) {
    const source = String(text ?? "");
    return [
        ...new Set(
            SECRET_PATTERNS.filter(([, pattern]) => {
                pattern.lastIndex = 0;
                return pattern.test(source);
            }).map(([name]) => name),
        ),
    ];
}

// `text` with every secret replaced by a marker that names its kind.
export function scrub(text) {
    let out = String(text ?? "");
    for (const [name, pattern] of SECRET_PATTERNS) {
        out = out.replace(pattern, `<${name} removed>`);
    }
    return out;
}

// The three emails the product sends (hollow-hall-server src/mods/email/templates/*): the subject
// says which. Anything else is not an MVP email.
export function classifyMail(message) {
    const subject = String(message?.subject ?? "");
    if (/^Booking confirmed: .+\(HHB-\d{6}-\d{4,}\)$/.test(subject)) return "booking-confirmation";
    if (/^Re: .+\(HHE-\d{6}-\d{4,}\)$/.test(subject)) return "enquiry-reply";
    if (subject === "Reset your Hollow Hall password") return "password-reset";
    return null;
}

// Only addresses the flows made up: never a customer. example.com and *.invalid never deliver.
export function isTestAddress(address) {
    return /@(?:[a-z0-9-]+\.)*example\.com$|\.invalid$/i.test(String(address ?? "").trim());
}

// Splits caught messages into the MVP kinds and the ones that must not be there.
export function auditMail(messages) {
    const kinds = { "booking-confirmation": 0, "enquiry-reply": 0, "password-reset": 0 };
    const strangers = [];
    const badRecipients = [];
    for (const message of messages ?? []) {
        const kind = classifyMail(message);
        if (kind) kinds[kind] += 1;
        else strangers.push(String(message?.subject ?? ""));
        for (const to of message?.to ?? []) if (!isTestAddress(to)) badRecipients.push(to);
    }
    return { kinds, strangers, badRecipients };
}

// The admin Bookings export, checked as a file: the 12 columns, one row per tier, the booking total
// on the first line of a booking only, no QR column and no QR secret anywhere. `rows` is the
// parsed CSV (header first). Returns problems; an empty list is a pass.
export function csvProblems(rows, columns) {
    const problems = [];
    const [header = [], ...body] = rows;
    if (JSON.stringify(header) !== JSON.stringify(columns)) problems.push("the header differs");
    if (header.some((name) => /\bqr\b/i.test(name))) problems.push("a QR column");
    if (findSecrets(rows.flat().join("\n")).length) problems.push("a secret in a cell");
    const totalAt = columns.indexOf("Booking total (PHP)");
    const refAt = columns.indexOf("Booking");
    const seen = new Set();
    for (const row of body) {
        if (row.length !== columns.length) problems.push(`a row has ${row.length} cells`);
        const ref = row[refAt];
        if (!seen.has(ref)) {
            seen.add(ref);
            if (!row[totalAt]) problems.push(`${ref}: no total on its first line`);
        } else if (row[totalAt]) problems.push(`${ref}: a total on a later line`);
    }
    return problems;
}

// A screenshot must never show a scannable booking QR: its payload is HHB1:<ref>.<secret>, and the
// evidence ends up in PR images. `maskQr(page)` injects a style that hides every booking QR and
// returns how many there are and how many are really hidden; `unmaskQr(page)` takes the style off.
export const QR_SELECTOR = '[data-test="booking-qr"]';
export const maskQr = (page) =>
    page.run(`(() => {
        if (!document.getElementById("__qr-mask")) {
            const style = document.createElement("style");
            style.id = "__qr-mask";
            style.textContent = '${QR_SELECTOR}{visibility:hidden !important}';
            document.head.append(style);
        }
        const found = [...document.querySelectorAll('${QR_SELECTOR}')];
        return {
            found: found.length,
            hidden: found.filter((el) => getComputedStyle(el).visibility === "hidden").length,
        };
    })()`);
export const unmaskQr = (page) =>
    page.run(`(document.getElementById("__qr-mask")?.remove(), true)`);

// `shot` (from the verify CLI) wrapped so the QR is masked before every capture, at every width,
// and put back after. `report(name, {found, hidden, widths})` gets one entry per screenshot name.
export function qrSafeShot(page, shot, report) {
    return async (name, prepare) => {
        const seen = [];
        try {
            return await shot(name, async (p) => {
                if (prepare) await prepare(p);
                seen.push(await maskQr(p));
            });
        } finally {
            await unmaskQr(page).catch(() => {});
            report(name, {
                found: Math.max(0, ...seen.map((m) => m.found)),
                hidden: seen.every((m) => m.hidden === m.found),
                widths: seen.length,
            });
        }
    };
}

// Saves `value` as JSON under `dir`, scrubbed, and returns the path. The file is the archive: it
// is written from what the flow prints, so what is saved is what a reviewer reads.
export function writeArchive(dir, name, value) {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, name);
    writeFileSync(file, `${scrub(JSON.stringify(value, null, 2))}\n`);
    return file;
}

const ANSI = new RegExp(String.raw`\u001b\[[0-9;]*m`, "g");

// The count lines Vitest prints: "Test Files  3 passed (3)" and "Tests  41 passed | 1 skipped (42)".
export function testCounts(output) {
    const plain = String(output ?? "").replace(ANSI, "");
    const pick = (label) => {
        const line = new RegExp(`^\\s*${label}\\s+(.+)$`, "m").exec(plain)?.[1] ?? "";
        const count = (word) => Number(new RegExp(`(\\d+) ${word}`).exec(line)?.[1] ?? 0);
        return {
            passed: count("passed"),
            failed: count("failed"),
            skipped: count("skipped"),
            total: Number(/\((\d+)\)/.exec(line)?.[1] ?? 0),
        };
    };
    return { files: pick("Test Files"), tests: pick("Tests") };
}
