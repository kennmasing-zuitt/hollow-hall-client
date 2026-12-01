<script setup>
    import { computed } from "vue";
    import { initialsOf } from "../../utils/profile.js";

    // TODO(EBS-9): photo upload needs file storage; for now the avatar shows initials only.
    const props = defineProps({
        profile: { type: Object, required: true },
    });

    const initials = computed(() => initialsOf(props.profile));
</script>

<template>
    <div class="account-avatar" aria-hidden="true">{{ initials }}</div>
</template>
