<script setup>
    // Step 1: the event details. The parent owns the draft (v-model) and the errors.
    import ChipListInput from "./ChipListInput.vue";
    import FormField from "../form/FormField.vue";
    import EventPhoto from "../media/EventPhoto.vue";
    // TODO(EBS-14): the photo list is mock data. A real upload (and the photo credit) waits for
    // the backend; for now the cover is picked from the mock photos.
    import { mockPhotos } from "../../mocks/photos.js";
    import { AGE_LIMITS } from "../../utils/adminEvents.js";

    const props = defineProps({
        modelValue: { type: Object, required: true },
        errors: { type: Object, default: () => ({}) },
    });
    const emit = defineEmits(["update:modelValue"]);

    const photos = mockPhotos.filter((photo) => photo.credit);

    function update(key, value) {
        emit("update:modelValue", { ...props.modelValue, [key]: value });
    }
</script>

<template>
    <div class="details-form">
        <FormField id="event-title" label="Event title" :error="errors.title ?? ''">
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    class="form-control"
                    :class="{ 'is-invalid': invalid }"
                    type="text"
                    maxlength="120"
                    :value="modelValue.title"
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @input="update('title', $event.target.value)"
                />
            </template>
        </FormField>

        <ChipListInput
            id="event-acts"
            label="Acts"
            placeholder="Add an act and press Enter"
            add-label="Add act"
            :model-value="modelValue.acts"
            @update:model-value="update('acts', $event)"
        />

        <div class="details-row">
            <FormField id="event-date" label="Date" :error="errors.date ?? ''">
                <template #default="{ id, invalid, describedby }">
                    <input
                        :id="id"
                        class="form-control"
                        :class="{ 'is-invalid': invalid }"
                        type="date"
                        :value="modelValue.date"
                        :aria-invalid="invalid ? 'true' : undefined"
                        :aria-describedby="describedby"
                        @input="update('date', $event.target.value)"
                    />
                </template>
            </FormField>
            <FormField id="event-gates" label="Gates open (PHT)" :error="errors.gatesTime ?? ''">
                <template #default="{ id, invalid, describedby }">
                    <input
                        :id="id"
                        class="form-control"
                        :class="{ 'is-invalid': invalid }"
                        type="time"
                        :value="modelValue.gatesTime"
                        :aria-invalid="invalid ? 'true' : undefined"
                        :aria-describedby="describedby"
                        @input="update('gatesTime', $event.target.value)"
                    />
                </template>
            </FormField>
            <FormField id="event-show" label="Show starts (PHT)" :error="errors.showTime ?? ''">
                <template #default="{ id, invalid, describedby }">
                    <input
                        :id="id"
                        class="form-control"
                        :class="{ 'is-invalid': invalid }"
                        type="time"
                        :value="modelValue.showTime"
                        :aria-invalid="invalid ? 'true' : undefined"
                        :aria-describedby="describedby"
                        @input="update('showTime', $event.target.value)"
                    />
                </template>
            </FormField>
        </div>

        <FormField id="event-venue" label="Venue" :error="errors.venue ?? ''">
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    class="form-control"
                    :class="{ 'is-invalid': invalid }"
                    type="text"
                    maxlength="120"
                    :value="modelValue.venue"
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @input="update('venue', $event.target.value)"
                />
            </template>
        </FormField>

        <FormField id="event-age" label="Age limit" :error="errors.ageLimit ?? ''">
            <template #default="{ id, invalid, describedby }">
                <select
                    :id="id"
                    class="form-control form-select"
                    :class="{ 'is-invalid': invalid }"
                    :value="modelValue.ageLimit"
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @change="update('ageLimit', $event.target.value)"
                >
                    <option value="" disabled>Choose an age limit</option>
                    <option v-for="age in AGE_LIMITS" :key="age" :value="age">{{ age }}</option>
                </select>
            </template>
        </FormField>

        <fieldset class="details-photo">
            <legend class="label">Cover photo</legend>
            <p class="mono details-photo-note">
                The site makes the three looks from your one photo.
            </p>
            <div class="photo-grid">
                <label v-for="photo in photos" :key="photo.id" class="photo-choice">
                    <input
                        type="radio"
                        name="event-photo"
                        class="visually-hidden"
                        :value="photo.id"
                        :checked="modelValue.photoId === photo.id"
                        @change="update('photoId', photo.id)"
                    />
                    <EventPhoto :src="photo.src" alt="" place="thumb" ratio="3 / 2" />
                    <span class="mono photo-choice-name">{{ photo.alt }}</span>
                </label>
            </div>
        </fieldset>
    </div>
</template>

<style scoped>
    .details-form {
        max-width: 720px;
    }
    .details-row {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 16px;
    }
    .details-photo {
        margin: 0;
        padding: 0;
        border: 0;
    }
    .details-photo-note {
        margin: 8px 0 16px;
        color: var(--ah-ash);
    }
    .photo-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
        gap: 12px;
    }
    .photo-choice {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 4px;
        border: 1px solid transparent;
        cursor: pointer;
    }
    .photo-choice:hover {
        border-color: var(--ah-rule);
    }
    .photo-choice:has(input:checked) {
        border-color: var(--ah-primary);
    }
    .photo-choice:has(input:focus-visible) {
        outline: 2px solid var(--ah-signal);
        outline-offset: 3px;
    }
    .photo-choice-name {
        color: var(--ah-ash);
        font-size: 0.6875rem;
    }
    @media (max-width: 575.98px) {
        .details-row {
            grid-template-columns: minmax(0, 1fr);
            gap: 0;
        }
    }
</style>
