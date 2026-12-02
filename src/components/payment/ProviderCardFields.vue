<script setup>
    import { onBeforeUnmount, ref } from "vue";
    import { createCardToken, validateCardFields } from "../../payments/provider.js";

    // Stands in for the provider's hosted card fields. The card number, expiry, security code
    // and name live only in these refs. They are never sent to the parent, logged or stored:
    // the parent calls tokenize() and gets a token back. The fields are cleared after that
    // and when the component goes away.
    defineProps({
        disabled: { type: Boolean, default: false },
    });

    const number = ref("");
    const expiry = ref("");
    const cvc = ref("");
    const name = ref("");
    const errors = ref({});

    function clear() {
        number.value = "";
        expiry.value = "";
        cvc.value = "";
        name.value = "";
    }

    // "4242424242424242" -> "4242 4242 4242 4242"
    function onNumber(event) {
        number.value = event.target.value
            .replace(/\D/g, "")
            .slice(0, 19)
            .replace(/(\d{4})(?=\d)/g, "$1 ");
        event.target.value = number.value;
    }

    // "0829" -> "08 / 29"
    function onExpiry(event) {
        const digits = event.target.value.replace(/\D/g, "").slice(0, 4);
        expiry.value = digits.length > 2 ? `${digits.slice(0, 2)} / ${digits.slice(2)}` : digits;
        event.target.value = expiry.value;
    }

    // Resolves a token, or null when a field is wrong (the messages show under the fields).
    async function tokenize() {
        const fields = {
            number: number.value,
            expiry: expiry.value,
            cvc: cvc.value,
            name: name.value,
        };
        errors.value = validateCardFields(fields);
        if (Object.keys(errors.value).length) return null;
        try {
            return await createCardToken(fields);
        } catch (error) {
            errors.value = error.errors ?? {};
            return null;
        } finally {
            clear();
        }
    }

    defineExpose({ tokenize });
    onBeforeUnmount(clear);
</script>

<template>
    <div class="card-fields" data-test="card-fields">
        <div class="card-field">
            <label class="label" for="card-number">Card number</label>
            <input
                id="card-number"
                class="form-control"
                :class="{ 'is-invalid': errors.number }"
                type="text"
                inputmode="numeric"
                autocomplete="cc-number"
                placeholder="0000 0000 0000 0000"
                :value="number"
                :disabled="disabled"
                :aria-invalid="errors.number ? 'true' : undefined"
                :aria-describedby="errors.number ? 'card-number-error' : undefined"
                @input="onNumber"
            />
            <p v-if="errors.number" id="card-number-error" class="field-error">
                {{ errors.number }}
            </p>
        </div>
        <div class="card-row">
            <div class="card-field">
                <label class="label" for="card-expiry">Expiry (MM / YY)</label>
                <input
                    id="card-expiry"
                    class="form-control"
                    :class="{ 'is-invalid': errors.expiry }"
                    type="text"
                    inputmode="numeric"
                    autocomplete="cc-exp"
                    placeholder="MM / YY"
                    :value="expiry"
                    :disabled="disabled"
                    :aria-invalid="errors.expiry ? 'true' : undefined"
                    :aria-describedby="errors.expiry ? 'card-expiry-error' : undefined"
                    @input="onExpiry"
                />
                <p v-if="errors.expiry" id="card-expiry-error" class="field-error">
                    {{ errors.expiry }}
                </p>
            </div>
            <div class="card-field">
                <label class="label" for="card-cvc">Security code</label>
                <input
                    id="card-cvc"
                    v-model="cvc"
                    class="form-control"
                    :class="{ 'is-invalid': errors.cvc }"
                    type="password"
                    inputmode="numeric"
                    maxlength="4"
                    autocomplete="cc-csc"
                    placeholder="•••"
                    :disabled="disabled"
                    :aria-invalid="errors.cvc ? 'true' : undefined"
                    :aria-describedby="errors.cvc ? 'card-cvc-error' : undefined"
                />
                <p v-if="errors.cvc" id="card-cvc-error" class="field-error">{{ errors.cvc }}</p>
            </div>
        </div>
        <div class="card-field">
            <label class="label" for="card-name">Name on card</label>
            <input
                id="card-name"
                v-model="name"
                class="form-control"
                :class="{ 'is-invalid': errors.name }"
                type="text"
                autocomplete="cc-name"
                :disabled="disabled"
                :aria-invalid="errors.name ? 'true' : undefined"
                :aria-describedby="errors.name ? 'card-name-error' : undefined"
            />
            <p v-if="errors.name" id="card-name-error" class="field-error">{{ errors.name }}</p>
        </div>
        <p class="label card-note">No postal code needed · 3-D Secure may open your bank app</p>
    </div>
</template>

<style scoped>
    .card-fields {
        display: flex;
        flex-direction: column;
        gap: 24px;
        margin: -12px 0 12px;
        padding: 24px;
        border: 1px solid var(--ah-primary);
        border-top: 0;
        background: var(--ah-stage);
    }
    .card-field {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
    }
    .card-row {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
    }
    .card-note {
        margin: 0;
    }
</style>
