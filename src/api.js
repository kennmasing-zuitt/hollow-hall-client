import axios from "axios";
import { useAuthStore } from "./stores/auth.js";

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL,
});

api.interceptors.request.use((config) => {
    // Token is kept in memory by the auth store (not in localStorage).
    const { token } = useAuthStore();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});
