<script setup>
    // The cover photo on the Details step: the upload, the three looks the site makes from it, and
    // the photo credit. The parent owns the draft (v-model with photoId and photoCredit).
    import { computed, onBeforeUnmount, ref } from "vue";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";
    import { getPhoto, mockPhotos } from "../../../mocks/photos.js";
    import { COVER_LOOKS, EDITOR_COPY } from "../lib/adminEvents.js";

    const props = defineProps({
        modelValue: { type: Object, required: true },
    });
    const emit = defineEmits(["update:modelValue"]);

    const fileInput = ref(null);
    // A preview of the file just chosen. It exists only in this browser tab.
    const localSrc = ref("");

    const photo = computed(() =>
        props.modelValue.photoId ? getPhoto(props.modelValue.photoId) : null,
    );
    const src = computed(() => localSrc.value || photo.value?.src || "");
    const creditHint = computed(() => {
        const credit = photo.value?.credit;
        return credit?.author ? [credit.author, credit.license].filter(Boolean).join(" · ") : "";
    });

    function update(patch) {
        emit("update:modelValue", { ...props.modelValue, ...patch });
    }

    // TODO(EBS-45): a real upload waits for the backend. For now the file is only previewed here,
    // and an event without a cover takes the first mock photo so the draft can be published.
    function onFile(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        if (localSrc.value) URL.revokeObjectURL(localSrc.value);
        localSrc.value = typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "";
        if (!props.modelValue.photoId) update({ photoId: mockPhotos[0].id });
    }

    onBeforeUnmount(() => {
        if (localSrc.value) URL.revokeObjectURL(localSrc.value);
    });
</script>

<template>
    <div class="cover">
        <div class="cover-upload">
            <div class="cover-preview" data-test="cover-preview">
                <img v-if="src" class="cover-img" :src="src" alt="" />
            </div>
            <button
                type="button"
                class="label cover-replace"
                data-test="cover-replace"
                @click="fileInput.click()"
            >
                {{ src ? EDITOR_COPY.uploadReplace : EDITOR_COPY.uploadEmpty }}
            </button>
            <input
                ref="fileInput"
                class="visually-hidden"
                type="file"
                accept="image/*"
                tabindex="-1"
                aria-label="Cover photo file"
                data-test="cover-file"
                @change="onFile"
            />
        </div>
        <div class="cover-side">
            <p class="cover-intro">{{ EDITOR_COPY.looksIntro }}</p>
            <ul v-if="src" class="cover-looks">
                <li v-for="look in COVER_LOOKS" :key="look.place" class="cover-look">
                    <EventPhoto :src="src" alt="" :place="look.place" ratio="3 / 2" />
                    <span class="mono cover-caption">{{ look.caption }}</span>
                </li>
            </ul>
            <div class="cover-credit">
                <label class="mono cover-credit-label" for="event-photo-credit"
                    >{{ EDITOR_COPY.creditLabel }}:</label
                >
                <input
                    id="event-photo-credit"
                    class="mono cover-credit-input"
                    type="text"
                    maxlength="120"
                    :placeholder="creditHint"
                    :value="modelValue.photoCredit"
                    @input="update({ photoCredit: $event.target.value })"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
    .cover {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
    }
    .cover-upload {
        flex: none;
        width: 300px;
        max-width: 100%;
    }
    .cover-preview {
        width: 100%;
        height: 200px;
        background: var(--ah-stage);
    }
    .cover-img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
    .cover-replace {
        margin-top: 12px;
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--ah-ash);
    }
    .cover-replace:hover {
        color: var(--ah-signal);
    }
    .cover-side {
        flex: 1 1 320px;
        min-width: 0;
    }
    .cover-intro {
        margin: 0 0 12px;
        color: var(--ah-bone);
        font-size: 0.875rem;
    }
    .cover-looks {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .cover-look {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }
    .cover-caption {
        color: var(--ah-ash);
        font-size: 0.625rem;
        text-transform: uppercase;
    }
    .cover-credit {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0 8px;
        margin-top: 12px;
    }
    .cover-credit-label {
        color: var(--ah-ash);
        font-size: 0.6875rem;
    }
    .cover-credit-input {
        flex: 1 1 160px;
        min-width: 0;
        padding: 4px 0;
        border: 0;
        border-bottom: 1px solid transparent;
        background: transparent;
        color: var(--ah-ash);
        font-size: 0.6875rem;
        text-transform: uppercase;
    }
    .cover-credit-input:focus {
        border-bottom-color: var(--ah-signal);
        color: var(--ah-bone);
        outline: 0;
    }
    .cover-credit-input::placeholder {
        color: var(--ah-ash);
        opacity: 0.6;
    }

    @media (max-width: 767.98px) {
        .cover-upload {
            width: 100%;
        }
    }
</style>
