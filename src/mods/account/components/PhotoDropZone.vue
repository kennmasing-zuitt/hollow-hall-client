<script setup>
    import { ref } from "vue";

    // Profile photo drop zone: drag a file in or use BROWSE. It checks type and size, then
    // emits `select(file)`. The parent uploads it.
    const emit = defineEmits(["select"]);

    const MAX_BYTES = 5 * 1024 * 1024;
    const TYPES = ["image/jpeg", "image/png"];

    const input = ref(null);
    const error = ref("");
    const over = ref(false);

    function take(file) {
        if (!file) return;
        if (!TYPES.includes(file.type)) {
            error.value = "Use a JPG or PNG photo.";
        } else if (file.size > MAX_BYTES) {
            error.value = "That photo is over 5 MB.";
        } else {
            error.value = "";
            emit("select", file);
        }
    }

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
            <button type="button" class="photo-drop-browse" @click="input.click()">BROWSE</button>
        </p>
        <p class="photo-drop-note mono">JPG OR PNG · UP TO 5 MB · OPTIONAL</p>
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
