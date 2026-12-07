// @vitest-environment node
import { execFile } from "node:child_process";
import process from "node:process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);
const script = "scripts/ci/check-pr-title.mjs";

// A clean environment: only PR_TITLE, or nothing at all.
async function checkTitle(title) {
    const env = title === undefined ? {} : { PR_TITLE: title };
    try {
        await run(process.execPath, [script], { env });
        return { code: 0, stderr: "" };
    } catch (error) {
        return { code: error.code ?? -1, stderr: error.stderr ?? "" };
    }
}

describe("PR title check", () => {
    it.each([
        "feat(docker): add image (EBS-107)",
        "fix: x",
        "chore(main): release 0.1.0",
        "feat(a)!: x",
    ])("accepts %s", async (title) => {
        expect((await checkTitle(title)).code).toBe(0);
    });

    it.each([
        "EBS-107: add image",
        "feat(docker,ci): x",
        "Feat: x",
        "feat(docker):",
        "feat(docker):  ",
        "",
    ])('rejects "%s" with exit 1 and a message naming the rule', async (title) => {
        const result = await checkTitle(title);
        expect(result.code).toBe(1);
        expect(result.stderr).toContain("not a Conventional Commit");
        expect(result.stderr).toContain("<type>(<scope>): <summary> (EBS-<n>)");
    });

    it("rejects a missing PR_TITLE", async () => {
        const result = await checkTitle(undefined);
        expect(result.code).toBe(1);
        expect(result.stderr).toContain("not a Conventional Commit");
    });
});
