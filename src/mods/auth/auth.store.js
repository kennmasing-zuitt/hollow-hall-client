import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { api } from "../../api.js";

// Old builds saved these in localStorage. Clean them up on sign-out.
const LEGACY_KEYS = ["token", "user"];

// The session is an httpOnly cookie set by the API, so the client holds no token.
// Only the user (for the UI) lives here, in memory.
export const useAuthStore = defineStore("auth", () => {
    const user = ref(null);
    const sessionChecked = ref(false);
    const isSignedIn = computed(() => user.value !== null);
    const isAdmin = computed(() => user.value?.role === "admin");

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

    // Creates the account and signs the user in.
    async function register({ name, email, password }) {
        const { data } = await api.post("/auth/register", { name, email, password });
        user.value = data.user;
        sessionChecked.value = true;
    }

    async function signOut() {
        try {
            await api.post("/auth/sign-out");
        } catch {
            // Signing out must always clear the screen, even if the call failed.
        }
        clearSession();
        for (const key of LEGACY_KEYS) localStorage.removeItem(key);
    }

    // Ask the API once who we are (the cookie decides). Called once from main.js.
    async function loadSession() {
        if (sessionChecked.value) return;
        try {
            const { data } = await api.get("/auth/me");
            user.value = data.user;
        } catch {
            user.value = null;
        }
        sessionChecked.value = true;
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
