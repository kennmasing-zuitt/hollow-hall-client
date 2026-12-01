import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { mockToken, mockUser } from "../mocks/users.js";

const USER_KEY = "user";
const TOKEN_KEY = "token"; // same key src/api.js reads

function readStoredUser() {
    try {
        return JSON.parse(localStorage.getItem(USER_KEY));
    } catch {
        return null;
    }
}

export const useAuthStore = defineStore("auth", () => {
    const user = ref(null);
    const isSignedIn = computed(() => user.value !== null);

    // Restore the session from localStorage (called once from main.js).
    function init() {
        user.value = localStorage.getItem(TOKEN_KEY) ? readStoredUser() : null;
    }

    // Mock sign-in. TODO(EBS-8): replace with a call through the API client.
    function signIn(nextUser = mockUser) {
        user.value = {
            id: nextUser.id,
            name: nextUser.name,
            email: nextUser.email,
            role: nextUser.role,
        };
        localStorage.setItem(TOKEN_KEY, mockToken);
        localStorage.setItem(USER_KEY, JSON.stringify(user.value));
    }

    function signOut() {
        user.value = null;
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    }

    return { user, isSignedIn, init, signIn, signOut };
});
