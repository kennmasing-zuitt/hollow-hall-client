// The verify feature map and `flow tour` must cover every route in the router.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TOUR } from "../scripts/verify/project.mjs";

// The router plus every module's route fragment (src/mods/<area>/<area>.routes.js).
const routeFiles = [
    "src/router/index.js",
    ...readdirSync(resolve("src/mods"), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((dir) =>
            readdirSync(resolve("src/mods", dir.name))
                .filter((file) => file.endsWith(".routes.js"))
                .map((file) => `src/mods/${dir.name}/${file}`),
        ),
];
const router = routeFiles.map((file) => readFileSync(resolve(file), "utf8")).join("\n");
const map = readFileSync(resolve(".agents/skills/verify-hh/features/README.md"), "utf8");
const routes = [...router.matchAll(/path: "([^"]+)"/g)].map((m) => m[1]);

// "/admin/events/:id/:step(details|tickets|publish)" -> /^\/admin\/events\/[^/]+\/(details|tickets|publish)$/
function pattern(route) {
    const source = route
        .split("/")
        .map((part) => {
            const param = part.match(/^:\w+(\((.*)\))?$/);
            if (param) return param[2] ? `(${param[2]})` : "[^/]+";
            return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        })
        .join("/");
    return new RegExp(`^${source}$`);
}

describe("verify feature map", () => {
    it("finds the routes", () => {
        expect(routes.length).toBeGreaterThan(30);
    });

    it.each(routes)("lists %s in features/README.md", (route) => {
        // First column of a table row, whatever padding Prettier adds.
        const firstCells = map
            .split("\n")
            .map((line) => line.match(/^\|\s*`([^`]+)`\s*\|/)?.[1]?.replaceAll("\\|", "|"));
        expect(firstCells).toContain(route);
    });

    const toured = routes.filter((r) => !r.startsWith("/dev/") && !r.startsWith("/:pathMatch"));
    it.each(toured)("opens %s in flow tour", (route) => {
        const re = pattern(route);
        const hit = TOUR.some(({ path }) => re.test(path.split("?")[0].replace(":ref", "X")));
        expect(hit).toBe(true);
    });
});
