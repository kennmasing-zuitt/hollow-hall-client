import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { api, currentEpoch } from "../../api.js";

// Old builds saved these in localStorage. Clean them up on sign-out.
const LEGACY_KEYS = ["token", "user"];

// The session is an httpOnly cookie set by the API, so the client holds no token.
// Only the user (for the UI) lives here, in memory.
export const useAuthStore = defineStore("auth", () => {
    const user = ref(null);
    const sessionChecked = ref(false);
    const isSignedIn = computed(() => user.value !== null);
    const isAdmin = computed(() => user.value?.role === "admin");
    // The one /auth/me call in flight: boot and the route guard share it.
    let loading = null;

    // Errors (wrong password, network) are thrown for the page to show.
    async function signIn({ email, password }) {
        const { data } = await api.post("/auth/sign-in", { email, password });
        user.value = data.user;
        sessionChecked.value = true;
    }

    // Is there an account for this email? Decides the next step: password or create account.
    async function lookupEmail(email) {
        const { data } = await api.post("/auth/lookup", { email });
        return Boolean(data.exists);
    }

    // Creates the account and signs the user in. The server builds the full name.
    async function register({ firstName, lastName, email, password }) {
        const { data } = await api.post("/auth/register", { firstName, lastName, email, password });
        user.value = data.user;
        sessionChecked.value = true;
    }

    // Ends the session on the server first. The screen is cleared only when the server
    // said so: a failed call must not claim a sign-out that did not happen. The caller shows
    // the failure (see lib/signOut.js). A 401 means there is no session left: that is signed out.
    async function signOut() {
        try {
            await api.post("/auth/sign-out");
        } catch (e) {
            if (e.response?.status !== 401) return { serverSignedOut: false };
        }
        clearSession();
        for (const key of LEGACY_KEYS) localStorage.removeItem(key);
        return { serverSignedOut: true };
    }

    // Ask the API once who we are (the cookie decides). Boot and the route guard both call it;
    // they share one request. An answer that arrives after the session changed (a sign-in or
    // sign-out meanwhile) is dropped, so it cannot overwrite the newer state.
    function loadSession() {
        if (sessionChecked.value) return Promise.resolve();
        loading ??= (async () => {
            const epoch = currentEpoch();
            let next = null;
            try {
                const { data } = await api.get("/auth/me");
                next = data.user;
            } catch {
                // No session (401), or the API is unreachable: show the signed-out screen.
            }
            if (epoch === currentEpoch()) user.value = next;
            sessionChecked.value = true;
        })().finally(() => {
            loading = null;
        });
        return loading;
    }

    // The profile page changed the name: keep the header in step.
    function setUser(next) {
        user.value = next;
    }

    function clearSession() {
        user.value = null;
        sessionChecked.value = true;
    }

    return {
        user,
        sessionChecked,
        isSignedIn,
        isAdmin,
        signIn,
        lookupEmail,
        register,
        signOut,
        loadSession,
        clearSession,
        setUser,
    };
});
