import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BookingQr from "../src/mods/bookings/components/BookingQr.vue";
import {
    QR_BONE,
    QR_INK,
    QR_QUIET,
    qrMatrix,
    qrPath,
    qrSize,
} from "../src/mods/bookings/lib/qr.js";

const PAYLOAD = "HHB1:HHB-260418-0731";

// WCAG relative luminance and contrast ratio of two #rrggbb colours.
function luminance(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

describe("qrMatrix", () => {
    const matrix = qrMatrix(PAYLOAD);

    it("is a square grid of at least 21 modules", () => {
        expect(matrix.length).toBeGreaterThanOrEqual(21);
        for (const row of matrix) expect(row).toHaveLength(matrix.length);
    });

    it("has a dark finder pattern in three corners and none in the fourth", () => {
        const last = matrix.length - 1;
        // The outer ring of a finder pattern is a 7×7 dark frame.
        const frameDark = (row, col) =>
            [0, 6].every((i) =>
                [0, 1, 2, 3, 4, 5, 6].every(
                    (j) => matrix[row + i][col + j] && matrix[row + j][col + i],
                ),
            );
        expect(frameDark(0, 0)).toBe(true);
        expect(frameDark(0, last - 6)).toBe(true);
        expect(frameDark(last - 6, 0)).toBe(true);
        expect(frameDark(last - 6, last - 6)).toBe(false);
    });

    it("gives the same grid for the same text and a different one for other text", () => {
        expect(qrMatrix(PAYLOAD)).toEqual(matrix);
        expect(qrMatrix("HHB1:HHB-260418-0802")).not.toEqual(matrix);
    });
});

describe("qrPath", () => {
    it("draws one square per dark module, inside the quiet zone", () => {
        const matrix = qrMatrix(PAYLOAD);
        const dark = matrix.flat().filter(Boolean).length;
        const path = qrPath(matrix);
        expect(path.match(/M/g)).toHaveLength(dark);
        // First dark module is the finder corner: row 0, col 0, moved by the quiet zone.
        expect(path.startsWith(`M${QR_QUIET} ${QR_QUIET}h1v1h-1z`)).toBe(true);
        expect(qrSize(matrix)).toBe(matrix.length + QR_QUIET * 2);
    });
});

describe("BookingQr", () => {
    const wrapper = mount(BookingQr, { props: { payload: PAYLOAD, reference: "HHB-260418-0731" } });
    const svg = wrapper.get("svg");

    it("is an image with a label that has the reference", () => {
        expect(svg.attributes("role")).toBe("img");
        expect(svg.attributes("aria-label")).toBe("Booking QR code for HHB-260418-0731");
    });

    it("has a quiet zone in the viewBox, crisp edges and one path", () => {
        const size = qrSize(qrMatrix(PAYLOAD));
        expect(svg.attributes("viewBox")).toBe(`0 0 ${size} ${size}`);
        expect(svg.attributes("shape-rendering")).toBe("crispEdges");
        expect(svg.findAll("path")).toHaveLength(1);
    });

    it("draws ink on bone and has at least 7:1 contrast", () => {
        expect(svg.get("rect").attributes("fill")).toBe(QR_BONE);
        expect(svg.get("path").attributes("fill")).toBe(QR_INK);
        expect(contrast(QR_INK, QR_BONE)).toBeGreaterThanOrEqual(7);
    });
});
