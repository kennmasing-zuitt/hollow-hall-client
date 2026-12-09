<script setup>
    // Step 1: the event details. The parent owns the draft (v-model) and the errors.
    import ChipListInput from "../../../components/ui/ChipListInput.vue";
    import CoverPhotoBlock from "./CoverPhotoBlock.vue";
    import FormSection from "../../../components/ui/FormSection.vue";
    import ToggleRow from "../../../components/ui/ToggleRow.vue";
    import FormField from "../../../components/ui/FormField.vue";
    import {
        AGE_LIMITS,
        EDITOR_COPY,
        EVENT_CATEGORIES,
        EVENT_LIMITS,
        GOOD_TO_KNOW,
        WEATHER_OPTIONS,
    } from "../lib/adminEvents.js";

    const props = defineProps({
        modelValue: { type: Object, required: true },
        errors: { type: Object, default: () => ({}) },
    });
    const emit = defineEmits(["update:modelValue"]);

    function update(key, value) {
        emit("update:modelValue", { ...props.modelValue, [key]: value });
    }
    const onCover = (cover) => emit("update:modelValue", { ...props.modelValue, ...cover });
    const toggle = (key, value) =>
        update("goodToKnow", { ...props.modelValue.goodToKnow, [key]: value });
</script>

<template>
    <div class="details-form">
        <FormSection label="Cover photo">
            <CoverPhotoBlock
                :model-value="{
                    photoId: modelValue.photoId,
                    photoCredit: modelValue.photoCredit,
                }"
                @update:model-value="onCover"
            />
        </FormSection>

        <FormSection label="Basics">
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

            <div class="details-row details-row--2">
                <FormField id="event-headliner" label="Headliner" :error="errors.headliner ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="text"
                            :maxlength="EVENT_LIMITS.headliner"
                            :value="modelValue.headliner"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('headliner', $event.target.value)"
                        />
                    </template>
                </FormField>
                <FormField
                    id="event-presented"
                    label="Presented by"
                    :error="errors.presentedBy ?? ''"
                >
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="text"
                            :maxlength="EVENT_LIMITS.presentedBy"
                            :value="modelValue.presentedBy"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('presentedBy', $event.target.value)"
                        />
                    </template>
                </FormField>
            </div>

            <div class="details-row details-row--3">
                <FormField id="event-date" label="Date" :error="errors.date ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="text"
                            autocomplete="off"
                            placeholder="Sat, Apr 18, 2026"
                            :value="modelValue.date"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('date', $event.target.value)"
                        />
                    </template>
                </FormField>
                <FormField
                    id="event-gates"
                    label="Gates open (PHT)"
                    :error="errors.gatesTime ?? ''"
                >
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="text"
                            inputmode="numeric"
                            autocomplete="off"
                            placeholder="15:00"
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
                            type="text"
                            inputmode="numeric"
                            autocomplete="off"
                            placeholder="18:00"
                            :value="modelValue.showTime"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('showTime', $event.target.value)"
                        />
                    </template>
                </FormField>
            </div>

            <div class="details-row details-row--2">
                <FormField id="event-venue" label="Venue" :error="errors.venue ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="text"
                            :maxlength="EVENT_LIMITS.venue"
                            :value="modelValue.venue"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('venue', $event.target.value)"
                        />
                    </template>
                </FormField>
                <FormField id="event-city" label="City" :error="errors.city ?? ''">
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="text"
                            :maxlength="EVENT_LIMITS.city"
                            :value="modelValue.city"
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="update('city', $event.target.value)"
                        />
                    </template>
                </FormField>
            </div>

            <FormField
                id="event-description"
                label="Short description"
                :error="errors.description ?? ''"
            >
                <template #default="{ id, invalid, describedby }">
                    <input
                        :id="id"
                        class="form-control"
                        :class="{ 'is-invalid': invalid }"
                        type="text"
                        :maxlength="EVENT_LIMITS.description"
                        :value="modelValue.description"
                        :aria-invalid="invalid ? 'true' : undefined"
                        :aria-describedby="describedby"
                        @input="update('description', $event.target.value)"
                    />
                </template>
            </FormField>

            <FormField id="event-category" label="Category" :error="errors.category ?? ''">
                <template #default="{ id, invalid, describedby }">
                    <select
                        :id="id"
                        class="form-control form-select"
                        :class="{ 'is-invalid': invalid }"
                        :value="modelValue.category"
                        :aria-invalid="invalid ? 'true' : undefined"
                        :aria-describedby="describedby"
                        @change="update('category', $event.target.value)"
                    >
                        <option value="">Not set</option>
                        <option v-for="category in EVENT_CATEGORIES" :key="category">
                            {{ category }}
                        </option>
                    </select>
                </template>
            </FormField>
        </FormSection>

        <FormSection label="Good to know">
            <div class="details-row details-row--2">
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
                            <option v-for="age in AGE_LIMITS" :key="age" :value="age">
                                {{ age }}
                            </option>
                        </select>
                    </template>
                </FormField>
                <FormField id="event-weather" label="Weather">
                    <template #default="{ id }">
                        <select
                            :id="id"
                            class="form-control form-select"
                            :value="modelValue.weather"
                            @change="update('weather', $event.target.value)"
                        >
                            <option value="">Not set</option>
                            <option v-for="weather in WEATHER_OPTIONS" :key="weather">
                                {{ weather }}
                            </option>
                        </select>
                    </template>
                </FormField>
            </div>
            <ToggleRow
                v-for="item in GOOD_TO_KNOW"
                :key="item.key"
                :label="item.label"
                :model-value="modelValue.goodToKnow[item.key] === true"
                :data-test="`know-${item.key}`"
                @update:model-value="toggle(item.key, $event)"
            />
        </FormSection>

        <FormSection label="Lineup (optional)">
            <ChipListInput
                id="event-acts"
                label="Lineup (optional)"
                :helper="EDITOR_COPY.lineupHelp"
                :model-value="modelValue.acts"
                @update:model-value="update('acts', $event)"
            />
        </FormSection>
    </div>
</template>

<style scoped>
    .details-row {
        display: grid;
        gap: 16px;
    }
    .details-row--2 {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .details-row--3 {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    @media (max-width: 767.98px) {
        .details-row--3 {
            grid-template-columns: minmax(0, 1fr);
            gap: 0;
        }
    }
    @media (max-width: 575.98px) {
        .details-row--2 {
            grid-template-columns: minmax(0, 1fr);
            gap: 0;
        }
    }
</style>
