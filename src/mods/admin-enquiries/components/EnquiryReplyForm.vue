<script setup>
    // The reply box in the enquiry details. It checks the text, asks the page to send it and
    // shows the error under the box. The text stays when sending fails. The Send button is
    // the only red button in view.
    import { computed, ref } from "vue";
    import { REPLY_MAX, validateReply } from "../lib/adminEnquiries.js";
    import FormField from "../../../components/ui/FormField.vue";

    const props = defineProps({
        // The server's message for the box (for example, a 422 or a failed send).
        error: { type: String, default: "" },
        busy: { type: Boolean, default: false },
    });
    // submit(message, done): the page calls done(true) only when the reply is saved and the
    // server says what became of it; any other outcome leaves the text in the box.
    const emit = defineEmits(["submit"]);

    const message = ref("");
    const localError = ref("");
    const shown = computed(() => localError.value || props.error);

    function submit() {
        if (props.busy) return;
        localError.value = validateReply(message.value);
        if (localError.value) return;
        emit("submit", message.value.trim(), (sent) => {
            if (sent) message.value = "";
        });
    }
</script>

<template>
    <form class="reply-form" novalidate data-test="reply-form" @submit.prevent="submit">
        <FormField id="enquiry-reply" label="Reply /" :error="shown">
            <template #default="{ id, invalid, describedby }">
                <textarea
                    :id="id"
                    v-model="message"
                    class="form-control reply-input"
                    :class="{ 'is-invalid': invalid }"
                    name="reply"
                    rows="6"
                    :readonly="busy"
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @input="localError = ''"
                ></textarea>
            </template>
        </FormField>
        <p class="mono reply-count" data-test="reply-count">
            {{ message.length }} / {{ REPLY_MAX }}
        </p>
        <button type="submit" class="btn btn-primary reply-send" :disabled="busy">
            {{ busy ? "Sending" : "Send reply" }}
        </button>
    </form>
</template>

<style scoped>
    .reply-form {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }
    .reply-input {
        width: 100%;
        max-width: none;
        height: auto;
        min-height: 140px;
        margin: 0;
        resize: vertical;
        font-family: var(--ah-font-mono);
        font-size: 0.8125rem;
    }
    .reply-count {
        margin: 0 0 8px;
        color: var(--ah-ash);
        text-align: right;
    }
    .reply-send {
        align-self: flex-start;
    }
</style>
