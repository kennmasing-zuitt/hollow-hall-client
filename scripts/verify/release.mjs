// `verify -- release`: runs the four npm gates of the release checklist, one after the other, and
// archives the exact commands with their exit code, duration, test counts and the gates that were
// NOT run, as <out>/release.json. `--dry-run` only lists them. Never prints a token or a QR secret
// (every output line goes through scrub()).
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { VerifyError } from "./core.mjs";
import { scrub, testCounts, writeArchive } from "./regression-helpers.mjs";

// In the order of RULES.md. `npm run format` comes before them in a PR (it rewrites files, so it is
// not a gate); `format:check` is the gate.
export const GATES = [
    { name: "format", command: ["npm", "run", "format:check"] },
    { name: "lint", command: ["npm", "run", "lint"] },
    { name: "test", command: ["npm", "test"] },
    { name: "build", command: ["npm", "run", "build"] },
];

// Gates this checkout cannot run, on purpose: each is named so the archive never reads as "all green".
export const NOT_RUN = [
    "production deployment (out of scope: production keeps mocks on)",
    "CI workflow run on GitHub (no workflow change; CI runs on the PR)",
    "Safari and Firefox (the verify browser is headless Chrome only)",
    "hosted staging host (none exists: the local real-API stack is the staging stand-in)",
    "real payments and real email (test provider, Stripe test mode and the local mail catcher only)",
    "load test",
    "release approval (a separate step, per the card)",
];

export function describeGates() {
    return {
        gates: GATES.map((gate) => ({ name: gate.name, command: gate.command.join(" ") })),
        notRun: NOT_RUN,
    };
}

// One gate's result. `tail` is the last lines of its output, scrubbed.
export function runGate(gate, cwd) {
    const started = Date.now();
    const run = spawnSync(gate.command[0], gate.command.slice(1), {
        cwd,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
    });
    const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
    return {
        name: gate.name,
        command: gate.command.join(" "),
        rc: run.status ?? 1,
        seconds: Math.round((Date.now() - started) / 100) / 10,
        ...(gate.name === "test" ? { counts: testCounts(output) } : {}),
        tail: scrub(output).trim().split("\n").slice(-6),
    };
}

export function release(args, { instance, root, rel }) {
    if (args["dry-run"]) return { ok: true, dryRun: true, ...describeGates() };
    // `npm run build` replaces dist/, which a running instance serves and fingerprints.
    if (instance.read())
        throw new VerifyError(
            "An instance is running: the build gate would replace the dist/ it serves.",
            "Run `down` first, then `release`.",
        );
    const out = resolve(root, args.out ?? join(".verify", "evidence", "release"));
    const results = [];
    for (const gate of GATES) {
        results.push(runGate(gate, root));
        if (results.at(-1).rc !== 0) break; // later gates say nothing about a broken checkout
    }
    const skipped = GATES.slice(results.length).map((gate) => gate.command.join(" "));
    const ok = results.length === GATES.length && results.every((r) => r.rc === 0);
    const record = {
        ok,
        ran: new Date().toISOString(),
        node: process.version,
        results,
        ...(skipped.length ? { notRunBecauseEarlierFailed: skipped } : {}),
        notRun: NOT_RUN,
    };
    const file = writeArchive(out, "release.json", record);
    return { ...record, archive: rel(file) };
}
