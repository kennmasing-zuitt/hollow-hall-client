<script setup>
    import { computed } from "vue";
    import { initialsOf } from "../../utils/profile.js";

    // Round avatar: the photo preview when there is one, otherwise initials.
    // TODO(EBS-38): a saved photo needs file storage; the preview lasts for the session only.
    const props = defineProps({
        profile: { type: Object, required: true },
        size: { type: Number, default: 88 },
        photoUrl: { type: String, default: "" },
    });

    const initials = computed(() => initialsOf(props.profile));
    const style = computed(() => ({
        width: `${props.size}px`,
        height: `${props.size}px`,
        fontSize: props.size < 88 ? "1.125rem" : undefined,
    }));
</script>

<template>
    <div class="account-avatar" :style="style" aria-hidden="true">
        <img v-if="photoUrl" class="account-avatar-photo" :src="photoUrl" alt="" />
        <template v-else>{{ initials }}</template>
    </div>
</template>
