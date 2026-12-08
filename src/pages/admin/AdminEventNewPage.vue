<script setup>
    // /admin/events/new: makes an empty draft, then opens step 1 of its editor.
    import { onMounted, ref } from "vue";
    import { RouterLink, useRouter } from "vue-router";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { createEvent } from "../../mods/admin-events/admin-events.api.js";

    const router = useRouter();
    const failed = ref(false);

    async function start() {
        failed.value = false;
        try {
            const event = await createEvent();
            await router.replace({
                name: "AdminEventEdit",
                params: { id: event.id, step: "details" },
            });
        } catch {
            failed.value = true;
        }
    }

    onMounted(start);
</script>

<template>
    <ErrorState
        v-if="failed"
        title="We could not start a new event"
        message="Check your connection and try again."
        retryable
        @retry="start"
    />
    <LoadingState v-else label="Starting a new event" />
    <RouterLink v-if="failed" class="label" :to="{ name: 'AdminEvents' }">← All events</RouterLink>
</template>
