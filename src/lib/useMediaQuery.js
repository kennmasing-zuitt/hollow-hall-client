// A reactive `matches` for a CSS media query, e.g. useMediaQuery("(max-width: 767.98px)").
// It follows the screen while the component is mounted and stops listening afterwards.
// Without matchMedia (very old browsers, some test setups) it stays false.
import { onBeforeUnmount, ref } from "vue";

export function useMediaQuery(query) {
    const matches = ref(false);
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return matches;

    const list = window.matchMedia(query);
    const update = (event) => {
        matches.value = event.matches;
    };
    matches.value = list.matches;
    list.addEventListener("change", update);
    onBeforeUnmount(() => list.removeEventListener("change", update));
    return matches;
}
