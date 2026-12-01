<script setup>
    import { computed, ref } from "vue";
    import { useRoute, useRouter } from "vue-router";
    import TicketSummary from "../components/TicketSummary.vue";
    import { MOCK_PASSWORD, mockUsers } from "../mocks/users.js";
    import { useAuthStore } from "../stores/auth.js";
    import { safeRedirect } from "../utils/redirect.js";

    const route = useRoute();
    const router = useRouter();
    const auth = useAuthStore();

    const email = ref("");
    const password = ref("");
    const submitting = ref(false);
    const error = ref("");

    // Where to go after sign-in. Never leaves this app, and never loops back to sign-in.
    const target = computed(() => {
        const path = safeRedirect(route.query.redirect);
        return router.resolve(path).name === "SignIn" ? "/" : path;
    });

    // If the user was on the way to checkout, show the ticket choice they picked.
    const booking = computed(() => {
        const resolved = router.resolve(target.value);
        if (resolved.name !== "Checkout") return null;
        return {
            eventId: String(resolved.params.id),
            tierId: String(resolved.query.tier ?? ""),
            qty: String(resolved.query.qty ?? "1"),
        };
    });

    // TODO(EBS-8): remove the demo hint once the real sign-in and register forms exist.
    const demoHint = import.meta.env.DEV ? `${mockUsers[0].email} / ${MOCK_PASSWORD}` : "";

    async function submit() {
        if (submitting.value) return;
        error.value = "";
        submitting.value = true;
        try {
            await auth.signIn({ email: email.value.trim(), password: password.value });
        } catch (e) {
            error.value =
                e.response?.status === 401
                    ? "Wrong email or password. Check them and try again."
                    : "We could not sign you in. Check your connection and try again.";
            submitting.value = false;
            return;
        }
        submitting.value = false;
        await router.replace(target.value);
    }
</script>

<template>
    <section class="signin">
        <div class="signin-head">
            <div class="label">{{ booking ? "One step before checkout /" : "Sign in /" }}</div>
            <h1 class="display signin-title">{{ booking ? "Sign in to book" : "Sign in" }}</h1>
            <p class="signin-copy">
                {{
                    booking
                        ? "Your ticket choice is saved. Sign in and you come straight back here."
                        : "Use your email and password to sign in."
                }}
            </p>
        </div>

        <TicketSummary
            v-if="booking"
            class="signin-summary"
            :event-id="booking.eventId"
            :tier-id="booking.tierId"
            :qty="booking.qty"
        />

        <form class="signin-form" novalidate @submit.prevent="submit">
            <div class="signin-field">
                <label class="label" for="signin-email">Email address</label>
                <input
                    id="signin-email"
                    v-model="email"
                    class="form-control"
                    type="email"
                    name="email"
                    autocomplete="username"
                    required
                />
            </div>
            <div class="signin-field">
                <label class="label" for="signin-password">Password</label>
                <input
                    id="signin-password"
                    v-model="password"
                    class="form-control"
                    type="password"
                    name="password"
                    autocomplete="current-password"
                    required
                />
            </div>
            <div class="signin-error mono" aria-live="polite">{{ error }}</div>
            <button type="submit" class="btn btn-primary" :disabled="submitting">
                <span
                    v-if="submitting"
                    class="spinner-border spinner-border-sm me-2"
                    aria-hidden="true"
                ></span>
                {{ submitting ? "Signing in" : "Continue" }}
            </button>
            <p v-if="demoHint" class="signin-demo mono">Demo account: {{ demoHint }}</p>
            <!-- TODO(EBS-8): register link, Google sign-in (left out: one red button per screen), terms line. -->
        </form>
    </section>
</template>
