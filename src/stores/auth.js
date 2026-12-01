import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { mockToken, mockUser } from "../mocks/users.js";

// Old builds saved these in localStorage. Clean them up on sign-out.
const LEGACY_KEYS = ["token", "user"];

export const useAuthStore = defineStore("auth", () => {
    const user = ref(null);
    // The token lives in memory only: never in localStorage or sessionStorage.
    const token = ref(null);
    const isSignedIn = computed(() => user.value !== null);

    // TODO(EBS-8): restore session via httpOnly cookie / refresh endpoint from the API.
    // Until then a page reload signs the user out.

    // Mock sign-in. TODO(EBS-8): replace with a call through the API client.
    function signIn(nextUser = mockUser) {
        user.value = {
            id: nextUser.id,
            name: nextUser.name,
            email: nextUser.email,
            role: nextUser.role,
        };
        token.value = mockToken;
    }

    function signOut() {
        user.value = null;
        token.value = null;
        for (const key of LEGACY_KEYS) localStorage.removeItem(key);
    }

    return { user, token, isSignedIn, signIn, signOut };
});
