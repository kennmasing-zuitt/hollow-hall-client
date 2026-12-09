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
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { DEMO_TOKEN } from "../../mods/payments/lib/provider.js";
    import { useMocks } from "../../api.js";
    import { fetchHold } from "../../mods/checkout/checkout.api.js";
    import {
        fetchPayment,
        fetchPaymentOptions,
        startPayment,
    } from "../../mods/payments/payments.api.js";
    import { useAuthStore } from "../../mods/auth/auth.store.js";
    import { signOutAndLeave } from "../../mods/auth/lib/signOut.js";
    import { clockOffset, remainingMs } from "../../mods/checkout/lib/hold.js";
    import {
        failureReasonText,
        PAYMENT_POLL_MS,
        payButtonText,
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
    const submitting = ref(false);
    const payment = ref(null); // set while the provider works
    const failure = ref(null); // { method, reason, remaining } after a failed payment
    const cardFields = ref(null);

    const eventId = computed(() => String(route.params.id));
    const holdId = computed(() => String(route.query.hold ?? ""));
    // The demo link is for mock mode only. It stays out of the way while Card is open (Figma 46-1280).
    const showDemo = computed(() => useMocks && method.value !== "card");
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
                    :method="payment.method"
                    :order-ref="payment.ref"
                    :total="payment.amount"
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
                                :disabled="state === 'expired'"
                            />
                            <ProviderCardFields
                                v-if="method === 'card'"
                                ref="cardFields"
                                :disabled="state === 'expired'"
                            />
                        </div>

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
