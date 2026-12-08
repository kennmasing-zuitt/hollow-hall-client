import { onBeforeUnmount, onMounted, toValue } from "vue";
import { onBeforeRouteLeave } from "vue-router";

const MESSAGE = "You have unsaved changes. Leave this page?";

// Ask before the user leaves a page with unsaved changes. `isDirty` is a ref or a getter.
// In-app links ask with window.confirm; closing or reloading the tab uses the browser's
// own prompt (beforeunload).
export function useUnsavedGuard(isDirty) {
    onBeforeRouteLeave(() => (toValue(isDirty) ? window.confirm(MESSAGE) : true));

    function warnBeforeUnload(event) {
        if (!toValue(isDirty)) return;
        event.preventDefault();
        // Older browsers need a return value.
        event.returnValue = "";
    }

    onMounted(() => window.addEventListener("beforeunload", warnBeforeUnload));
    onBeforeUnmount(() => window.removeEventListener("beforeunload", warnBeforeUnload));
}
