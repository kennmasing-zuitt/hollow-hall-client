// `npm run verify -- publish`: pairs screenshots by screen and builds the PR Markdown.
import { describe, expect, it } from "vitest";
import { markdown, pairs } from "../scripts/verify/publish.mjs";

describe("verify publish", () => {
    it("groups <name>-<width>.png files by screen and ignores other files", () => {
        expect(pairs(["b-390.png", "a-1440.png", "a-390.png", "notes.txt", "c.png"])).toEqual([
            { name: "a", widths: { 390: "a-390.png", 1440: "a-1440.png" } },
            { name: "b", widths: { 390: "b-390.png" } },
        ]);
    });

    it("keeps names that contain a dash and a number", () => {
        expect(pairs(["book-1-event-390.png"])).toEqual([
            { name: "book-1-event", widths: { 390: "book-1-event-390.png" } },
        ]);
    });

    it("embeds every width side by side, pinned to the commit", () => {
        const md = markdown(pairs(["a-390.png", "a-1440.png", "b-390.png"]), {
            repo: "owner/repo",
            sha: "abc123",
            folder: "pr-7/lbl",
            title: "lbl",
        });
        const rows = md.split("\n");
        expect(rows[0]).toBe("**lbl**");
        expect(rows[2]).toBe("| Screen | 390 px | 1440 px |");
        expect(rows[4]).toContain(
            'src="https://raw.githubusercontent.com/owner/repo/abc123/pr-7/lbl/a-390.png" width="180"',
        );
        expect(rows[4]).toContain('a-1440.png" width="480"');
        expect(rows[5].endsWith(" |  |")).toBe(true);
    });
});
