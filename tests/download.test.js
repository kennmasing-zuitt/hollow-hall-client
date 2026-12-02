import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadText } from "../src/utils/download.js";

afterEach(() => {
    vi.restoreAllMocks();
    delete URL.createObjectURL;
    delete URL.revokeObjectURL;
});

describe("downloadText", () => {
    it("clicks a temporary link with the file name, then cleans up", () => {
        URL.createObjectURL = vi.fn(() => "blob:test");
        URL.revokeObjectURL = vi.fn();
        let clicked = null;
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
            clicked = { href: this.href, download: this.download };
        });

        downloadText("bookings.csv", "a,b\r\n");

        expect(URL.createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob);
        expect(clicked).toEqual({ href: "blob:test", download: "bookings.csv" });
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
        expect(document.querySelector("a[download]")).toBeNull();
    });
});
