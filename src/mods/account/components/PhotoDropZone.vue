<script setup>
    import { computed, ref } from "vue";
    import { PHOTO_LIMITS } from "../lib/profile.js";

    // Profile photo drop zone: drag a file in or use BROWSE. It checks type and size, then
    // emits `select(file)`. The parent uploads it and passes `uploading` and `progress` (0..1).
    const props = defineProps({
        uploading: { type: Boolean, default: false },
        progress: { type: Number, default: 0 },
    });
    const emit = defineEmits(["select"]);

    const input = ref(null);
    const error = ref("");
    const over = ref(false);

    function take(file) {
        if (!file || props.uploading) return;
        if (!PHOTO_LIMITS.types.includes(file.type)) {
            error.value = PHOTO_LIMITS.wrongType;
        } else if (file.size > PHOTO_LIMITS.maxBytes) {
            error.value = PHOTO_LIMITS.tooBig;
        } else {
            error.value = "";
            emit("select", file);
        }
    }

    const percent = computed(() => Math.round(Math.min(1, Math.max(0, props.progress)) * 100));

    function onChange(event) {
        take(event.target.files?.[0]);
        // Allow choosing the same file again.
        event.target.value = "";
    }

    function onDrop(event) {
        over.value = false;
        take(event.dataTransfer?.files?.[0]);
    }
</script>

<template>
    <div
        class="photo-drop"
        :class="{ 'photo-drop-over': over }"
        @dragenter.prevent="over = true"
        @dragover.prevent="over = true"
        @dragleave="over = false"
        @drop.prevent="onDrop"
    >
        <p class="photo-drop-title">
            Drop a photo here or
            <button
                type="button"
                class="photo-drop-browse"
                :disabled="uploading"
                @click="input.click()"
            >
                BROWSE
            </button>
        </p>
        <p class="photo-drop-note mono">JPG OR PNG · UP TO 5 MB · OPTIONAL</p>
        <p v-if="uploading" class="mono account-status" role="status">
            Uploading photo {{ percent }}%
        </p>
        <p v-if="error" class="photo-drop-error mono" role="alert">{{ error }}</p>
        <input
            ref="input"
            class="visually-hidden"
            type="file"
            accept="image/jpeg,image/png"
            tabindex="-1"
            aria-label="Profile photo"
            @change="onChange"
        />
    </div>
</template>
