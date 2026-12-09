// Local-only real API lifecycle and build identity. No production URLs or .env credentials.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { VerifyError } from "./core.mjs";

export const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
export const serverDir = () =>
    resolve(process.env.HH_SERVER_DIR ?? join(homedir(), "projects/hollow-hall-server"));
export function modeArgs(args) {
    const mocks = args.mocks ?? "on";
    if (!["on", "off"].includes(mocks)) throw new VerifyError("Use --mocks on|off.");
    if (args.api && mocks !== "off") throw new VerifyError("--api requires --mocks off.");
    // The payment provider of the local server stack (EBS-93): fake (default) or Stripe test mode.
    let provider;
    if (args.provider !== undefined) {
        if (!["fake", "stripe"].includes(args.provider))
            throw new VerifyError("Use --provider fake|stripe.");
        if (mocks !== "off") throw new VerifyError("--provider requires --mocks off.");
        if (args.api)
            throw new VerifyError("--provider needs the managed local server; drop --api.");
        provider = args.provider;
    }
    return {
        mocks,
        ...(args.api ? { api: localApi(args.api) } : {}),
        ...(provider ? { provider } : {}),
    };
}
// The provider a runtime stands for: mocks on has none, mocks off defaults to the fake one.
export const providerOf = (runtime) =>
    runtime.mocks === "off" ? (runtime.provider ?? "fake") : null;

const STRIPE_ENV_FILE = () =>
    process.env.STRIPE_ENV_FILE ?? join(homedir(), ".config", "hollow-hall", "stripe-test.env");
// The Stripe TEST publishable key for the local verify build, from the env file outside the repo
// (the server's own `up --provider stripe` reads the secret key from the same file). The value is
// returned to the caller and goes only into the vite build as VITE_STRIPE_PUBLISHABLE_KEY: it is
// never printed, logged or put in an error, a record or the evidence.
export function readStripePublishableKey(file = STRIPE_ENV_FILE()) {
    if (!existsSync(file))
        throw new VerifyError(
            "The Stripe test key file does not exist.",
            "Create ~/.config/hollow-hall/stripe-test.env (STRIPE_PUBLISHABLE_KEY=...) or set STRIPE_ENV_FILE.",
        );
    const line = readFileSync(file, "utf8")
        .split("\n")
        .find((l) => l.startsWith("STRIPE_PUBLISHABLE_KEY="));
    const key = line
        ?.slice("STRIPE_PUBLISHABLE_KEY=".length)
        .trim()
        .replace(/^["']|["']$/g, "");
    if (!key) throw new VerifyError("STRIPE_PUBLISHABLE_KEY is not set in the Stripe env file.");
    if (!/^pk_test_[A-Za-z0-9_]+$/.test(key))
        throw new VerifyError(
            "STRIPE_PUBLISHABLE_KEY is not a Stripe test key (pk_test_).",
            "Only test keys are used here.",
        );
    return key;
}
// The environment of `vite build`: mocks on/off, the API base, and the Stripe key ONLY for a
// Stripe build. Every other build gets an empty key, so one in the shell never reaches dist/.
export function buildEnv(runtime, readKey = readStripePublishableKey) {
    return {
        VITE_USE_MOCKS: runtime.mocks === "on" ? "true" : "false",
        VITE_API_URL: "/api",
        VITE_STRIPE_PUBLISHABLE_KEY: providerOf(runtime) === "stripe" ? readKey() : "",
    };
}
export function localApi(value) {
    let url;
    try {
        url = new URL(value);
    } catch {
        throw new VerifyError("--api must be a local HTTP origin.");
    }
    if (
        url.protocol !== "http:" ||
        !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
        url.username ||
        url.password ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
    ) {
        throw new VerifyError("--api must be a local HTTP origin (no path or credentials).");
    }
    return url.origin;
}
export function fingerprint(root) {
    const dist = join(root, "dist");
    if (!existsSync(dist)) return null;
    const hash = createHash("sha256");
    for (const file of readdirSync(dist, { recursive: true }).sort()) {
        // Vite emits files and directories; only files have content.
        const path = join(dist, file);
        if (statSync(path).isFile()) {
            hash.update(file + "\0").update(readFileSync(path));
        }
    }
    return hash.digest("hex");
}
export function serverCommand(dir, args, env = {}) {
    try {
        return execFileSync(process.execPath, ["scripts/verify/cli.mjs", ...args], {
            cwd: dir,
            env: { ...process.env, ...env },
            encoding: "utf8",
            stdio: "pipe",
            timeout: 180000,
        });
    } catch {
        throw new VerifyError(
            `Local server verify ${args[0]} failed.`,
            "Inspect the server .verify/logs/; no production services are used.",
        );
    }
}
export async function startServer(instance, provider = "fake") {
    const dir = serverDir();
    if (!existsSync(join(dir, "scripts/verify/stack.mjs")))
        throw new VerifyError("HH_SERVER_DIR has no server verify stack.");
    // Do not take over or reseed another agent's server, even if its record is stale.
    if (existsSync(join(dir, ".verify/state.json")))
        throw new VerifyError(
            "Server verify state already exists.",
            "Stop its owner first, or use --api with a separately seeded local server.",
        );
    let release;
    try {
        release = execFileSync("git", ["describe", "--tags", "--exact-match"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
        }).trim();
    } catch {
        release = "WARNING: HH_SERVER_DIR is not at a release tag";
    }
    // Persist ownership before starting: down can recover an interrupted server up.
    const ownedServer = { dir, release };
    const state = instance.read();
    instance.write({ ...state, ownedServer });
    serverCommand(dir, ["up", ...(provider === "stripe" ? ["--provider", "stripe"] : [])]);
    const server = readJson(join(dir, ".verify/state.json"));
    ownedServer.pid = server.processes.app.pid;
    instance.write({ ...instance.read(), ownedServer });
    const record = readJson(join(dir, ".verify/server.json"));
    try {
        execFileSync(process.execPath, ["dist/scripts/seed.js"], {
            cwd: dir,
            stdio: "pipe",
            timeout: 30000,
            env: {
                PATH: process.env.PATH,
                HOME: process.env.HOME,
                NODE_ENV: "test",
                MONGO_URI: record.mongoUri,
                SESSION_SECRET: "verify-client-seed-only-012345678901234567890123456789",
            },
        });
    } catch {
        throw new VerifyError("Local server demo-user seed failed.");
    }
    serverCommand(dir, ["seed-events"]);
    return { api: new URL(server.base).origin, ownedServer };
}
export function stopServer(state, dryRun = false) {
    const owned = state?.ownedServer;
    if (!owned) return;
    const file = join(owned.dir, ".verify/state.json");
    if (!existsSync(file)) return;
    const current = readJson(file);
    if (owned.pid && current.processes.app.pid !== owned.pid)
        throw new VerifyError("Server owner changed; refusing to stop it.");
    return JSON.parse(serverCommand(owned.dir, ["down", ...(dryRun ? ["--dry-run"] : [])]));
}
export function realUsers(dir = serverDir()) {
    // Read the server's versioned demo seed, never .env or production credentials.
    const source = readFileSync(join(dir, "src/scripts/seed.ts"), "utf8");
    const users = {};
    for (const match of source.matchAll(
        /email: '([^']+)',\s+password: '([^']+)',\s+role: '(admin|customer)'/g,
    )) {
        users[match[3]] = { email: match[1], password: match[2] };
    }
    if (!users.admin || !users.customer)
        throw new VerifyError("Cannot read local server demo-user fixtures.");
    return users;
}
export function checkBuild(build, runtime, revision, dist) {
    if (
        build.mocks !== runtime.mocks ||
        // A record from before the provider existed: mocks off meant the fake provider.
        (build.provider ?? (build.mocks === "off" ? "fake" : null)) !== providerOf(runtime) ||
        build.dist !== dist ||
        build.revision !== revision
    ) {
        throw new VerifyError(
            "Verify build mode, source or dist changed; rebuild without --no-build.",
        );
    }
}
export function saveBuild(instance, value) {
    writeFileSync(join(instance.dir, "build.json"), JSON.stringify(value, null, 2) + "\n");
}
