<script setup>
    // One ticket tier: a card with a summary, or the form inside the card when it is open.
    // The parent owns the tier. A Skybox tier ("enquire") has no price or quantity: buyers send an
    // enquiry instead, so the card says "On request" and counts bookings and enquiries.
    import { computed, useId } from "vue";
    import ChipListInput from "../../../components/ui/ChipListInput.vue";
    import DateTimeText from "../../../components/ui/DateTimeText.vue";
    import NumberText from "../../../components/ui/NumberText.vue";
    import ToggleRow from "../../../components/ui/ToggleRow.vue";
    import FormField from "../../../components/ui/FormField.vue";
    import { formatPrice } from "../../../lib/format.js";
    import { formatDateTimeText, isSoldOut, TIER_TYPES } from "../lib/adminEvents.js";

    const props = defineProps({
        modelValue: { type: Object, required: true },
        open: { type: Boolean, default: false },
        errors: { type: Object, default: () => ({}) },
    });
    const emit = defineEmits(["update:modelValue", "toggle", "remove"]);

    const uid = useId();
    const key = (field) => `tier-${props.modelValue.id}-${field}`;
    const title = computed(() => props.modelValue.name.trim() || "New tier");
    const enquire = computed(() => props.modelValue.type === "enquire");
    const soldOut = computed(() => isSoldOut(props.modelValue));
    const canRemove = computed(() => !(props.modelValue.sold > 0));
    const count = (value) => Number(value ?? 0).toLocaleString("en-US");

    // The grey tag next to the name: TICKET, or ENQUIRE for a Skybox.
    const tag = computed(() => (enquire.value ? "Enquire" : "Ticket"));

    // The facts on one line: "₱2,500", "20,000 tickets", "MAR 3 - APR 17", "3 perks".
    const facts = computed(() => {
        const tier = props.modelValue;
        const list = [];
        if (enquire.value) {
            list.push("On request");
            list.push(tier.boxes > 0 ? `${count(tier.boxes)} boxes` : "");
            list.push("—");
        } else {
            if (tier.price > 0) list.push(formatPrice(tier.price));
            if (tier.quantity > 0) list.push(`${count(tier.quantity)} tickets`);
            if (tier.salesStartAt && tier.salesEndAt) {
                const short = (iso) => formatDateTimeText(iso).split(" · ")[0];
                list.push(`${short(tier.salesStartAt)} - ${short(tier.salesEndAt)}`);
            }
        }
        const perks = tier.benefits.length;
        if (perks) list.push(`${perks} ${perks === 1 ? "perk" : "perks"}`);
        if (tier.waitlist && !enquire.value) list.push("Waitlist on");
        return list.filter(Boolean);
    });

    // Top right of the card: how many sold, or SOLD OUT, or the Skybox counts.
    const status = computed(() => {
        const tier = props.modelValue;
        if (enquire.value) {
            const booked = count(tier.booked);
            const enquiries = count(tier.enquiries);
            return `${booked} booked · ${enquiries} ${tier.enquiries === 1 ? "enquiry" : "enquiries"}`;
        }
        if (soldOut.value) return "Sold out";
        return tier.sold > 0 ? `${count(tier.sold)} sold` : "";
    });

    function update(field, value) {
        emit("update:modelValue", { ...props.modelValue, [field]: value });
    }
    // An empty number box is "no number yet", not 0.
    const toNumber = (raw) => (raw === "" ? null : Number(raw));
</script>

<template>
    <li class="tier" :class="{ 'is-open': open }" data-test="tier">
        <div class="tier-head">
            <!-- TODO(EBS-16): dragging to reorder tiers. The handle is only a picture for now. -->
            <span class="tier-grip" aria-hidden="true">⠿</span>
            <div class="tier-head-main">
                <div class="tier-title">
                    <template v-if="open">
                        <label class="visually-hidden" :for="key('name')">Tier name</label>
                        <input
                            :id="key('name')"
                            class="tier-name tier-name-input"
                            :class="{ 'is-invalid': errors.name }"
                            type="text"
                            maxlength="60"
                            placeholder="Tier name"
                            :value="modelValue.name"
                            :aria-invalid="errors.name ? 'true' : undefined"
                            :aria-describedby="errors.name ? `${uid}-name-error` : undefined"
                            @input="update('name', $event.target.value)"
                        />
                    </template>
                    <p v-else class="tier-name">{{ title }}</p>
                    <span class="label tier-type" data-test="tier-tag">{{ tag }}</span>
                </div>
                <p v-if="errors.name" :id="`${uid}-name-error`" class="field-error mono">
                    {{ errors.name }}
                </p>
                <p v-if="!open" class="mono tier-facts" data-test="tier-facts">
                    <span v-for="fact in facts" :key="fact">{{ fact }}</span>
                    <span v-if="!facts.length">Not filled in yet</span>
                </p>
            </div>
            <div class="tier-head-side">
                <p v-if="status" class="mono tier-sold" :class="{ 'is-out': soldOut }">
                    {{ status }}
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
        </div>

        <div v-if="open" class="tier-form">
            <div v-if="!enquire" class="tier-row tier-row--4">
                <FormField :id="key('price')" label="Price (all-in)" :error="errors.price ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <NumberText
                            :id="id"
                            prefix="₱"
                            inputmode="decimal"
                            :invalid="invalid"
                            :describedby="describedby"
                            :model-value="modelValue.price"
                            @update:model-value="update('price', $event)"
                        />
                    </template>
                </FormField>
                <FormField :id="key('quantity')" label="Quantity" :error="errors.quantity ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <NumberText
                            :id="id"
                            :invalid="invalid"
                            :describedby="describedby"
                            :model-value="modelValue.quantity"
                            @update:model-value="update('quantity', $event)"
                        />
                    </template>
                </FormField>
                <FormField
                    :id="key('start')"
                    label="Sales start"
                    :error="errors.salesStartAt ?? ''"
                >
                    <template #default="{ id, invalid, describedby }">
                        <DateTimeText
                            :id="id"
                            :invalid="invalid"
                            :describedby="describedby"
                            :model-value="modelValue.salesStartAt"
                            @update:model-value="update('salesStartAt', $event)"
                        />
                    </template>
                </FormField>
                <FormField :id="key('end')" label="Sales end" :error="errors.salesEndAt ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <DateTimeText
                            :id="id"
                            :invalid="invalid"
                            :describedby="describedby"
                            :model-value="modelValue.salesEndAt"
                            @update:model-value="update('salesEndAt', $event)"
                        />
                    </template>
                </FormField>
            </div>
            <div v-else class="tier-row">
                <FormField :id="key('boxes')" label="Boxes">
                    <template #default="{ id }">
                        <input
                            :id="id"
                            class="form-control"
                            type="number"
                            min="1"
                            step="1"
                            inputmode="numeric"
                            :value="modelValue.boxes ?? ''"
                            @input="update('boxes', toNumber($event.target.value))"
                        />
                    </template>
                </FormField>
            </div>

            <div class="tier-row">
                <FormField :id="key('age')" label="Age rule">
                    <template #default="{ id }">
                        <input
                            :id="id"
                            class="form-control"
                            type="text"
                            maxlength="80"
                            :value="modelValue.ageRule"
                            @input="update('ageRule', $event.target.value)"
                        />
                    </template>
                </FormField>
                <FormField :id="key('release')" label="Release label">
                    <template #default="{ id }">
                        <input
                            :id="id"
                            class="form-control"
                            type="text"
                            maxlength="40"
                            :value="modelValue.releaseLabel"
                            @input="update('releaseLabel', $event.target.value)"
                        />
                    </template>
                </FormField>
            </div>

            <div class="tier-perks">
                <p :id="`${uid}-perks`" class="label tier-perks-label">Perks (3-5) /</p>
                <ChipListInput
                    :id="key('benefits')"
                    label="Perks (3-5)"
                    add-text="+ Add perk"
                    :max="5"
                    :model-value="modelValue.benefits"
                    @update:model-value="update('benefits', $event)"
                />
            </div>

            <!-- TODO(EBS-21): buyers cannot join a waitlist yet; this saves the admin's choice. -->
            <ToggleRow
                v-if="!enquire"
                label="Open a waitlist when sold out"
                :model-value="modelValue.waitlist === true"
                data-test="waitlist-switch"
                @update:model-value="update('waitlist', $event)"
            />

            <div class="tier-actions">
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
        padding: 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
        list-style: none;
    }
    .tier.is-open {
        border-color: var(--ah-primary);
    }
    .tier-head {
        display: flex;
        align-items: flex-start;
        gap: 12px;
    }
    .tier-grip {
        flex: none;
        width: 12px;
        margin-top: 8px;
        color: var(--ah-ash);
        font-size: 0.75rem;
        line-height: 1;
    }
    .tier-head-main {
        flex: 1;
        min-width: 0;
    }
    .tier-title {
        display: flex;
        align-items: center;
        gap: 14px;
    }
    .tier-name {
        margin: 0;
        color: var(--ah-white);
        font: 400 1.5rem/1.3 var(--ah-font-sans);
    }
    .tier-name-input {
        flex: 0 1 auto;
        min-width: 8ch;
        max-width: 100%;
        /* Grows with the name, so the tag stays next to it. */
        field-sizing: content;
        padding: 0;
        border: 0;
        border-bottom: 1px solid transparent;
        background: transparent;
        outline: 0;
    }
    .tier-name-input:focus {
        border-bottom-color: var(--ah-signal);
    }
    .tier-name-input.is-invalid {
        border-bottom-color: var(--ah-signal);
    }
    .tier-name-input::placeholder {
        color: var(--ah-ash);
    }
    .tier-type {
        padding: 3px 8px;
        border: 1px solid var(--ah-ash);
        color: var(--ah-ash);
        font-size: 0.5625rem;
        letter-spacing: 0.24em;
    }
    .tier-facts {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 32px;
        margin: 16px 0 0;
        color: var(--ah-bone);
        font-size: 0.75rem;
        text-transform: uppercase;
    }
    .tier-head-side {
        flex: none;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 14px;
        margin-top: 4px;
    }
    .tier-sold,
    .tier-note {
        margin: 0;
        color: var(--ah-bone);
        font-size: 0.75rem;
        text-transform: uppercase;
    }
    .tier-sold.is-out {
        color: var(--ah-ash);
    }
    .tier-note {
        color: var(--ah-ash);
    }
    .tier-toggle {
        padding: 6px 0;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
    }
    .tier-toggle:hover {
        color: var(--ah-signal);
    }
    .tier-form {
        margin-top: 24px;
        padding-left: 24px;
    }
    .tier-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 16px;
    }
    .tier-row--4 {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .tier-perks {
        margin-bottom: 16px;
    }
    .tier-perks-label {
        margin: 0 0 12px;
    }
    .tier-actions {
        display: flex;
        align-items: flex-end;
        flex-wrap: wrap;
        gap: 16px;
        margin-top: 8px;
        padding-top: 16px;
        border-top: 1px solid var(--ah-rule);
    }
    .tier-actions .field {
        flex: 0 1 240px;
        margin-bottom: 0;
    }
    .tier-actions .btn {
        flex: none;
    }
    @media (max-width: 767.98px) {
        .tier {
            padding: 16px;
        }
        .tier-form {
            padding-left: 0;
        }
        .tier-row--4 {
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }
    }
    @media (max-width: 575.98px) {
        .tier-head {
            flex-wrap: wrap;
        }
        .tier-row,
        .tier-row--4 {
            grid-template-columns: minmax(0, 1fr);
            gap: 0;
        }
    }
</style>
