<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import CheckoutStrip from "../../mods/checkout/components/CheckoutStrip.vue";
    import TimesUpDialog from "../../mods/checkout/components/TimesUpDialog.vue";
    import CheckField from "../../components/ui/CheckField.vue";
    import PaymentFailed from "../../mods/payments/components/PaymentFailed.vue";
    import PaymentMethods from "../../mods/payments/components/PaymentMethods.vue";
    import PaymentProcessing from "../../mods/payments/components/PaymentProcessing.vue";
    import PaymentSummary from "../../mods/payments/components/PaymentSummary.vue";
    import ProviderCardFields from "../../mods/payments/components/ProviderCardFields.vue";
    import StripeCardFields from "../../mods/payments/components/StripeCardFields.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { DEMO_TOKEN } from "../../mods/payments/lib/provider.js";
    import { stripeConfigured } from "../../mods/payments/lib/stripe.js";
    import { useMocks } from "../../api.js";
    import { fetchHold } from "../../mods/checkout/checkout.api.js";
    import {
        fetchPayment,
        fetchPaymentOptions,
        startPayment,
    } from "../../mods/payments/payments.api.js";
    import { goToProvider } from "../../mods/payments/lib/leave.js";
    import { createPaymentSession } from "../../mods/payments/lib/paymentSession.js";
    import { useAuthStore } from "../../mods/auth/auth.store.js";
    import { signOutAndLeave } from "../../mods/auth/lib/signOut.js";
    import { clockOffset, remainingMs } from "../../mods/checkout/lib/hold.js";
    import {
        failureReasonText,
        payButtonText,
        usableMethods,
    } from "../../mods/payments/lib/payment.js";

    const route = useRoute();
    const router = useRouter();
    const auth = useAuthStore();

    const state = ref("loading"); // loading | ready | expired | unavailable | error
    const problem = ref("");
    const hold = ref(null);
    const options = ref(null);
    const offset = ref(0);
    const method = ref("");
    const newsOptIn = ref(false);
    const failure = ref(null); // { method, reason, remaining } after a failed payment
    const cardFields = ref(null);

    // The payment itself is the session's: it owns the attempt, the polling and the way back from
    // a provider page. This page shows its phases.
    const session = createPaymentSession(
        { startPayment, fetchPayment, fetchHold },
        { navigate: (url) => goToProvider(router, url) },
    );

    const eventId = computed(() => String(route.params.id));
    const holdId = computed(() => String(route.query.hold ?? ""));
    // The server names the provider; the card form follows it. The stand-in is for the fake
    // provider and mock mode, Stripe.js for Stripe, and PayMongo's card form is not built yet.
    const provider = computed(() => options.value?.provider ?? "");
    const cardComponent = computed(() =>
        provider.value === "stripe" ? StripeCardFields : ProviderCardFields,
    );
    const cardReady = computed(() => {
        if (provider.value === "stripe") return stripeConfigured();
        return provider.value === "fake";
    });
    const usable = computed(() => usableMethods(options.value?.methods ?? [], cardReady.value));
    // The demo link is for mock mode only. It stays out of the way while Card is open (Figma 46-1280).
    const showDemo = computed(() => useMocks && method.value !== "card");
    const processing = computed(
        () =>
            session.payment !== null &&
            (session.phase === "processing" || session.phase === "redirecting"),
    );
    const starting = computed(() => session.phase === "starting");
    const retry = computed(() => failure.value?.method === method.value);
    const buttonText = computed(() =>
        hold.value ? payButtonText(method.value, hold.value.total, { retry: retry.value }) : "",
    );

    // A way to pay that is not (or no longer) listed is replaced by the first one that is; a row
    // the server lists again turns on by itself.
    watch(usable, (list) => {
        if (!list.includes(method.value)) method.value = list[0] ?? "";
    });

    let alive = true;
    let requestId = 0;
    onBeforeUnmount(() => {
        alive = false;
        session.dispose();
    });

    // Turns the server's answer into the page state. 401 is handled by the API client.
    function fail(error) {
        const status = error.response?.status;
        if (status === 404) {
            problem.value = "We could not find those tickets.";
            state.value = "unavailable";
        } else {
            problem.value =
                error.response?.status === 503 && error.response?.data?.message
                    ? error.response.data.message
                    : "We could not load the payment step. Check your connection and try again.";
            state.value = "error";
        }
    }

    function goToConfirmation() {
        router.replace({ name: "BookingConfirmation", params: { ref: session.bookingRef } });
    }

    async function load() {
        const id = ++requestId;
        state.value = "loading";
        failure.value = null;
        if (!holdId.value) {
            problem.value = "There are no tickets to pay for. Pick your tickets first.";
            state.value = "unavailable";
            return;
        }
        try {
            const [data, paymentOptions] = await Promise.all([
                fetchHold(holdId.value),
                fetchPaymentOptions(holdId.value),
            ]);
            if (!alive || id !== requestId) return;
            hold.value = data;
            options.value = paymentOptions;
            offset.value = clockOffset(data.serverNow);
            if (!usable.value.includes(method.value)) method.value = usable.value[0] ?? "";
            // A payment this buyer started and has not seen the end of (the way back from a
            // provider page, or a reload) is read first: it may already be paid.
            await session.resume(holdId.value);
            if (!alive || id !== requestId) return;
            if (session.phase === "paid") {
                goToConfirmation();
            } else if (data.status === "released") {
                problem.value = "These tickets were given back.";
                state.value = "unavailable";
            } else if (data.status === "paid") {
                problem.value = "These tickets are already paid for.";
                state.value = "unavailable";
            } else if (!data.qty) {
                // Nothing chosen (all steppers at 0): back to Checkout, not a Pay button.
                await router.replace({
                    name: "Checkout",
                    params: { id: eventId.value },
                    query: { hold: data.id },
                });
            } else {
                state.value = data.status === "expired" ? "expired" : "ready";
                showSession(session.phase);
            }
        } catch (error) {
            if (!alive || id !== requestId) return;
            fail(error);
        }
    }

    watch([() => route.params.id, () => route.query.hold, () => route.query.return], () => {
        if (route.name === "CheckoutPayment") load();
    });
    load();

    // What the session's phase means for the page.
    function showSession(phase) {
        if (!hold.value || state.value === "loading") return;
        if (phase === "paid") {
            goToConfirmation();
        } else if (phase === "ended") {
            state.value = "expired";
        } else if (phase === "unavailable") {
            problem.value = session.problem;
            state.value = "unavailable";
        } else if (phase === "unknown") {
            problem.value = session.problem;
            state.value = "error";
        } else if (phase === "failed") {
            failure.value = {
                method: session.failure.method || method.value,
                reason: failureReasonText(session.failure.code),
                remaining: remainingMs(hold.value.expiresAt, Date.now(), offset.value),
            };
        } else if (phase === "processing" || phase === "starting") {
            failure.value = null;
        }
    }
    watch(() => session.phase, showSession);

    // The hold ran out. A payment that is already running is left to finish first.
    function holdEnded() {
        session.holdEnded();
        if (session.phase === "ended") state.value = "expired";
    }

    function retryAfterError() {
        if (session.phase === "unknown") {
            state.value = "ready";
            session.retry(holdId.value);
        } else {
            load();
        }
    }

    function pay({ simulate = false } = {}) {
        if (state.value !== "ready" || !method.value) return;
        let tokenize = null;
        if (method.value === "card") {
            tokenize = simulate
                ? async () => ({ token: DEMO_TOKEN })
                : async () => (await cardFields.value?.tokenize()) ?? null;
        }
        session.pay(holdId.value, {
            method: method.value,
            newsOptIn: newsOptIn.value,
            tokenize,
            simulate,
        });
    }

    // Starts again from the review page with the same choice.
    function holdAgain() {
        router.push({
            name: "Checkout",
            params: { id: eventId.value },
            query: {
                tier: hold.value.tier.id,
                qty: hold.value.qty,
                lines: (hold.value.items ?? []).map((i) => `${i.tierId}:${i.qty}`).join(","),
            },
        });
    }

    async function notYou() {
        await signOutAndLeave(auth, router, {
            name: "SignIn",
            query: { redirect: route.fullPath },
        });
    }
</script>

<template>
    <section class="payment">
        <LoadingState v-if="state === 'loading'" label="Loading your order" />

        <EmptyState
            v-else-if="state === 'unavailable'"
            heading-tag="h1"
            title="Tickets not available"
            :message="problem"
        >
            <RouterLink class="ghost" :to="{ name: 'EventDetail', params: { id: eventId } }">
                Back to the event
            </RouterLink>
        </EmptyState>

        <ErrorState
            v-else-if="state === 'error'"
            title="Payment did not load"
            :message="problem"
            retryable
            @retry="retryAfterError"
        />

        <template v-else>
            <div :inert="state === 'expired' ? '' : undefined">
                <CheckoutStrip
                    :event="hold.event"
                    :current="2"
                    :expires-at="hold.expiresAt"
                    :offset="offset"
                    @expired="holdEnded"
                />

                <PaymentProcessing
                    v-if="processing"
                    :method="session.payment.method"
                    :order-ref="session.payment.ref"
                    :total="session.payment.amount"
                    :test-mode="options.testMode"
                />

                <div v-else class="payment-grid">
                    <div class="payment-main">
                        <h1 class="visually-hidden">Payment</h1>

                        <PaymentFailed
                            v-if="failure"
                            :method="failure.method"
                            :reason="failure.reason"
                            :remaining-ms="failure.remaining"
                        />

                        <section class="payment-block" aria-labelledby="contact-heading">
                            <h2 id="contact-heading" class="label payment-heading">Contact /</h2>
                            <div class="payment-contact">
                                <div class="payment-contact-who">
                                    <div class="payment-contact-name">
                                        {{ hold.purchaser.name }}
                                    </div>
                                    <div class="mono payment-contact-email">
                                        {{ hold.purchaser.email }} · tickets go here
                                    </div>
                                    <!-- TODO(EBS-92): Kenneth confirms the mobile line on step 02. -->
                                    <div
                                        v-if="hold.purchaser.mobile"
                                        class="mono payment-contact-mobile"
                                        data-test="contact-mobile"
                                    >
                                        {{ hold.purchaser.mobile }}
                                    </div>
                                </div>
                                <button type="button" class="payment-notyou label" @click="notYou">
                                    Not you?
                                </button>
                            </div>
                        </section>

                        <div class="payment-block">
                            <PaymentMethods
                                v-model="method"
                                :methods="options.methods"
                                :card-ready="cardReady"
                                :disabled="state === 'expired'"
                            />
                            <component
                                :is="cardComponent"
                                v-if="method === 'card'"
                                ref="cardFields"
                                :disabled="state === 'expired'"
                            />
                        </div>

                        <p
                            v-if="session.problem && session.phase === 'idle'"
                            class="field-error"
                            role="alert"
                        >
                            {{ session.problem }}
                        </p>

                        <p class="payment-policy">
                            Paid tickets can't be cancelled here in v1. For changes, contact the
                            organiser from My Bookings. Name changes allowed until 24 hours before
                            gates.
                        </p>
                        <!-- TODO(EBS-20): the organiser name is a placeholder until Kenneth confirms it. -->
                        <CheckField
                            v-model="newsOptIn"
                            class="payment-news"
                            label="Send me news from Live Nation PH (optional)"
                        />
                        <button
                            v-if="showDemo"
                            type="button"
                            class="payment-demo"
                            @click="pay({ simulate: true })"
                        >
                            Demo: simulate a failed payment →
                        </button>
                    </div>

                    <PaymentSummary
                        class="payment-side"
                        :lines="hold.lines"
                        :total="hold.total"
                        :provider-label="options.providerLabel"
                    >
                        <button
                            type="button"
                            class="btn btn-primary"
                            :disabled="state === 'expired' || starting || !method"
                            @click="pay()"
                        >
                            {{ buttonText }}
                        </button>
                    </PaymentSummary>
                </div>
            </div>

            <TimesUpDialog
                v-if="state === 'expired'"
                :hold-minutes="hold.holdMinutes"
                :qty="hold.qty"
                :tier-name="hold.tier.name"
                :event-id="eventId"
                @again="holdAgain"
            />
        </template>
    </section>
</template>

<style scoped>
    .payment {
        padding-bottom: 128px;
    }
    /* Figma 46-1280: the form at x 64 to 808, the panel at x 904 to 1344, both from y 255.
       The page ends after the last control, 128px below it. */
    .payment-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(320px, 440px);
        gap: 24px 96px;
        align-items: start;
        max-width: 1280px;
        margin-top: 64px;
    }
    .payment-block {
        margin-bottom: 33px;
    }
    .payment-heading {
        margin: 0 0 32px;
    }
    /* Contact card: 89px high, content 21px in from the edge (1px border + 20px). */
    .payment-contact {
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        min-height: 89px;
        padding: 20px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .payment-contact-name {
        color: var(--ah-bone);
        font-size: 1.0625rem;
        line-height: 1.4;
    }
    .payment-contact-email,
    .payment-contact-mobile {
        margin-top: 4px;
        color: var(--ah-ash);
        overflow-wrap: anywhere;
    }
    .payment-notyou,
    .payment-demo {
        padding: 0;
        border: 0;
        background: none;
    }
    .payment-notyou {
        color: var(--ah-signal);
        text-align: right;
        text-decoration: none;
    }
    .payment-notyou:hover {
        color: var(--ah-bone);
    }
    .payment-demo {
        display: block;
        margin-top: 32px;
        color: var(--ah-ash);
        font: 400 0.6875rem/1.4 var(--ah-font-mono);
        letter-spacing: 0.045em;
        text-align: left;
        text-transform: uppercase;
    }
    .payment-demo:hover {
        color: var(--ah-bone);
    }
    /* Figma 46-1280: the label starts 16px after the box on this screen. */
    .payment-news {
        gap: 16px;
    }
    .payment-policy {
        max-width: 702px;
        margin: 0 0 12px;
        color: var(--ah-ash);
        font-size: 0.875rem;
        line-height: 1.5;
    }
    @media (max-width: 1199.98px) {
        .payment-grid {
            column-gap: 48px;
        }
    }
    /* Phone (Figma 43-1036): one column, the summary last and not pinned. */
    @media (max-width: 767.98px) {
        .payment {
            padding-bottom: 48px;
        }
        .payment-grid {
            grid-template-columns: minmax(0, 1fr);
            row-gap: 34px;
            margin-top: 30px;
        }
        .payment-contact {
            flex-direction: column;
            align-items: flex-start;
            justify-content: center;
            gap: 16px;
        }
        /* The email stays on one line: a little smaller, as Figma 43-1036 has it. */
        .payment-contact-email,
        .payment-contact-mobile {
            font-size: 0.6875rem;
        }
        .payment-notyou {
            text-align: left;
        }
        .payment-demo {
            margin-top: 24px;
        }
    }
</style>
