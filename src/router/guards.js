import { useAuthStore } from "../mods/auth/auth.store.js";

// Route meta: `requiresAuth` needs a signed-in user, `requiresAdmin` needs the admin role.
// Public routes have no meta. This only decides what the screen shows: the server
// must still enforce access on every API call.
export async function authGuard(to) {
    const needsAdmin = to.matched.some((record) => record.meta.requiresAdmin);
    const needsAuth = needsAdmin || to.matched.some((record) => record.meta.requiresAuth);
    if (!needsAuth) return true;

    const auth = useAuthStore();
    await auth.loadSession();
    if (!auth.isSignedIn) {
        return { name: "SignIn", query: { redirect: to.fullPath } };
    }
    if (needsAdmin && !auth.isAdmin) return { name: "NoAccess" };
    return true;
}

export function installAuthGuard(router) {
    router.beforeEach(authGuard);
}

// Called by the API client on a 401 (session ended): clear the user and go to
// sign-in, remembering the page so the user comes back to it.
export function createUnauthorizedHandler(router) {
    return () => {
        useAuthStore().clearSession();
        const current = router.currentRoute.value;
        if (current.name === "SignIn") return;
        router.push({ name: "SignIn", query: { redirect: current.fullPath } });
    };
}
