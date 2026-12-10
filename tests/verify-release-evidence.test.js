// `verify -- release`: the gates it runs, the gates it says it did not run, and no secret in what it
// prints. Only `--dry-run` is run here (the real gates include this test: no recursion).
import { execFileSync } from "node:child_process";
import process from "node:process";
import { describe, expect, it } from "vitest";
import { GATES, NOT_RUN, describeGates } from "../scripts/verify/release.mjs";
import { findSecrets } from "../scripts/verify/regression-helpers.mjs";

describe("verify release", () => {
    it("runs the four gates of RULES.md in order, with their exact commands", () => {
        expect(GATES.map((gate) => gate.command.join(" "))).toEqual([
            "npm run format:check",
            "npm run lint",
            "npm test",
            "npm run build",
        ]);
        expect(GATES.map((gate) => gate.name)).toEqual(["format", "lint", "test", "build"]);
    });

    it("names what it does not run", () => {
        const text = NOT_RUN.join("\n");
        for (const gate of [
            /production deployment/,
            /CI workflow/,
            /Safari and Firefox/,
            /hosted staging/,
            /real payments and real email/,
            /load test/,
            /release approval/,
        ]) {
            expect(text).toMatch(gate);
        }
    });

    it("`release --dry-run` prints the gates and the not-run list as one JSON object, with no secret", () => {
        const output = execFileSync(
            process.execPath,
            ["scripts/verify/cli.mjs", "release", "--dry-run"],
            {
                encoding: "utf8",
            },
        );
        const result = JSON.parse(output);
        expect(result.ok).toBe(true);
        expect(result.dryRun).toBe(true);
        expect(result).toMatchObject(describeGates());
        expect(findSecrets(output)).toEqual([]);
        expect(output).not.toMatch(/HHB1:/);
    });

    it("`help` lists the release command", () => {
        const output = execFileSync(process.execPath, ["scripts/verify/cli.mjs", "help"], {
            encoding: "utf8",
        });
        expect(output).toMatch(/release \[--out dir\]/);
    });
});
