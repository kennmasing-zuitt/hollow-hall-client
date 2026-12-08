import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import EventFacts from "../src/mods/events/components/EventFacts.vue";

const css = readFileSync(
    join(import.meta.dirname, "../src/mods/events/components/EventFacts.vue"),
    "utf8",
);

describe("EventFacts", () => {
    it("shows label and value rows and skips rows without a value", () => {
        const wrapper = mount(EventFacts, {
            props: {
                rows: [
                    { label: "Age", value: "7 and up" },
                    { label: "Weather", value: "" },
                ],
            },
        });
        expect(wrapper.findAll(".facts-row")).toHaveLength(1);
        expect(wrapper.get("dt").text()).toBe("Age");
        expect(wrapper.get("dd").text()).toBe("7 and up");
    });

    it("values keep their case and do not wrap; only the label is capitals", () => {
        const values = css.match(/\.facts-value \{[^}]*\}/)[0];
        expect(values).toContain("white-space: nowrap");
        expect(values).not.toContain("uppercase");
        expect(css.match(/\.facts \{[^}]*\}/)[0]).not.toContain("uppercase");
        expect(css.match(/\.facts-label \{[^}]*\}/)[0]).toContain("text-transform: uppercase");
    });

    it("keeps the hairline under each row, and `plain` drops it", () => {
        const rows = [{ label: "Age", value: "7 and up" }];
        const ruled = mount(EventFacts, { props: { rows } });
        expect(ruled.get(".facts-row").classes()).toContain("facts-row--rule");
        const plain = mount(EventFacts, { props: { rows, plain: true } });
        expect(plain.get(".facts-row").classes()).not.toContain("facts-row--rule");
    });
});
