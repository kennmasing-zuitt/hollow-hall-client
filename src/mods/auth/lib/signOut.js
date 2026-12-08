import { notify } from "../../../lib/notify.js";

// TODO(EBS-88): Kenneth confirms this copy, and that a failed sign-out keeps the user signed in.
export const SIGN_OUT_FAILED = "We could not sign you out. Check your connection and try again.";

// The one way to sign out. Goes to `to` (a router location) only after the server ended the
// session. When it did not, the user stays where they are, still signed in, and is told.
// Returns true when signed out.
export async function signOutAndLeave(auth, router, to) {
    const { serverSignedOut } = await auth.signOut();
    if (!serverSignedOut) {
        notify().error(SIGN_OUT_FAILED);
        return false;
    }
    if (to) await router.push(to);
    return true;
}
