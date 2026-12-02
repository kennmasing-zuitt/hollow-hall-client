<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import CheckoutSteps from "../components/checkout/CheckoutSteps.vue";
    import HoldCountdown from "../components/checkout/HoldCountdown.vue";
    import TimesUpDialog from "../components/checkout/TimesUpDialog.vue";
    import DateTime from "../components/DateTime.vue";
    import CheckField from "../components/form/CheckField.vue";
    import PaymentFailed from "../components/payment/PaymentFailed.vue";
    import PaymentMethods from "../components/payment/PaymentMethods.vue";
    import PaymentProcessing from "../components/payment/PaymentProcessing.vue";
    import PaymentSummary from "../components/payment/PaymentSummary.vue";
    import ProviderCardFields from "../components/payment/ProviderCardFields.vue";
    import TestModeNote from "../components/payment/TestModeNote.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { DEMO_TOKEN } from "../payments/provider.js";
    import { fetchHold } from "../services/checkout.js";
    import { fetchPayment, fetchPaymentOptions, startPayment } from "../services/payments.js";
    import { useAuthStore } from "../stores/auth.js";
    import { clockOffset, remainingMs } from "../utils/hold.js";
    import { failureReasonText, PAYMENT_POLL_MS, payButtonText } from "../utils/payment.js";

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
    const submitting = ref(false);
    const payment = ref(null); // set while the provider works
    const failure = ref(null); // { method, reason, remaining } after a failed payment
    const cardFields = ref(null);

    const eventId = computed(() => String(route.params.id));
    const holdId = computed(() => String(route.query.hold ?? ""));
    const showDemo = import.meta.env.VITE_USE_MOCKS !== "false";
    const processing = computed(() => payment.value !== null);
    const retry = computed(() => failure.value?.method === method.value);
    const buttonText = computed(() =>
        hold.value ? payButtonText(method.value, hold.value.total, { retry: retry.value }) : "",
    );

    let alive = true;
    let requestId = 0;
    let pollTimer = null;
    let endedWhileProcessing = false;
    onBeforeUnmount(() => {
        alive = false;
        clearTimeout(pollTimer);
    });

    // Turns the server's answer into the page state. 401 is handled by the API client.
    function fail(error) {
        const status = error.response?.status;
        if (status === 404) {
            problem.value = "We could not find those tickets.";
            state.value = "unavailable";
        } else {
            problem.value =
                "We could not load the payment step. Check your connection and try again.";
            state.value = "error";
        }
    }

    async function load() {
        const id = ++requestId;
        state.value = "loading";
        payment.value = null;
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
            if (!paymentOptions.methods.includes(method.value)) {
                method.value = paymentOptions.methods[0] ?? "";
            }
            if (data.status === "released") {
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
            }
        } catch (error) {
            if (!alive || id !== requestId) return;
            fail(error);
        }
    }

    watch([() => route.params.id, () => route.query.hold], () => {
        if (route.name === "CheckoutPayment") load();
    });
    load();

    // The hold ran out. A payment that is already running is left to finish first.
    function holdEnded() {
        if (processing.value) endedWhileProcessing = true;
        else state.value = "expired";
    }

    function showFailure(failedMethod, code) {
        payment.value = null;
        failure.value = {
            method: failedMethod,
            reason: failureReasonText(code),
            remaining: remainingMs(hold.value.expiresAt, Date.now(), offset.value),
        };
        if (endedWhileProcessing) state.value = "expired";
    }

    // Asks the server every 2 seconds until the payment is finished.
    function poll(current, misses = 0) {
        pollTimer = setTimeout(async () => {
            try {
                const next = await fetchPayment(current.id);
                if (!alive) return;
                if (next.status === "succeeded") {
                    await router.replace({
                        name: "BookingConfirmation",
                        params: { ref: next.bookingRef },
                    });
                } else if (next.status === "failed") {
                    showFailure(next.method, next.failureCode);
                } else {
                    poll(current);
                }
            } catch {
                if (!alive) return;
                if (misses < 2) {
                    poll(current, misses + 1);
                } else {
                    // The payment may have gone through: do not say "you weren't charged".
                    problem.value =
                        "We could not check your payment. Check your connection and try again. Do not pay twice.";
                    state.value = "error";
                }
            }
        }, PAYMENT_POLL_MS);
    }

    function retryAfterError() {
        if (payment.value) {
            state.value = "ready";
            poll(payment.value);
        } else {
            load();
        }
    }

    async function pay({ simulate = false } = {}) {
        if (state.value !== "ready" || submitting.value || processing.value) return;
        submitting.value = true;
        try {
            const body = { method: method.value, newsOptIn: newsOptIn.value };
            if (method.value === "card") {
                if (simulate) {
                    body.token = DEMO_TOKEN;
                } else {
                    const card = await cardFields.value?.tokenize();
                    if (!card) return;
                    body.token = card.token;
                }
            }
            if (simulate) body.simulate = "fail";
            const started = await startPayment(holdId.value, body);
            if (!alive) return;
            failure.value = null;
            payment.value = started;
            poll(started);
        } catch (error) {
            if (!alive) return;
            const status = error.response?.status;
            if (status === 410) {
                state.value = "expired";
            } else if (status === 404 || status === 409) {
                problem.value = error.response?.data?.message || "These tickets are not available.";
                state.value = "unavailable";
            } else {
                showFailure(method.value, "network_error");
            }
        } finally {
            submitting.value = false;
        }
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
        await auth.signOut();
        router.push({ name: "SignIn", query: { redirect: route.fullPath } });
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
                <div class="payment-strip">
                    <div class="payment-event">
                        <div class="label">{{ hold.event.title }}</div>
                        <div class="mono payment-when">
                            <DateTime :value="hold.event.startsAt" /> · {{ hold.event.venue }}
                        </div>
                        <TestModeNote v-if="options.testMode" class="payment-strip-test" />
                    </div>
                    <CheckoutSteps :current="2" />
                    <HoldCountdown
                        :expires-at="hold.expiresAt"
                        :offset="offset"
                        @expired="holdEnded"
                    />
                </div>

                <PaymentProcessing
                    v-if="processing"
                    :method="payment.method"
                    :order-ref="payment.ref"
                    :total="payment.amount"
                    :test-mode="options.testMode"
                />

                <div v-else class="payment-body">
                    <div class="payment-main">
                        <h1 class="visually-hidden">Payment</h1>

                        <PaymentFailed
                            v-if="failure"
                            :method="failure.method"
                            :reason="failure.reason"
                            :remaining-ms="failure.remaining"
                        />

                        <section class="payment-block" aria-labelledby="contact-heading">
                            <h2 id="contact-heading" class="label">Contact /</h2>
                            <div class="payment-contact">
                                <div>
                                    <div class="payment-contact-name">
                                        {{ hold.purchaser.name }}
                                    </div>
                                    <div class="mono payment-contact-email">
                                        {{ hold.purchaser.email }} · tickets go here
                                    </div>
                                </div>
                                <button type="button" class="payment-notyou label" @click="notYou">
                                    Not you?
                                </button>
                            </div>
                        </section>

                        <PaymentMethods
                            v-model="method"
                            class="payment-block"
                            :methods="options.methods"
                            :disabled="state === 'expired'"
                        />
                        <ProviderCardFields
                            v-if="method === 'card'"
                            ref="cardFields"
                            :disabled="state === 'expired'"
                        />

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
                            class="payment-demo label"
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
                        :test-mode="options.testMode"
                    >
                        <button
                            type="button"
                            class="btn btn-primary"
                            :disabled="state === 'expired' || submitting"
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
    .payment-strip {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        justify-content: space-between;
        gap: 24px 48px;
        padding: 32px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .payment-when {
        margin-top: 8px;
        text-transform: uppercase;
    }
    .payment-strip-test {
        margin-top: 8px;
    }
    .payment-body {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 400px;
        gap: 24px 96px;
        align-items: start;
        margin-top: 64px;
    }
    .payment-block {
        margin-bottom: 48px;
    }
    .payment-contact {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-top: 24px;
        padding: 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .payment-contact-name {
        color: var(--ah-white);
        font-size: 1.125rem;
    }
    .payment-contact-email {
        margin-top: 4px;
        color: var(--ah-ash);
        overflow-wrap: anywhere;
    }
    .payment-notyou,
    .payment-demo {
        padding: 0;
        border: 0;
        background: none;
        color: var(--ah-signal);
        text-decoration: underline;
        text-underline-offset: 4px;
    }
    .payment-notyou:hover,
    .payment-demo:hover {
        color: var(--ah-bone);
    }
    .payment-demo {
        margin-top: 32px;
        color: var(--ah-ash);
        text-decoration: none;
    }
    .payment-policy {
        max-width: 60ch;
        margin: 36px 0 16px;
        color: var(--ah-ash);
    }
    @media (max-width: 991.98px) {
        .payment-body {
            grid-template-columns: minmax(0, 1fr);
            margin-top: 40px;
        }
    }
</style>
