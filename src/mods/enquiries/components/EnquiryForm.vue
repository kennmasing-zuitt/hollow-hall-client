<script setup>
    import { computed, reactive, ref, watch } from "vue";
    import { COMPANY_MAX, NOTES_MAX, OCCASION_OPTIONS, validateEnquiry } from "../lib/enquiry.js";
    import QtyStepper from "../../events/components/QtyStepper.vue";
    import CheckField from "../../../components/ui/CheckField.vue";
    import FormField from "../../../components/ui/FormField.vue";

    // The enquiry fields. The page owns the send; this form checks the fields and emits
    // submit(payload). `errors` holds the server's messages per field.
    const props = defineProps({
        user: { type: Object, default: null },
        maxParty: { type: Number, default: 8 },
        // The mobile number saved in the profile, if any. It only fills an empty field.
        initialMobile: { type: String, default: "" },
        errors: { type: Object, default: () => ({}) },
        busy: { type: Boolean, default: false },
        // A message about the whole send (rate limit, network), shown under the button.
        formError: { type: String, default: "" },
    });
    const emit = defineEmits(["submit", "not-you"]);

    // The party starts at 6 (or a full box if the box is smaller). The news checkbox starts
    // unticked.
    const form = reactive({
        mobile: props.initialMobile,
        partySize: Math.min(6, props.maxParty),
        occasion: "company",
        company: "",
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
            occasion: form.occasion,
            company: form.company.trim(),
            mobile: form.mobile.trim(),
            notes: form.notes.trim(),
            newsOptIn: form.newsOptIn,
        });
    }
</script>

<template>
    <form class="enquiry-form" novalidate @submit.prevent="submit">
        <div v-if="user" class="enquiry-user" data-test="enquiry-user">
            <div class="enquiry-user-who">
                <p class="enquiry-user-name">{{ user.name }}</p>
                <p class="mono enquiry-user-email">{{ user.email }}</p>
            </div>
            <button type="button" class="label enquiry-user-action" @click="emit('not-you')">
                Not you?
            </button>
        </div>

        <!-- TODO(EBS-43): required now; Figma shows no "(optional)". -->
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
                    aria-required="true"
                    :readonly="busy"
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                />
            </template>
        </FormField>

        <div class="enquiry-party">
            <div>
                <span id="enquiry-party-label" class="label">Group size</span>
                <p class="enquiry-party-hint">Up to {{ maxParty }} per box</p>
                <p v-if="shown.partySize" class="field-error mono">{{ shown.partySize }}</p>
            </div>
            <QtyStepper
                v-model="form.partySize"
                :max="maxParty"
                :ceiling="maxParty"
                size="vip"
                label="Group size"
                noun="guests"
                :disabled="busy"
            />
        </div>

        <fieldset class="enquiry-occasion" :disabled="busy">
            <legend class="label">Is it for? /</legend>
            <label
                v-for="option in OCCASION_OPTIONS"
                :key="option.value"
                class="enquiry-card"
                :class="{ 'is-selected': form.occasion === option.value }"
            >
                <input
                    v-model="form.occasion"
                    class="enquiry-card-input"
                    type="radio"
                    name="occasion"
                    :value="option.value"
                />
                <span class="enquiry-card-dot" aria-hidden="true"></span>
                <span>{{ option.label }}</span>
            </label>
            <p v-if="shown.occasion" class="field-error mono">{{ shown.occasion }}</p>
        </fieldset>

        <FormField id="enquiry-company" label="Company (optional)" :error="shown.company ?? ''">
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    v-model="form.company"
                    class="form-control enquiry-input"
                    :class="{ 'is-invalid': invalid }"
                    type="text"
                    name="company"
                    autocomplete="organization"
                    :maxlength="COMPANY_MAX"
                    :readonly="busy"
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                />
            </template>
        </FormField>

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

        <CheckField
            v-model="form.newsOptIn"
            class="enquiry-news"
            name="newsOptIn"
            label="Send me news from Live Nation PH (optional)"
        />

        <button type="submit" class="btn btn-primary enquiry-send" :disabled="busy">
            {{ busy ? "Sending" : "Send enquiry" }}
        </button>
        <p v-if="formError" class="field-error mono enquiry-error" role="alert">
            {{ formError }}
        </p>
        <p class="enquiry-foot">
            Sending this does not reserve a box or take payment. The organiser replies to you by
            email.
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
        margin-bottom: 24px;
        padding: 20px 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .enquiry-user-who {
        min-width: 0;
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
        white-space: nowrap;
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
        color: var(--ah-ash);
    }
    .enquiry-notes {
        height: auto;
        min-height: 120px;
        resize: none;
        font-family: var(--ah-font-sans);
        letter-spacing: normal;
        font-size: 1rem;
    }
    .enquiry-party {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 24px;
        padding-bottom: 15px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .enquiry-party > div > .label {
        display: block;
    }
    .enquiry-party-hint {
        margin: 4px 0 0;
        color: var(--ah-ash);
        font-size: 0.875rem;
    }
    .enquiry-occasion {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: 0;
        margin: 0 0 24px;
        padding: 0;
        border: 0;
    }
    .enquiry-occasion legend {
        float: none;
        width: auto;
        margin-bottom: 32px;
        padding: 0;
    }
    .enquiry-card {
        position: relative;
        display: flex;
        align-items: center;
        gap: 16px;
        min-height: 68px;
        padding: 0 20px;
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
        margin: 0 0 24px;
    }
    .enquiry-send {
        width: 100%;
        justify-content: center;
    }
    .enquiry-error {
        margin: 16px 0 0;
    }
    .enquiry-foot {
        margin: 24px 0 0;
        color: var(--ah-ash);
        font-size: 0.875rem;
        line-height: 1.5;
    }

    /* Figma 97-4347: on a phone the account card stacks, with NOT YOU? under the email. */
    @media (max-width: 767.98px) {
        .enquiry-user {
            flex-direction: column;
            align-items: flex-start;
            gap: 0;
        }
        .enquiry-user-action {
            padding: 12px 0 0;
        }
    }
</style>
