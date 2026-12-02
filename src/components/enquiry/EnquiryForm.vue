<script setup>
    import { computed, reactive, ref, watch } from "vue";
    import { CONTACT_OPTIONS, NOTES_MAX, validateEnquiry } from "../../utils/enquiry.js";
    import QtyStepper from "../event/QtyStepper.vue";
    import FormField from "../form/FormField.vue";

    // The enquiry fields. The page owns the send; this form checks the fields and emits
    // submit(payload). `errors` holds the server's messages per field.
    const props = defineProps({
        user: { type: Object, default: null },
        maxParty: { type: Number, default: 8 },
        // The mobile number saved in the profile, if any. It only fills an empty field.
        initialMobile: { type: String, default: "" },
        errors: { type: Object, default: () => ({}) },
        busy: { type: Boolean, default: false },
    });
    const emit = defineEmits(["submit", "not-you"]);

    // The party starts at a full box. The news checkbox starts unticked.
    const form = reactive({
        mobile: props.initialMobile,
        partySize: props.maxParty,
        contact: "email",
        notes: "",
        newsOptIn: false,
    });
    const localErrors = ref({});
    const shown = computed(() => ({ ...props.errors, ...localErrors.value }));

    watch(
        () => props.initialMobile,
        (mobile) => {
            if (!form.mobile) form.mobile = mobile;
        },
    );

    function submit() {
        if (props.busy) return;
        localErrors.value = validateEnquiry(form, { maxParty: props.maxParty });
        if (Object.keys(localErrors.value).length) return;
        emit("submit", {
            partySize: form.partySize,
            contact: form.contact,
            mobile: form.mobile.trim(),
            notes: form.notes.trim(),
            newsOptIn: form.newsOptIn,
        });
    }
</script>

<template>
    <form class="enquiry-form" novalidate @submit.prevent="submit">
        <div v-if="user" class="enquiry-user" data-test="enquiry-user">
            <div>
                <p class="enquiry-user-name">{{ user.name }}</p>
                <p class="mono enquiry-user-email">{{ user.email }}</p>
            </div>
            <button type="button" class="label enquiry-user-action" @click="emit('not-you')">
                Not you?
            </button>
        </div>

        <FormField id="enquiry-mobile" label="Mobile number" :error="shown.mobile ?? ''">
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    v-model="form.mobile"
                    class="form-control enquiry-input"
                    :class="{ 'is-invalid': invalid }"
                    type="tel"
                    name="mobile"
                    autocomplete="tel"
                    placeholder="+63 917 555 0142"
                    :readonly="busy"
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                />
            </template>
        </FormField>

        <div class="enquiry-party">
            <div>
                <span id="enquiry-party-label" class="label">Party size</span>
                <p class="enquiry-party-hint">Up to {{ maxParty }} per box</p>
                <p v-if="shown.partySize" class="field-error mono">{{ shown.partySize }}</p>
            </div>
            <QtyStepper
                v-model="form.partySize"
                :max="maxParty"
                :ceiling="maxParty"
                label="Party size"
                noun="guests"
                :disabled="busy"
            />
        </div>

        <fieldset class="enquiry-contact" :disabled="busy">
            <legend class="label">Preferred contact /</legend>
            <label
                v-for="option in CONTACT_OPTIONS"
                :key="option.value"
                class="enquiry-card"
                :class="{ 'is-selected': form.contact === option.value }"
            >
                <input
                    v-model="form.contact"
                    class="enquiry-card-input"
                    type="radio"
                    name="contact"
                    :value="option.value"
                />
                <span class="enquiry-card-dot" aria-hidden="true"></span>
                <span>{{ option.label }}</span>
            </label>
            <p v-if="shown.contact" class="field-error mono">{{ shown.contact }}</p>
        </fieldset>

        <FormField id="enquiry-notes" label="Anything else? (optional)" :error="shown.notes ?? ''">
            <template #default="{ id, invalid, describedby }">
                <textarea
                    :id="id"
                    v-model="form.notes"
                    class="form-control enquiry-input enquiry-notes"
                    :class="{ 'is-invalid': invalid }"
                    name="notes"
                    rows="4"
                    :maxlength="NOTES_MAX"
                    :readonly="busy"
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                ></textarea>
            </template>
        </FormField>

        <label class="enquiry-news">
            <input v-model="form.newsOptIn" type="checkbox" name="newsOptIn" />
            <span>Send me news from Live Nation PH (optional)</span>
        </label>

        <button type="submit" class="btn btn-primary enquiry-send" :disabled="busy">
            {{ busy ? "Sending" : "Send enquiry" }}
        </button>
        <p class="enquiry-foot">
            Sending this does not reserve a box. The organiser holds one for 48 hours once they
            reply.
        </p>
    </form>
</template>

<style scoped>
    .enquiry-form {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }
    .enquiry-user {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 16px;
        padding: 20px 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .enquiry-user-name,
    .enquiry-user-email {
        margin: 0;
    }
    .enquiry-user-name {
        color: var(--ah-white);
    }
    .enquiry-user-email {
        margin-top: 4px;
        color: var(--ah-ash);
        overflow-wrap: anywhere;
    }
    .enquiry-user-action {
        flex: none;
        padding: 8px 0;
        border: 0;
        background: transparent;
        color: var(--ah-signal);
    }
    .enquiry-user-action:hover {
        color: var(--ah-bone);
    }
    .enquiry-input {
        max-width: none;
        margin: 0;
        width: 100%;
    }
    .enquiry-notes {
        height: auto;
        min-height: 120px;
        resize: vertical;
        font-family: inherit;
        letter-spacing: normal;
        font-size: 1rem;
    }
    .enquiry-party {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 24px;
        padding-bottom: 24px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .enquiry-party-hint {
        margin: 8px 0 0;
        color: var(--ah-bone);
    }
    .enquiry-contact {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: 0;
        margin: 0 0 24px;
        padding: 0;
        border: 0;
    }
    .enquiry-contact legend {
        float: none;
        width: auto;
        margin-bottom: 4px;
        padding: 0;
    }
    .enquiry-card {
        position: relative;
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 22px 20px;
        border: 1px solid var(--ah-rule);
        color: var(--ah-bone);
        cursor: pointer;
    }
    .enquiry-card.is-selected {
        border-color: var(--ah-primary);
        background: var(--ah-stage);
    }
    .enquiry-card-input {
        position: absolute;
        opacity: 0;
        pointer-events: none;
    }
    .enquiry-card-dot {
        flex: none;
        width: 16px;
        height: 16px;
        border: 1px solid var(--ah-ash);
        border-radius: 50%;
    }
    .is-selected .enquiry-card-dot {
        border-color: var(--ah-primary);
        background: var(--ah-primary);
    }
    .enquiry-card:has(.enquiry-card-input:focus-visible) {
        outline: 2px solid var(--ah-signal);
        outline-offset: 3px;
    }
    .enquiry-news {
        display: flex;
        align-items: center;
        gap: 12px;
        margin: 8px 0 16px;
        color: var(--ah-bone);
    }
    .enquiry-send {
        width: 100%;
        justify-content: center;
    }
    .enquiry-foot {
        margin: 16px 0 0;
        color: var(--ah-ash);
    }
</style>
