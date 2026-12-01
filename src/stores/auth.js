import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { api } from "../api.js";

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

    async function signOut() {
        try {
            await api.post("/auth/sign-out");
        } catch {
            // Signing out must always clear the screen, even if the call failed.
        }
        clearSession();
        for (const key of LEGACY_KEYS) localStorage.removeItem(key);
    }

    // Ask the API once who we are (the cookie decides). TODO(EBS-8): also call on app start.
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
        signOut,
        loadSession,
        clearSession,
    };
});
