import { onMounted, ref } from "vue";
import { currentEpoch } from "../../../api.js";
import { getProfile } from "../account.api.js";

// Loads the signed-in user's profile for the Account pages.
// An answer is used only if it is the newest load and the session did not change meanwhile
// (sign-out, another account): a late answer must not show the old user's data.
// `status` is the HTTP status of a failed load (401 = signed out), or 0 for no answer.
export function useProfileData() {
    const profile = ref(null);
    const loading = ref(true);
    const failed = ref(false);
    const status = ref(0);
    let latest = 0;

    async function load() {
        const mine = (latest += 1);
        const epoch = currentEpoch();
        loading.value = true;
        failed.value = false;
        status.value = 0;
        try {
            const result = await getProfile();
            if (mine !== latest || epoch !== currentEpoch()) return;
            profile.value = result;
        } catch (e) {
            if (mine !== latest || epoch !== currentEpoch()) return;
            failed.value = true;
            status.value = e?.response?.status ?? 0;
        }
        loading.value = false;
    }

    onMounted(load);
    return { profile, loading, failed, status, load };
}
