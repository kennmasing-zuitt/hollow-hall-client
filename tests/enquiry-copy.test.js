import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// An enquiry holds nothing and takes no payment: the organiser answers by email. The two
// components must not promise a hold or a payment link again.
const read = (name) =>
    readFileSync(join(import.meta.dirname, "../src/mods/enquiries/components", name), "utf8");

describe("enquiry copy", () => {
    it.each(["EnquiryForm.vue", "EnquirySent.vue"])(
        "%s has no 48-hour hold and no payment link",
        (name) => {
            const source = read(name);
            expect(source).not.toMatch(/48/);
            expect(source).not.toMatch(/payment link|secure link|hold a box|holds one/i);
            expect(source).not.toMatch(/GCash|Maya/);
        },
    );
});
