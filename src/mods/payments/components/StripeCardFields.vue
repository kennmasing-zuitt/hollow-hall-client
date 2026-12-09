<script setup>
    import { onBeforeUnmount, onMounted, ref } from "vue";
    import { getStripe } from "../lib/stripe.js";

    // The card form for Stripe: Stripe.js Elements. The card number, expiry and security
    // code are typed into Stripe's own iframes: they never reach this code, our API, logs or web
    // storage. The parent calls tokenize() and gets a PaymentMethod id (`pm_...`) back, the only
    // thing our server sees. The name on the card is ours and goes to Stripe, not to our server.
    defineProps({
        disabled: { type: Boolean, default: false },
    });

    const numberHost = ref(null);
    const expiryHost = ref(null);
    const cvcHost = ref(null);
    const name = ref("");
    const errors = ref({});
    const loadError = ref("");
    // The card number shows the focus look when the form opens (Figma 46-1280), as the stand-in.
    const open = ref(true);
    const focused = ref("");

    let stripe = null;
    let elements = {};

    const FIELD_OF = { number: "number", expiry: "expiry", cvc: "cvc" };
    function fieldOf(error) {
        const code = String(error?.code ?? "");
        return Object.keys(FIELD_OF).find((field) => code.includes(field)) ?? "number";
    }

    function elementStyle() {
        const css = getComputedStyle(document.documentElement);
        const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
        return {
            base: {
                color: color("--ah-bone", "#e8e4dc"),
                fontFamily: "ui-monospace, Menlo, Consolas, monospace",
                fontSize: "13px",
                letterSpacing: "0.08em",
                "::placeholder": { color: color("--ah-ash", "#8a8a8a") },
            },
            invalid: { color: color("--ah-signal", "#ff5a36") },
        };
    }

    onMounted(async () => {
        stripe = await getStripe();
        if (!stripe) {
            loadError.value = "We could not load the card form. Reload the page and try again.";
            return;
        }
        const set = stripe.elements();
        const style = elementStyle();
        const made = {
            number: set.create("cardNumber", { style, placeholder: "0000 0000 0000 0000" }),
            expiry: set.create("cardExpiry", { style, placeholder: "MM / YY" }),
            cvc: set.create("cardCvc", { style, placeholder: "•••" }),
        };
        const hosts = { number: numberHost, expiry: expiryHost, cvc: cvcHost };
        for (const [field, element] of Object.entries(made)) {
            element.mount(hosts[field].value);
            element.on("focus", () => {
                open.value = false;
                focused.value = field;
            });
            element.on("blur", () => {
                if (focused.value === field) focused.value = "";
            });
            // Stripe's own text, shown under the field; it clears when the entry is fine.
            element.on("change", (event) => {
                errors.value = { ...errors.value, [field]: event.error?.message ?? "" };
            });
        }
        elements = made;
    });

    // Resolves { token } (a PaymentMethod id), or null when a field is wrong or Stripe refused the
    // card. The messages show under the fields.
    async function tokenize() {
        if (!stripe || !elements.number) return null;
        if (!name.value.trim()) {
            errors.value = { ...errors.value, name: "Enter the name on the card." };
            return null;
        }
        errors.value = { ...errors.value, name: "" };
        const { paymentMethod, error } = await stripe.createPaymentMethod({
            type: "card",
            card: elements.number,
            billing_details: { name: name.value.trim() },
        });
        if (error || !paymentMethod?.id) {
            errors.value = {
                ...errors.value,
                [fieldOf(error)]: error?.message ?? "Check the card.",
            };
            return null;
        }
        for (const element of Object.values(elements)) element.clear();
        name.value = "";
        return { token: paymentMethod.id };
    }

    defineExpose({ tokenize });
    onBeforeUnmount(() => {
        for (const element of Object.values(elements)) element.destroy();
        elements = {};
        name.value = "";
    });
</script>

<template>
    <div class="card-fields" data-test="card-fields" data-provider="stripe" @focusin="open = false">
        <p v-if="loadError" class="field-error" role="alert">{{ loadError }}</p>
        <div class="card-field">
            <label class="label card-label" for="stripe-card-number">Card number</label>
            <div
                id="stripe-card-number"
                ref="numberHost"
                class="form-control stripe-slot"
                :class="{
                    'is-invalid': errors.number,
                    'is-open': open,
                    'is-focused': focused === 'number',
                    'is-disabled': disabled,
                }"
            ></div>
            <p v-if="errors.number" class="field-error">{{ errors.number }}</p>
        </div>
        <div class="card-row">
            <div class="card-field">
                <label class="label card-label" for="stripe-card-expiry">Expiry (MM / YY)</label>
                <div
                    id="stripe-card-expiry"
                    ref="expiryHost"
                    class="form-control stripe-slot"
                    :class="{
                        'is-invalid': errors.expiry,
                        'is-focused': focused === 'expiry',
                        'is-disabled': disabled,
                    }"
                ></div>
                <p v-if="errors.expiry" class="field-error">{{ errors.expiry }}</p>
            </div>
            <div class="card-field">
                <label class="label card-label" for="stripe-card-cvc">Security code</label>
                <div
                    id="stripe-card-cvc"
                    ref="cvcHost"
                    class="form-control stripe-slot"
                    :class="{
                        'is-invalid': errors.cvc,
                        'is-focused': focused === 'cvc',
                        'is-disabled': disabled,
                    }"
                ></div>
                <p v-if="errors.cvc" class="field-error">{{ errors.cvc }}</p>
            </div>
        </div>
        <div class="card-field">
            <label class="label card-label" for="card-name">Name on card</label>
            <input
                id="card-name"
                v-model="name"
                class="form-control"
                :class="{ 'is-invalid': errors.name, 'is-upper': true }"
                type="text"
                autocomplete="cc-name"
                :disabled="disabled"
                :aria-invalid="errors.name ? 'true' : undefined"
                :aria-describedby="errors.name ? 'card-name-error' : undefined"
            />
            <p v-if="errors.name" id="card-name-error" class="field-error">{{ errors.name }}</p>
        </div>
        <p class="card-note">No postal code needed · 3-D Secure may open your bank app</p>
    </div>
</template>

<style scoped>
    /* The same panel as the stand-in card form (Figma 46-1280). */
    .card-fields {
        display: flex;
        flex-direction: column;
        gap: 16px;
        margin: 12px 0 0;
        padding: 20px;
        border: 1px solid var(--ah-primary);
        background: var(--ah-stage);
    }
    .card-field {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
    }
    .card-label {
        margin: 0;
        line-height: 1.1;
    }
    .card-row {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
    }
    /* Stripe's iframe sits inside the same box as an input: 48px high, 14px 16px of padding. */
    .stripe-slot {
        box-sizing: border-box;
    }
    .stripe-slot.is-focused {
        border-color: var(--ah-signal);
        background: var(--ah-stage);
    }
    .stripe-slot.is-disabled {
        opacity: 0.5;
        pointer-events: none;
    }
    .card-field .form-control {
        color: var(--ah-ash);
    }
    .card-field .form-control:focus {
        color: var(--ah-white);
    }
    .form-control.is-open:not(.is-invalid) {
        border-color: var(--ah-signal);
    }
    .form-control.is-upper {
        text-transform: uppercase;
    }
    .card-note {
        margin: 0;
        color: var(--ah-ash);
        font: 400 0.6875rem/1.4 var(--ah-font-mono);
        letter-spacing: 0.045em;
        text-transform: uppercase;
    }
    @media (max-width: 767.98px) {
        .card-row {
            gap: 12px;
        }
        .card-row .card-label {
            letter-spacing: 0.12em;
            white-space: nowrap;
        }
    }
</style>
