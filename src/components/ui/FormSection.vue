<script setup>
    // One group of the editor form: a mono slash label ("COVER PHOTO /") over the content, with a
    // hairline under the group. Used on Details, Tickets and Publish.
    import { useId } from "vue";

    defineProps({
        label: { type: String, required: true },
    });

    const id = useId();
</script>

<template>
    <section class="form-section" :aria-labelledby="`${id}-label`">
        <h2 :id="`${id}-label`" class="label form-section-label">{{ label }} /</h2>
        <slot />
    </section>
</template>

<style scoped>
    .form-section {
        margin-bottom: 40px;
        padding-bottom: 32px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .form-section-label {
        margin: 0 0 16px;
    }
</style>
