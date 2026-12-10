import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COLUMNS, parseCsv } from "../scripts/verify/admin-bookings-flows.mjs";
import {
    WIDTHS,
    auditMail,
    classifyMail,
    csvProblems,
    findSecrets,
    isTestAddress,
    qrSafeShot,
    scrub,
    testCounts,
    writeArchive,
} from "../scripts/verify/regression-helpers.mjs";

// Known fixtures, built here so no real secret is ever in the repo. The shapes are the ones the
// server sends: a reset token (43 base64url characters), the QR payload HHB1:<ref>.<6 chars>, the
// session cookie hh.sid, the CSRF token of /auth/csrf, and Stripe keys.
const RESET = "kT9xq2Zr_u8Vb1nLw3Yd4Ae5Fg6Hj7Km0Pq-Rs1Tu2";
const QR = "HHB1:HHB-261210-0001.7K2M9P";
const COOKIE = "hh.sid=s%3AabcdefGHIJKL123456.zyxwvuTSRQP987";
const CSRF = "9f86d081884c7d659a2feaa0c55ad015";
const STRIPE = ["pk", "test", "51Abc123def456ghi789"].join("_");
const STRIPE_SECRET = ["sk", "test", "51Abc123def456ghi789jkl"].join("_");

describe("secret scrubber", () => {
    const lines = [
        `open https://hollowhall.test/reset-password#token=${RESET}`,
        `{"token":"${CSRF}"}`,
        `X-CSRF-Token: ${CSRF}`,
        `qrCode ${QR}`,
        `Cookie: ${COOKIE}; other=1`,
        `Set-Cookie: ${COOKIE}; Path=/; HttpOnly`,
        `publishable ${STRIPE}`,
        `secret ${STRIPE_SECRET}`,
    ];

    it.each(lines)("finds and removes the secret in: %s", (line) => {
        expect(findSecrets(line).length).toBeGreaterThan(0);
        const clean = scrub(line);
        for (const secret of [RESET, CSRF, QR, COOKIE, STRIPE, STRIPE_SECRET]) {
            expect(clean).not.toContain(secret);
        }
        expect(findSecrets(clean)).toEqual([]);
    });

    it("names the kinds it found", () => {
        expect(findSecrets(`${QR} ${STRIPE}`).sort()).toEqual(["qr secret", "stripe key"]);
    });

    it("leaves ordinary evidence lines alone", () => {
        const fine = [
            "POST /holds is 201",
            "booking HHB-261210-0001 confirmed, total 7500",
            "the token changes with each session",
            "subject: Booking confirmed: WAKAS AT SIMULA (HHB-261210-0001)",
            "tok_test_ok_regression_resA is a fake-provider card token",
            "user@example.com",
        ];
        for (const line of fine) {
            expect(findSecrets(line)).toEqual([]);
            expect(scrub(line)).toBe(line);
        }
    });
});

describe("the three MVP emails", () => {
    const confirm = {
        subject: "Booking confirmed: WAKAS AT SIMULA (HHB-261210-0001)",
        to: ["a@example.com"],
    };
    const reply = {
        subject: "Re: WAKAS AT SIMULA — Skybox (HHE-261210-0001)",
        to: ["a@example.com"],
    };
    const reset = { subject: "Reset your Hollow Hall password", to: ["a@example.com"] };

    it("classifies each one by its subject", () => {
        expect(classifyMail(confirm)).toBe("booking-confirmation");
        expect(classifyMail(reply)).toBe("enquiry-reply");
        expect(classifyMail(reset)).toBe("password-reset");
        expect(classifyMail({ subject: "Weekly newsletter" })).toBeNull();
        expect(classifyMail({})).toBeNull();
    });

    it("accepts only made-up addresses", () => {
        expect(isTestAddress("regression.a@example.com")).toBe(true);
        expect(isTestAddress("Someone@Mail.Example.com")).toBe(true);
        expect(isTestAddress("buyer@hollow-hall.invalid")).toBe(true);
        expect(isTestAddress("kenneth@gmail.com")).toBe(false);
        expect(isTestAddress("notexample.com")).toBe(false);
        expect(isTestAddress("a@example.com.evil.test")).toBe(false);
    });

    it("audits a clean catcher, a stranger mail and a real customer address", () => {
        expect(auditMail([confirm, reply, reset])).toEqual({
            kinds: { "booking-confirmation": 1, "enquiry-reply": 1, "password-reset": 1 },
            strangers: [],
            badRecipients: [],
        });
        const dirty = auditMail([confirm, { subject: "Sale!", to: ["buyer@gmail.com"] }]);
        expect(dirty.strangers).toEqual(["Sale!"]);
        expect(dirty.badRecipients).toEqual(["buyer@gmail.com"]);
    });
});

describe("the CSV checker", () => {
    const row = (ref, tier, qty, line, total) => [
        ref,
        "Ana Reyes",
        "ana@example.com",
        "WAKAS AT SIMULA",
        "Sat, Dec 12, 2026",
        tier,
        qty,
        "2500",
        line,
        total,
        "confirmed",
        "Dec 10, 2026",
    ];
    const good = [
        COLUMNS,
        row("HHB-261210-0001", "General admission", "2", "5000", "17500"),
        row("HHB-261210-0001", "VIP standing", "1", "12500", ""),
        row("HHB-261210-0002", "General admission", "1", "2500", "2500"),
    ];

    it("has the 12 columns the export writes", () => {
        expect(COLUMNS).toHaveLength(12);
    });

    it("passes one row per tier with the total on the first line only", () => {
        expect(csvProblems(good, COLUMNS)).toEqual([]);
    });

    it("fails a total on a later line, a missing total, a QR column and a QR secret", () => {
        const later = structuredClone(good);
        later[2][9] = "17500";
        expect(csvProblems(later, COLUMNS)).toEqual(["HHB-261210-0001: a total on a later line"]);
        const missing = structuredClone(good);
        missing[1][9] = "";
        expect(csvProblems(missing, COLUMNS)).toEqual([
            "HHB-261210-0001: no total on its first line",
        ]);
        const withQr = [[...COLUMNS, "QR code"], ...good.slice(1).map((r) => [...r, ""])];
        expect(csvProblems(withQr, [...COLUMNS, "QR code"]).join()).toContain("a QR column");
        const leaked = structuredClone(good);
        leaked[3][3] = QR;
        expect(csvProblems(leaked, COLUMNS)).toContain("a secret in a cell");
    });

    it("reads quoted cells, quotes and line breaks like the export writes them", () => {
        const text = `Booking,Event\r\nHHB-1,"Rock, ""Live""\nNight"\r\n`;
        expect(parseCsv(text)).toEqual([
            ["Booking", "Event"],
            ["HHB-1", 'Rock, "Live"\nNight'],
        ]);
    });
});

describe("widths and the archive", () => {
    it("lists the six widths of the release evidence, narrow first", () => {
        expect(WIDTHS).toEqual([390, 768, 1440, 1920, 2560, 3840]);
    });

    it("writes the archive scrubbed, one JSON file", () => {
        const dir = mkdtempSync(join(tmpdir(), "regression-archive-"));
        const file = writeArchive(dir, "proof.json", {
            ok: true,
            lines: [`reset #token=${RESET}`, QR, STRIPE],
        });
        expect(readdirSync(dir)).toEqual(["proof.json"]);
        const saved = readFileSync(file, "utf8");
        expect(JSON.parse(saved).ok).toBe(true);
        expect(findSecrets(saved)).toEqual([]);
        expect(saved).toContain("<qr secret removed>");
    });
});

describe("test counts", () => {
    it("reads Vitest's summary lines, with or without colour", () => {
        const out = " Test Files  3 passed (3)\n      Tests  41 passed | 1 skipped (42)\n";
        expect(testCounts(out)).toEqual({
            files: { passed: 3, failed: 0, skipped: 0, total: 3 },
            tests: { passed: 41, failed: 0, skipped: 1, total: 42 },
        });
        const coloured =
            "\u001b[2m Test Files \u001b[22m \u001b[1m\u001b[31m1 failed\u001b[39m | 2 passed (3)\n";
        expect(testCounts(coloured).files).toEqual({ passed: 2, failed: 1, skipped: 0, total: 3 });
    });

    it("is all zero for output with no summary", () => {
        expect(testCounts("nothing").tests.total).toBe(0);
    });
});

describe("QR masking for screenshots", () => {
    // A page stand-in: run() answers the mask and unmask scripts the way a real page would.
    const fakePage = (qrs, hidesIt = true) => {
        const log = [];
        return {
            log,
            run: async (script) => {
                if (script.includes("remove()")) {
                    log.push("unmask");
                    return true;
                }
                log.push("mask");
                return { found: qrs, hidden: hidesIt ? qrs : 0 };
            },
        };
    };

    it("masks before every width's capture, unmasks after, and reports the QR as hidden", async () => {
        const page = fakePage(1);
        const captured = [];
        const shot = async (name, prepare) => {
            for (const w of [390, 1440]) {
                await prepare(page);
                captured.push(`${name}-${w}:${page.log.at(-1)}`);
            }
            return [name];
        };
        const reports = [];
        const files = await qrSafeShot(page, shot, (name, m) => reports.push([name, m]))("booking");
        expect(files).toEqual(["booking"]);
        expect(captured).toEqual(["booking-390:mask", "booking-1440:mask"]);
        expect(page.log.at(-1)).toBe("unmask");
        expect(reports).toEqual([["booking", { found: 1, hidden: true, widths: 2 }]]);
    });

    it("reports a QR that is still visible, and a page without one", async () => {
        const reports = [];
        const run = async (page) =>
            qrSafeShot(
                page,
                async (name, prepare) => {
                    await prepare(page);
                    return [name];
                },
                (name, m) => reports.push(m),
            )("x");
        await run(fakePage(1, false));
        await run(fakePage(0));
        expect(reports[0]).toMatchObject({ found: 1, hidden: false });
        expect(reports[1]).toMatchObject({ found: 0, hidden: true });
    });

    it("finds the QR secret in any HHB1: payload, not only the exact code alphabet", () => {
        expect(findSecrets("HHB1:HHB-261210-0001.0OIL19")).toEqual(["qr secret"]);
        expect(findSecrets("the QR (HHB1:<ref>.<6 chars>)")).toEqual([]);
    });
});
