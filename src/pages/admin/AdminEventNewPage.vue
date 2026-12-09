<script setup>
    // /admin/events/new: makes an empty draft, then opens step 1 of its editor.
    import { onMounted, ref } from "vue";
    import { RouterLink, useRouter } from "vue-router";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { createEvent } from "../../mods/admin-events/admin-events.api.js";
    import { errorKind, serverMessage } from "../../mods/admin-events/lib/serverErrors.js";

    const router = useRouter();
    const failed = ref(false);
    const refusal = ref(""); // the server's sentence for a 403

    async function start() {
        failed.value = false;
        try {
            const event = await createEvent();
            await router.replace({
                name: "AdminEventEdit",
                params: { id: event.id, step: "details" },
            });
        } catch (error) {
            refusal.value = errorKind(error) === "forbidden" ? serverMessage(error) : "";
            failed.value = true;
        }
    }

    onMounted(start);
</script>

<template>
    <ErrorState
        v-if="failed"
        title="We could not start a new event"
        :message="refusal || 'Check your connection and try again.'"
        :retryable="!refusal"
        @retry="start"
    />
    <LoadingState v-else label="Starting a new event" />
    <RouterLink v-if="failed" class="label" :to="{ name: 'AdminEvents' }">← All events</RouterLink>
</template>
