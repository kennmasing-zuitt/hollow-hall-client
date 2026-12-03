import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Source scan, no mounting. Red text must be signal (#FF3B5C family), never base red, and never
// underlined (Figma-match round, EBS-48).
const SRC = join(import.meta.dirname, "..", "src");

function walk(dir) {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

const files = walk(SRC).filter((path) => /\.(vue|css|js)$/.test(path));
const styled = files.filter((path) => /\.(vue|css)$/.test(path));

// Every `selector { declarations }` block in the style part of a file.
function rules(path) {
    const text = readFileSync(path, "utf8");
    const css = path.endsWith(".vue")
        ? [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n")
        : text;
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
        selector: m[1].trim().replace(/\s+/g, " "),
        body: m[2],
    }));
}

const allRules = styled.flatMap((path) =>
    rules(path).map((rule) => ({ ...rule, file: path.slice(SRC.length + 1) })),
);

// Base red as text colour: only the notyf success icon (it sits on a base-red toast fill).
const BASE_RED_TEXT_ALLOWED = [
    { file: "styles/amplified-hollow.css", selector: ".notyf__icon--success" },
];
const baseRedText = /(^|[;\s])color:\s*(var\(--ah-primary\)|#e21638)/i;
const signalText = /(^|[;\s])color:\s*var\(--ah-signal\)/i;
const underlined = /text-decoration(-line)?:\s*[^;]*underline/i;

describe("red text (EBS-48)", () => {
    it("scans a real set of style rules", () => {
        expect(allRules.length).toBeGreaterThan(200);
    });

    it("never sets text colour to the base red", () => {
        const bad = allRules
            .filter((rule) => baseRedText.test(rule.body))
            .filter(
                (rule) =>
                    !BASE_RED_TEXT_ALLOWED.some(
                        (ok) => ok.file === rule.file && ok.selector === rule.selector,
                    ),
            )
            .map((rule) => `${rule.file}: ${rule.selector}`);
        expect(bad).toEqual([]);
    });

    it("never underlines a rule that is signal red (rest or hover)", () => {
        const bad = allRules
            .filter((rule) => signalText.test(rule.body) && underlined.test(rule.body))
            .map((rule) => `${rule.file}: ${rule.selector}`);
        expect(bad).toEqual([]);
    });

    it("does not underline on hover where the hover colour is signal", () => {
        // A signal :hover that sits on an underlined element must switch the underline off.
        const hovers = allRules.filter(
            (rule) => /:hover/.test(rule.selector) && signalText.test(rule.body),
        );
        const bad = hovers
            .filter((rule) => {
                const base = rule.selector.replace(/:hover/g, "");
                const rest = allRules.find(
                    (other) => other.file === rule.file && other.selector === base,
                );
                return (
                    rest && underlined.test(rest.body) && !/text-decoration:\s*none/.test(rule.body)
                );
            })
            .map((rule) => `${rule.file}: ${rule.selector}`);
        expect(bad).toEqual([]);
    });

    it("has no test-mode text and no removed copy anywhere in src", () => {
        expect(existsSync(join(SRC, "components", "payment", "TestModeNote.vue"))).toBe(false);
        for (const path of files) {
            const text = readFileSync(path, "utf8");
            for (const phrase of ["TEST MODE", "GIVE THE TICKETS BACK", "Edit in profile"]) {
                expect(text.toUpperCase(), `${path} has "${phrase}"`).not.toContain(
                    phrase.toUpperCase(),
                );
            }
        }
    });
});
