// @vitest-environment node
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
    fingerprint,
    localApi,
    modeArgs,
    stopServer,
    checkBuild,
} from "../scripts/verify/runtime.mjs";

const dirs = [];
function fixture() {
    const dir = mkdtempSync(join(tmpdir(), "hh-verify-test-"));
    dirs.push(dir);
    return dir;
}
afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("verify real API configuration", () => {
    it("defaults to mocks on", () => expect(modeArgs({})).toEqual({ mocks: "on" }));
    it("accepts mocks off without an API for managed startup", () =>
        expect(modeArgs({ mocks: "off" })).toEqual({ mocks: "off" }));
    it("accepts an explicit local origin", () =>
        expect(modeArgs({ mocks: "off", api: "http://127.0.0.1:3000/" })).toEqual({
            mocks: "off",
            api: "http://127.0.0.1:3000",
        }));
    it.each(["false", "true", true, "no"])("rejects invalid --mocks %s", (mocks) =>
        expect(() => modeArgs({ mocks })).toThrow("--mocks on|off"),
    );
    it("rejects API options in mock mode", () =>
        expect(() => modeArgs({ api: "http://localhost:3000" })).toThrow(
            "--api requires --mocks off",
        ));
    it.each([
        "https://masing-demo.example",
        "http://example.com",
        "http://127.0.0.1:3000/api",
        "http://user:pass@localhost:3000",
        "http://localhost:3000?x=1",
        "http://localhost:3000#x",
        "bad",
    ])("refuses non-local or ambiguous target %s", (url) => expect(() => localApi(url)).toThrow());
    it.each(["http://127.0.0.1:1234", "http://localhost:2345", "http://[::1]:3456"])(
        "accepts loopback %s",
        (url) => expect(localApi(url)).toBe(url),
    );
});

describe("verify build output identity", () => {
    it("reuses only the same source, mode and output", () => {
        const build = { revision: "abc", mocks: "off", dist: "123" };
        expect(() => checkBuild(build, { mocks: "off" }, "abc", "123")).not.toThrow();
        for (const changed of [{ mocks: "on" }, { revision: "def" }, { dist: "456" }]) {
            expect(() =>
                checkBuild({ ...build, ...changed }, { mocks: "off" }, "abc", "123"),
            ).toThrow("rebuild");
        }
    });
    it("returns null for a missing build", () => expect(fingerprint(fixture())).toBeNull());
    it("detects overwritten dist bytes and paths", () => {
        const dir = fixture();
        mkdirSync(join(dir, "dist/assets"), { recursive: true });
        const file = join(dir, "dist/assets/a.js");
        writeFileSync(file, "mock=true");
        const first = fingerprint(dir);
        expect(fingerprint(dir)).toBe(first);
        writeFileSync(file, "mock=false");
        expect(fingerprint(dir)).not.toBe(first);
        writeFileSync(file, "mock=true");
        writeFileSync(join(dir, "dist/assets/extra.js"), "");
        expect(fingerprint(dir)).not.toBe(first);
    });
});

describe("owned server cleanup", () => {
    it("does not stop an externally supplied API", () =>
        expect(() =>
            stopServer({ runtime: { mocks: "off", api: "http://localhost:3000" } }),
        ).not.toThrow());
    it("dry-run preserves an owned server record", () =>
        expect(() =>
            stopServer({ ownedServer: { dir: "/not-a-server", pid: 1 } }, true),
        ).not.toThrow());
    it("refuses to stop a replacement owner's pid", () => {
        const dir = fixture();
        mkdirSync(join(dir, ".verify"));
        writeFileSync(
            join(dir, ".verify/state.json"),
            JSON.stringify({ processes: { app: { pid: 22 } } }),
        );
        expect(() => stopServer({ ownedServer: { dir, pid: 11 } })).toThrow("Server owner changed");
    });
});
