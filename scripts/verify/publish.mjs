// `publish`: puts screenshots from .verify/evidence/<label>/ on the orphan branch `verify-evidence`
// (folder pr-<N>/<label>/) and prints Markdown that embeds them, pinned to that commit, for the PR.
// The branch never merges into main; the working checkout is not touched (a temporary worktree is used).
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { VerifyError } from "./core.mjs";

export const BRANCH = "verify-evidence";

// ["a-390.png", "a-1440.png", "b-390.png", "x.txt"] -> [{ name: "a", widths: { 390: "a-390.png", 1440: "a-1440.png" } }, ...]
export function pairs(files) {
    const byName = new Map();
    for (const file of files) {
        const m = /^(.+)-(\d{3,4})\.png$/.exec(file);
        if (!m) continue;
        if (!byName.has(m[1])) byName.set(m[1], { name: m[1], widths: {} });
        byName.get(m[1]).widths[m[2]] = file;
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// One table row per screen, every width side by side (narrow first), linked to the full image.
export function markdown(shots, { repo, sha, folder, title }) {
    const url = (file) => `https://raw.githubusercontent.com/${repo}/${sha}/${folder}/${file}`;
    const allWidths = [...new Set(shots.flatMap((s) => Object.keys(s.widths)))].sort(
        (a, b) => a - b,
    );
    const lines = [
        `**${title}**`,
        "",
        `| Screen | ${allWidths.map((w) => `${w} px`).join(" | ")} |`,
        `| --- | ${allWidths.map(() => "---").join(" | ")} |`,
    ];
    for (const shot of shots) {
        const cells = allWidths.map((w) => {
            const file = shot.widths[w];
            if (!file) return "";
            const size = Number(w) < 800 ? 180 : 480;
            return `<a href="${url(file)}"><img src="${url(file)}" width="${size}" alt="${shot.name} ${w}"></a>`;
        });
        lines.push(`| \`${shot.name}\` | ${cells.join(" | ")} |`);
    }
    return lines.join("\n");
}

function git(cwd, ...args) {
    return execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
    }).trim();
}

function repoSlug(root) {
    const url = git(root, "remote", "get-url", "origin");
    const m = /github\.com[:/](.+?)(\.git)?$/.exec(url);
    if (!m)
        throw new VerifyError(
            `origin is not a GitHub URL: ${url}`,
            "publish needs a GitHub origin.",
        );
    return m[1];
}

// npm run verify -- publish --pr <N> --label <label> [--only a,b] [--dry-run]
export function publish(args, { root }) {
    const pr = String(args.pr ?? "");
    if (!/^\d+$/.test(pr))
        throw new VerifyError("Missing --pr <number>.", "e.g. publish --pr 83 --label EBS-92-real");
    if (!args.label || args.label === true)
        throw new VerifyError("Missing --label.", "A folder name under .verify/evidence/.");
    const label = String(args.label);
    const source = join(root, ".verify", "evidence", label);
    if (!existsSync(source))
        throw new VerifyError(
            `No evidence folder ${label}.`,
            "Run a flow or `shot` with that --label first.",
        );

    let shots = pairs(readdirSync(source));
    const only =
        args.only && args.only !== true
            ? String(args.only)
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
            : null;
    const missing = only ? only.filter((name) => !shots.some((s) => s.name === name)) : [];
    if (only) shots = shots.filter((s) => only.includes(s.name));
    if (!shots.length) return { ok: false, error: "No screenshots to publish.", label, missing };

    const repo = repoSlug(root);
    const folder = `pr-${pr}/${label}`;
    const files = shots.flatMap((s) => Object.values(s.widths));
    if (args["dry-run"]) {
        return {
            ok: true,
            dryRun: true,
            branch: BRANCH,
            folder,
            files,
            missing,
            markdown: markdown(shots, { repo, sha: "<sha>", folder, title: label }),
        };
    }

    const tree = join(root, ".verify", `publish-${process.pid}`);
    rmSync(tree, { recursive: true, force: true });
    let exists = true;
    try {
        git(root, "fetch", "-q", "origin", BRANCH);
    } catch {
        exists = false;
    }
    try {
        if (exists) git(root, "worktree", "add", "-q", "--detach", tree, "FETCH_HEAD");
        else {
            git(root, "worktree", "add", "-q", "--detach", tree);
            git(tree, "checkout", "-q", "--orphan", `${BRANCH}-new-${process.pid}`);
            git(tree, "rm", "-rqf", "--cached", ".");
            git(tree, "clean", "-fdxq");
        }
        mkdirSync(join(tree, folder), { recursive: true });
        for (const file of files) copyFileSync(join(source, file), join(tree, folder, file));
        git(tree, "add", folder);
        // Same files already published: nothing to commit, reuse the current commit.
        if (git(tree, "status", "--porcelain", "--", folder))
            git(tree, "commit", "-q", "-m", `evidence: PR #${pr} ${label}`);
        const sha = git(tree, "rev-parse", "HEAD");
        git(tree, "push", "-q", "origin", `HEAD:refs/heads/${BRANCH}`);
        return {
            ok: true,
            branch: BRANCH,
            sha,
            folder,
            files,
            missing,
            markdown: markdown(shots, { repo, sha, folder, title: label }),
        };
    } catch (err) {
        throw new VerifyError(
            `publish failed: ${err.stderr?.toString().trim() || err.message}`,
            "If the push was rejected, someone published at the same time: run it again.",
        );
    } finally {
        try {
            git(root, "worktree", "remove", "--force", tree);
        } catch {
            rmSync(tree, { recursive: true, force: true });
        }
    }
}
