// @vitest-environment node
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
    buildEnv,
    fingerprint,
    localApi,
    modeArgs,
    providerOf,
    readStripePublishableKey,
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

// Never write a key-shaped string in a test: the fixture is assembled at run time.
const fakeKey = (kind) => ["pk", kind, "fixture0123"].join("_");

describe("verify payment provider (EBS-93)", () => {
    it("takes --provider fake|stripe only with the managed server", () => {
        expect(modeArgs({ mocks: "off", provider: "stripe" })).toEqual({
            mocks: "off",
            provider: "stripe",
        });
        expect(modeArgs({ mocks: "off", provider: "fake" }).provider).toBe("fake");
        expect(() => modeArgs({ provider: "stripe" })).toThrow("--provider requires --mocks off");
        expect(() =>
            modeArgs({ mocks: "off", provider: "stripe", api: "http://127.0.0.1:3000" }),
        ).toThrow("drop --api");
        expect(() => modeArgs({ mocks: "off", provider: "paymongo" })).toThrow(
            "--provider fake|stripe",
        );
    });
    it("has no provider with mocks on and the fake one by default with mocks off", () => {
        expect(providerOf({ mocks: "on" })).toBeNull();
        expect(providerOf({ mocks: "off" })).toBe("fake");
        expect(providerOf({ mocks: "off", provider: "stripe" })).toBe("stripe");
    });
    it("a build is reused only for the same provider", () => {
        const build = { revision: "abc", mocks: "off", provider: "fake", dist: "123" };
        expect(() => checkBuild(build, { mocks: "off" }, "abc", "123")).not.toThrow();
        expect(() => checkBuild(build, { mocks: "off", provider: "stripe" }, "abc", "123")).toThrow(
            "rebuild",
        );
        // A record from before this field means the fake provider (or none, with mocks on).
        const old = { revision: "abc", mocks: "on", dist: "123" };
        expect(() => checkBuild(old, { mocks: "on" }, "abc", "123")).not.toThrow();
    });
    it("puts the publishable key in the build only for a Stripe build", () => {
        const read = () => fakeKey("test");
        expect(buildEnv({ mocks: "on" }, read)).toEqual({
            VITE_USE_MOCKS: "true",
            VITE_API_URL: "/api",
            VITE_STRIPE_PUBLISHABLE_KEY: "",
        });
        expect(buildEnv({ mocks: "off" }, read).VITE_STRIPE_PUBLISHABLE_KEY).toBe("");
        expect(buildEnv({ mocks: "off", provider: "fake" }, read).VITE_STRIPE_PUBLISHABLE_KEY).toBe(
            "",
        );
        expect(buildEnv({ mocks: "off", provider: "stripe" }, read)).toEqual({
            VITE_USE_MOCKS: "false",
            VITE_API_URL: "/api",
            VITE_STRIPE_PUBLISHABLE_KEY: fakeKey("test"),
        });
    });
    it("reads STRIPE_PUBLISHABLE_KEY from the env file and accepts only a test key", () => {
        const dir = fixture();
        const file = join(dir, "stripe.env");
        writeFileSync(file, `OTHER=1\nSTRIPE_PUBLISHABLE_KEY="${fakeKey("test")}"\n`);
        expect(readStripePublishableKey(file)).toBe(fakeKey("test"));
        writeFileSync(file, `STRIPE_PUBLISHABLE_KEY=${fakeKey("live")}\n`);
        expect(() => readStripePublishableKey(file)).toThrow("not a Stripe test key");
        writeFileSync(file, "OTHER=1\n");
        expect(() => readStripePublishableKey(file)).toThrow("is not set");
        expect(() => readStripePublishableKey(join(dir, "missing.env"))).toThrow("does not exist");
    });
    it("never puts the key in an error", () => {
        const dir = fixture();
        const file = join(dir, "stripe.env");
        writeFileSync(file, `STRIPE_PUBLISHABLE_KEY=${fakeKey("live")}\n`);
        let message = "";
        try {
            readStripePublishableKey(file);
        } catch (error) {
            message = `${error.message} ${error.hint ?? ""}`;
        }
        expect(message).not.toContain(fakeKey("live"));
    });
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
