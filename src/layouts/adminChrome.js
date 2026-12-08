import { inject, onBeforeUnmount, watchEffect } from "vue";

// How an organiser page tells the admin frame (AdminLayout) which "+ Create event" button to
// show in the top bar: "primary", "outline" or "none". The layout owns the value.
export const ADMIN_CREATE = Symbol("admin-create");

// Call from a page's setup with a getter. The mode follows the getter while the page is open;
// the layout goes back to its own default when the page unmounts. Outside the layout it does nothing.
export function useAdminCreate(mode) {
    const setCreate = inject(ADMIN_CREATE, null);
    if (!setCreate) return;
    watchEffect(() => setCreate(mode()));
    onBeforeUnmount(() => setCreate(null));
}
