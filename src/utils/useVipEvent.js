// Loads one event for a VIP page. Only the latest request may change the page.
import { onBeforeUnmount, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { fetchEvent } from "../mods/events/events.api.js";

// `routeName` is the page's own route: the route may already be elsewhere while the page leaves.
export function useVipEvent(routeName, onLoaded = () => {}) {
    const route = useRoute();
    const status = ref("loading"); // loading | ready | error
    const notFound = ref(false);
    const event = ref(null);

    let requestId = 0;
    let alive = true;

    async function load() {
        const id = ++requestId;
        status.value = "loading";
        notFound.value = false;
        event.value = null;
        try {
            const data = await fetchEvent(String(route.params.id));
            if (!alive || id !== requestId) return;
            event.value = data;
            onLoaded(data);
            status.value = "ready";
        } catch (error) {
            if (!alive || id !== requestId) return;
            notFound.value = error.response?.status === 404;
            status.value = "error";
        }
    }

    watch(
        () => route.params.id,
        () => {
            if (route.name === routeName) load();
        },
        { immediate: true },
    );
    onBeforeUnmount(() => {
        alive = false;
    });

    return { status, notFound, event, load };
}
