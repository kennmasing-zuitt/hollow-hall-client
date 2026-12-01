import { onMounted, ref } from "vue";
import { getProfile } from "../services/profile.js";

// Loads the signed-in user's profile for the Account pages.
export function useProfileData() {
    const profile = ref(null);
    const loading = ref(true);
    const failed = ref(false);

    async function load() {
        loading.value = true;
        failed.value = false;
        try {
            profile.value = await getProfile();
        } catch {
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    onMounted(load);
    return { profile, loading, failed, load };
}
