<script setup>
    // One ticket tier: a summary line, or the form when it is open. The parent owns the tier.
    import { computed } from "vue";
    import ChipListInput from "./ChipListInput.vue";
    import FormField from "../form/FormField.vue";
    import { formatDate, formatPrice } from "../../utils/format.js";
    import { fromDateTimeInput, TIER_TYPES, toDateTimeInput } from "../../utils/adminEvents.js";

    const props = defineProps({
        modelValue: { type: Object, required: true },
        open: { type: Boolean, default: false },
        errors: { type: Object, default: () => ({}) },
    });
    const emit = defineEmits(["update:modelValue", "toggle", "remove"]);

    const key = (field) => `tier-${props.modelValue.id}-${field}`;
    const title = computed(() => props.modelValue.name.trim() || "New tier");
    const isVip = computed(() => props.modelValue.type === "vip");
    const canRemove = computed(() => !(props.modelValue.sold > 0));

    // "₱2,500 · 20,000 tickets · APR 1 - APR 17 · 2 perks"
    const summary = computed(() => {
        const tier = props.modelValue;
        const parts = [];
        if (tier.price > 0) parts.push(formatPrice(tier.price));
        if (tier.quantity > 0) parts.push(`${tier.quantity.toLocaleString("en-US")} tickets`);
        if (tier.salesStartAt && tier.salesEndAt) {
            parts.push(`${formatDate(tier.salesStartAt)} - ${formatDate(tier.salesEndAt)}`);
        }
        if (tier.benefits.length) {
            parts.push(`${tier.benefits.length} ${tier.benefits.length === 1 ? "perk" : "perks"}`);
        }
        if (tier.waitlist) parts.push("Waitlist on");
        return parts.join(" · ") || "Not filled in yet";
    });

    function update(field, value) {
        emit("update:modelValue", { ...props.modelValue, [field]: value });
    }
    // An empty number box is "no number yet", not 0.
    const toNumber = (raw) => (raw === "" ? null : Number(raw));
</script>

<template>
    <li class="tier" :class="{ 'is-open': open, 'vip-line': isVip }" data-test="tier">
        <div class="tier-head">
            <div class="tier-head-text">
                <p class="tier-name">
                    {{ title }}
                    <span class="label tier-type" :class="{ 'vip-label': isVip }">{{
                        isVip ? "VIP" : "Ticket"
                    }}</span>
                </p>
                <p class="mono tier-summary">{{ summary }}</p>
            </div>
            <p v-if="modelValue.sold > 0" class="mono tier-sold">
                {{ modelValue.sold.toLocaleString("en-US") }} sold
            </p>
            <button
                type="button"
                class="label tier-toggle"
                :aria-expanded="open"
                @click="emit('toggle')"
            >
                {{ open ? "Close" : "Edit" }}<span class="visually-hidden"> {{ title }}</span>
            </button>
        </div>

        <div v-if="open" class="tier-form">
            <div class="tier-row">
                <FormField :id="key('name')" label="Tier name" :error="errors.name ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="text"
                            maxlength="60"
                            :value="modelValue.name"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('name', $event.target.value)"
                        />
                    </template>
                </FormField>
                <FormField :id="key('type')" label="Type" :error="errors.type ?? ''">
                    <template #default="{ id, describedby }">
                        <select
                            :id="id"
                            class="form-control form-select"
                            :value="modelValue.type"
                            :aria-describedby="describedby"
                            @change="update('type', $event.target.value)"
                        >
                            <option
                                v-for="type in TIER_TYPES"
                                :key="type.value"
                                :value="type.value"
                            >
                                {{ type.label }}
                            </option>
                        </select>
                    </template>
                </FormField>
            </div>

            <div class="tier-row">
                <FormField
                    :id="key('price')"
                    label="Price, all-in (₱)"
                    hint="Fees included. This is what the buyer pays."
                    :error="errors.price ?? ''"
                >
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="number"
                            min="0"
                            step="any"
                            inputmode="decimal"
                            :value="modelValue.price ?? ''"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('price', toNumber($event.target.value))"
                        />
                    </template>
                </FormField>
                <FormField :id="key('quantity')" label="Quantity" :error="errors.quantity ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="number"
                            min="1"
                            step="1"
                            inputmode="numeric"
                            :value="modelValue.quantity ?? ''"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('quantity', toNumber($event.target.value))"
                        />
                    </template>
                </FormField>
            </div>

            <div class="tier-row">
                <FormField
                    :id="key('start')"
                    label="Sales start (PHT)"
                    :error="errors.salesStartAt ?? ''"
                >
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="datetime-local"
                            :value="toDateTimeInput(modelValue.salesStartAt)"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('salesStartAt', fromDateTimeInput($event.target.value))"
                        />
                    </template>
                </FormField>
                <FormField
                    :id="key('end')"
                    label="Sales end (PHT)"
                    :error="errors.salesEndAt ?? ''"
                >
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="datetime-local"
                            :value="toDateTimeInput(modelValue.salesEndAt)"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('salesEndAt', fromDateTimeInput($event.target.value))"
                        />
                    </template>
                </FormField>
            </div>

            <ChipListInput
                :id="key('benefits')"
                label="Benefits"
                placeholder="Add a benefit and press Enter"
                add-label="Add benefit"
                :model-value="modelValue.benefits"
                @update:model-value="update('benefits', $event)"
            />

            <!-- TODO(EBS-21): buyers cannot join a waitlist yet; this saves the admin's choice. -->
            <div class="tier-waitlist">
                <label class="tier-waitlist-name" :for="key('waitlist')">
                    Open a waitlist when sold out
                </label>
                <div class="form-check form-switch tier-waitlist-switch">
                    <input
                        :id="key('waitlist')"
                        class="form-check-input"
                        type="checkbox"
                        role="switch"
                        :checked="modelValue.waitlist === true"
                        :aria-describedby="`${key('waitlist')}-hint`"
                        data-test="waitlist-switch"
                        @change="update('waitlist', $event.target.checked)"
                    />
                </div>
                <p :id="`${key('waitlist')}-hint`" class="tier-waitlist-hint">
                    Buyers can join a list when this tier sells out.
                </p>
            </div>

            <div class="tier-actions">
                <button
                    type="button"
                    class="btn btn-outline"
                    :disabled="!canRemove"
                    @click="emit('remove')"
                >
                    Remove tier
                </button>
                <p v-if="!canRemove" class="mono tier-note">
                    Tickets are already sold, so this tier cannot be removed.
                </p>
            </div>
        </div>
    </li>
</template>

<style scoped>
    .tier {
        padding: 20px 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
        list-style: none;
    }
    .tier.is-open {
        border-color: var(--ah-bone);
    }
    .tier-head {
        display: flex;
        align-items: center;
        gap: 24px;
    }
    .tier-head-text {
        flex: 1;
        min-width: 0;
    }
    .tier-name {
        display: flex;
        align-items: center;
        gap: 12px;
        margin: 0 0 4px;
        font: 600 1.125rem/1.3 var(--ah-font-sans);
    }
    .tier-type {
        padding: 3px 6px;
        border: 1px solid var(--ah-rule);
        font-size: 0.625rem;
    }
    .tier-summary,
    .tier-sold,
    .tier-note {
        margin: 0;
        color: var(--ah-ash);
    }
    .tier-toggle {
        padding: 12px 0;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
    }
    .tier-toggle:hover {
        color: var(--ah-signal);
    }
    .tier-form {
        margin-top: 24px;
        padding-top: 24px;
        border-top: 1px solid var(--ah-rule);
    }
    .tier-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 16px;
    }
    .tier-waitlist {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 4px 24px;
        margin-bottom: 24px;
    }
    .tier-waitlist-name {
        color: var(--ah-bone);
        font: 500 1rem/1.3 var(--ah-font-sans);
    }
    .tier-waitlist-hint {
        grid-column: 1;
        margin: 0;
        color: var(--ah-ash);
        font-size: 0.875rem;
    }
    .tier-waitlist-switch {
        grid-row: 1 / span 2;
        grid-column: 2;
        margin: 0;
        min-height: 0;
    }
    .tier-waitlist-switch .form-check-input {
        width: 3rem;
        height: 1.5rem;
        margin: 0;
        border-color: var(--ah-rule);
        background-color: var(--ah-stage);
        cursor: pointer;
    }
    .tier-waitlist-switch .form-check-input:checked {
        border-color: var(--ah-signal);
        background-color: var(--ah-signal);
    }
    .tier-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 16px;
    }
    @media (max-width: 575.98px) {
        .tier {
            padding: 16px;
        }
        .tier-head {
            flex-wrap: wrap;
            gap: 8px;
        }
        .tier-row {
            grid-template-columns: minmax(0, 1fr);
            gap: 0;
        }
    }
</style>
