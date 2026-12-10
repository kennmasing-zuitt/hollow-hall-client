// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MASK_STYLE_ID, maskScript, unmaskScript, withMask } from "../scripts/verify/core.mjs";
import project from "../scripts/verify/project.mjs";

const QR = '[data-test="booking-qr"]';
const run = async (expression) => (0, eval)(expression);

describe("verify screenshot mask", () => {
    it("hides every booking QR, keeps it in the DOM, then shows it again", async () => {
        document.body.innerHTML = `<div data-test="booking-qr" data-payload="HHB1:x.y">qr</div>`;
        const qr = document.querySelector(QR);
        expect(await run(maskScript([QR]))).toBe(0);
        expect(getComputedStyle(qr).visibility).toBe("hidden");
        expect(qr.dataset.payload).toBe("HHB1:x.y");
        await run(unmaskScript);
        expect(document.getElementById(MASK_STYLE_ID)).toBeNull();
        expect(getComputedStyle(qr).visibility).not.toBe("hidden");
    });

    it("captures only while masked and unmasks even when the capture fails", async () => {
        const calls = [];
        const fakeRun = async (expr) => (calls.push(expr === unmaskScript ? "unmask" : "mask"), 0);
        const files = await withMask(fakeRun, [QR], async () => (calls.push("capture"), ["a.png"]));
        expect(files).toEqual(["a.png"]);
        expect(calls).toEqual(["mask", "capture", "unmask"]);

        calls.length = 0;
        const broken = withMask(fakeRun, [QR], async () => {
            calls.push("capture");
            throw new Error("boom");
        });
        await expect(broken).rejects.toThrow("boom");
        expect(calls).toEqual(["mask", "capture", "unmask"]);
    });

    it("refuses to capture when a masked element is still visible", async () => {
        let captured = false;
        const leaky = async (expr) => (expr === unmaskScript ? true : 1);
        await expect(withMask(leaky, [QR], async () => (captured = true))).rejects.toThrow(
            /Screenshot refused/,
        );
        expect(captured).toBe(false);
    });

    it("masks the selector the booking QR component really renders", () => {
        expect(project.screenshotMask).toContain(QR);
        const component = readFileSync("src/mods/bookings/components/BookingQr.vue", "utf8");
        expect(component).toContain('data-test="booking-qr"');
    });
});
