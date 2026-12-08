import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// jsdom cannot lay anything out, so these guard the CSS rules that keep the organiser pages
// inside a 390 px phone (EBS-47). The real measurement is scripts/check-admin-390.mjs.
const admin = (name, dir = "components/admin") =>
    readFileSync(join(import.meta.dirname, `../src/${dir}/${name}.vue`), "utf8");

const MOBILE = "@media (max-width: 767.98px) {";

// The declarations of `selector` inside the phone media query of a component.
function mobileRule(source, selector) {
    const media = source.indexOf(MOBILE);
    expect(media, "phone media query").toBeGreaterThan(-1);
    const mobile = source.slice(media);
    const start = mobile.indexOf(`\n        ${selector} {`);
    expect(start, selector).toBeGreaterThan(-1);
    return mobile.slice(start, mobile.indexOf("}", start));
}

// The declarations of a top-level rule (outside the media query).
function baseRule(source, selector) {
    const start = source.indexOf(`\n    ${selector} {`);
    expect(start, selector).toBeGreaterThan(-1);
    return source.slice(start, source.indexOf("}", start));
}

describe("admin pages at 390 px", () => {
    it("the tab strip scrolls inside the page instead of widening it", () => {
        const layout = admin("AdminLayout", "layouts");
        expect(mobileRule(layout, ".admin-nav")).toMatch(/overflow-x: auto/);
        expect(mobileRule(layout, ".admin-link")).toMatch(/flex: none/);
        expect(baseRule(layout, ".admin-content")).toMatch(/min-width: 0/);
    });

    it("the sticky editor bar is the full phone width and keeps its buttons inside", () => {
        const bar = admin("EditorFooterBar", "mods/admin-events/components");
        expect(baseRule(bar, ".editor-bar")).toMatch(/position: fixed/);
        expect(baseRule(bar, ".editor-bar")).toMatch(/left: 0/);
        expect(baseRule(bar, ".editor-bar")).toMatch(/right: 0/);
        const mobile = mobileRule(bar, ".editor-bar");
        expect(mobile).toMatch(/box-sizing: border-box/);
        expect(mobile).toMatch(/width: 100%/);
        expect(mobile).toMatch(/flex-wrap: wrap/);
        expect(mobileRule(bar, ".editor-primary")).toMatch(/flex: 1 0 100%/);
        expect(mobileRule(bar, ".editor-draft")).toMatch(/white-space: nowrap/);
        expect(mobileRule(bar, ".editor-status")).toMatch(/min-width: 0/);
    });

    it("chip rows scroll inside their own container", () => {
        const filters = admin("AdminBookingFilters", "mods/admin-bookings/components");
        expect(mobileRule(filters, ".chip-row")).toMatch(/overflow-x: auto/);
        expect(mobileRule(filters, ".filters-actions")).toMatch(/overflow-x: auto/);
        expect(mobileRule(filters, ".filters-chips")).toMatch(/min-width: 0/);
        expect(baseRule(admin("AdminStatusFilter", "components/ui"), ".status-filter")).toMatch(
            /overflow-x: auto/,
        );
    });

    it("the step tabs and the event row figures can shrink or wrap", () => {
        expect(
            mobileRule(admin("EventStepNav", "mods/admin-events/components"), ".step-link"),
        ).toMatch(/min-width: 0/);
        expect(
            mobileRule(admin("AdminEventRow", "mods/admin-events/components"), ".row-figures"),
        ).toMatch(/flex-wrap: wrap/);
    });
});
