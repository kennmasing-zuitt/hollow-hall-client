<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import EnquiryForm from "../../mods/enquiries/components/EnquiryForm.vue";
    import EnquirySent from "../../mods/enquiries/components/EnquirySent.vue";
    import EnquirySummary from "../../mods/enquiries/components/EnquirySummary.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { sendEnquiry } from "../../mods/enquiries/enquiries.api.js";
    import { normalizePhMobile } from "../../mods/enquiries/lib/enquiry.js";
    import { fetchEvent } from "../../mods/events/events.api.js";
    import { getProfile } from "../../mods/account/account.api.js";
    import { useAuthStore } from "../../mods/auth/auth.store.js";
    import { signOutAndLeave } from "../../mods/auth/lib/signOut.js";
    import { formatSubBarDate } from "../../lib/format.js";

    const route = useRoute();
    const router = useRouter();
    const auth = useAuthStore();

    const state = ref("loading"); // loading | error | missing | ready | sent
    const event = ref(null);
    const mobile = ref("");
    const errors = ref({});
    const busy = ref(false);
    const formError = ref("");
    const sent = ref(null);

    const eventId = computed(() => String(route.params.id));
    const tier = computed(() => event.value?.tiers?.find((t) => t.id === route.params.tierId));
    const tierName = computed(() => tier.value?.name ?? "Skybox");
    // The eyebrow names the headliner, not the tour title.
    const headliner = computed(
        () => event.value?.lineup?.headliner ?? event.value?.acts?.[0] ?? event.value?.title ?? "",
    );

    // Only the latest request may change the page.
    let requestId = 0;
    let alive = true;
    // Set before the first await, so a double click or Enter plus click makes one request.
    let sending = false;
    onBeforeUnmount(() => {
        alive = false;
    });

    async function load() {
        const id = ++requestId;
        state.value = "loading";
        sent.value = null;
        errors.value = {};
        formError.value = "";
        // A send for the page we are leaving is ignored when it answers: free the new form.
        sending = false;
        busy.value = false;
        try {
            const data = await fetchEvent(eventId.value);
            if (!alive || id !== requestId) return;
            event.value = data;
        } catch (error) {
            if (!alive || id !== requestId) return;
            event.value = null;
            state.value = error.response?.status === 404 ? "missing" : "error";
            return;
        }
        // Only a tier that is taken on request has an enquiry form.
        state.value = tier.value?.onRequest ? "ready" : "missing";

        // The saved mobile number is a nice-to-have: the form works without it.
        try {
            const profile = await getProfile();
            // Stored form (+639XXXXXXXXX) when it is a valid number, else as saved.
            const saved = profile?.mobile ?? "";
            if (alive && id === requestId) mobile.value = normalizePhMobile(saved) ?? saved;
        } catch {
            // The field stays empty.
        }
    }

    watch(() => [route.params.id, route.params.tierId], load, { immediate: true });

    // The sent screen shows only after the server answers 201 with a reference. No toast, and
    // nothing local, ever stands in for it. 401 is handled by the API client (src/api.js), which
    // also retries a CSRF 403 once.
    async function send(values) {
        if (sending || !tier.value) return;
        sending = true;
        const id = requestId;
        busy.value = true;
        errors.value = {};
        formError.value = "";
        try {
            const enquiry = await sendEnquiry({
                eventId: eventId.value,
                tierId: tier.value.id,
                ...values,
            });
            if (!alive || id !== requestId) return;
            if (!enquiry?.ref) {
                formError.value = "We could not send your enquiry. Try again.";
                return;
            }
            sent.value = enquiry;
            state.value = "sent";
        } catch (error) {
            if (!alive || id !== requestId) return;
            const status = error.response?.status;
            const data = error.response?.data;
            if (status === 422) {
                const fields = data?.errors;
                if (fields && typeof fields === "object" && Object.keys(fields).length) {
                    errors.value = fields;
                } else {
                    formError.value = data?.message || "Check your enquiry and try again.";
                }
            } else if (status === 429) {
                formError.value = data?.message || "Too many enquiries. Try again in an hour.";
            } else if (status === 409 || status === 404) {
                state.value = "missing";
            } else if (status !== 401) {
                formError.value = "We could not send your enquiry. Try again.";
            }
        } finally {
            if (id === requestId) {
                sending = false;
                busy.value = false;
            }
        }
    }

    // Sign out, then sign in as someone else and come back to this form.
    async function notYou() {
        await signOutAndLeave(auth, router, {
            name: "SignIn",
            query: { redirect: route.fullPath },
        });
    }
</script>

<template>
    <section class="enquiry">
        <LoadingState v-if="state === 'loading'" label="Loading the enquiry form" />

        <ErrorState
            v-else-if="state === 'error'"
            title="The enquiry form did not load"
            message="We could not load this event. Check your connection and try again."
            retryable
            @retry="load"
        />

        <EmptyState
            v-else-if="state === 'missing'"
            heading-tag="h1"
            title="No enquiry for this ticket"
            message="This ticket type cannot be requested for this event."
        >
            <RouterLink class="ghost" :to="{ name: 'EventDetail', params: { id: eventId } }">
                Back to the event
            </RouterLink>
        </EmptyState>

        <EnquirySent v-else-if="state === 'sent'" :enquiry="sent" :event="event" />

        <div v-else class="enquiry-grid">
            <div class="enquiry-main">
                <RouterLink
                    class="label enquiry-back"
                    :to="{ name: 'VipEvent', params: { id: eventId } }"
                >
                    ← VIP experiences
                </RouterLink>
                <p class="label enquiry-kicker">
                    {{ tierName }} · {{ headliner }} · {{ formatSubBarDate(event.startsAt) }}
                </p>
                <h1 class="display page-title enquiry-title">Enquire about a {{ tierName }}</h1>
                <p class="enquiry-lead">
                    No payment now. Live Nation PH replies with availability and the final price,
                    usually within 2 working days.
                </p>
                <EnquiryForm
                    :user="auth.user"
                    :max-party="tier.maxParty ?? 8"
                    :initial-mobile="mobile"
                    :errors="errors"
                    :busy="busy"
                    :form-error="formError"
                    @submit="send"
                    @not-you="notYou"
                />
            </div>
            <div class="enquiry-side">
                <EnquirySummary :event="event" :tier="tier" />
            </div>
        </div>
    </section>
</template>

<style scoped>
    /* Figma 97-3445: form 64-744 and panel 840-1280 at 1440, both starting at y 112 (the
       header is 72 px, so 40 px of top padding). Below lg it is one column. */
    .enquiry {
        padding: 40px 0 64px;
    }
    .enquiry-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 32px;
    }
    .enquiry-back {
        display: block;
        width: fit-content;
        margin-bottom: 31px;
        text-decoration: none;
    }
    .enquiry-back:hover {
        color: var(--ah-bone);
    }
    .enquiry-kicker {
        margin: 0 0 12px;
    }
    .enquiry-lead {
        max-width: 680px;
        margin: 12px 0 32px;
        color: var(--ah-bone);
        /* The frame sets 656 px for "...usually within 2" and a 26 px line pitch: that is
           16 px Instrument Sans (17 px would need 689 px and wrap before "within"). */
        font-size: 1rem;
        line-height: 26px;
    }
    /* Figma 97-4347: the phone frame starts 24 px under the header and sets the title on
       a 40 px line. */
    @media (max-width: 767.98px) {
        .enquiry {
            padding-top: 24px;
        }
        .enquiry-title {
            line-height: 1;
        }
    }
    @media (min-width: 992px) {
        /* Fluid until the exact Figma geometry (680 + 96 + 440 + 2 x 64 margin) fits. */
        .enquiry-grid {
            grid-template-columns: minmax(0, 1fr) minmax(300px, 440px);
            column-gap: 48px;
        }
    }
    @media (min-width: 1344px) {
        .enquiry-grid {
            grid-template-columns: 680px 440px;
            column-gap: 96px;
        }
    }
    /* Wider than 1440 the form and the panel are centred as one unit in the page column. */
    @media (min-width: 1441px) {
        .enquiry-grid {
            justify-content: center;
        }
    }
</style>
