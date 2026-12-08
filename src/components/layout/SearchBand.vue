<script setup>
    import { ref, useTemplateRef } from "vue";
    import { useRouter } from "vue-router";
    import { toListingQuery, WHEN_OPTIONS } from "../../mods/events/lib/listingQuery.js";

    // The slide-down panel under the sticky nav. AppHeader owns open/closed.
    defineProps({ open: { type: Boolean, default: false } });
    const emit = defineEmits(["submitted"]);

    const router = useRouter();
    const what = useTemplateRef("what");

    // Opening the panel moves focus into the WHAT field. The panel is inert while closed, so
    // this runs after the DOM update that lifts it; preventScroll keeps the clipped box still.
    defineExpose({ focusWhat: () => what.value?.focus({ preventScroll: true }) });

    const q = ref("");
    const when = ref("");

    // "Any date" is the empty value; the "Pick a date" option needs a date field, so it is left out.
    const whenOptions = [
        { value: "", label: "Any date" },
        ...WHEN_OPTIONS.filter((option) => option.value !== "date"),
    ];

    function submit() {
        // The Events page shows THIS WEEK unless told otherwise, so "Any date" is sent as when=any.
        router.push({
            path: "/events",
            query: toListingQuery({ q: q.value, when: when.value || "any" }),
        });
        emit("submitted");
    }
</script>

<template>
    <div
        id="search-band"
        class="search-panel"
        :class="{ 'search-panel--open': open }"
        :inert="open ? undefined : true"
    >
        <div class="search-panel-inner">
            <div class="search-band">
                <form
                    class="search-form"
                    role="search"
                    aria-label="Find events"
                    @submit.prevent="submit"
                >
                    <div class="search-fields">
                        <label class="search-field search-what">
                            <span class="label search-label">What</span>
                            <input
                                ref="what"
                                v-model="q"
                                class="search-input"
                                type="text"
                                name="q"
                                maxlength="100"
                                autocomplete="off"
                                placeholder="Artist, event or venue"
                            />
                        </label>
                        <label class="search-field search-where">
                            <span class="label search-label">Where</span>
                            <!-- TODO(EBS-n): venue/city filter needs the backend; only Metro Manila for now. -->
                            <select class="search-select" name="where">
                                <option value="metro-manila">Metro Manila</option>
                            </select>
                        </label>
                        <label class="search-field search-when">
                            <span class="label search-label">When</span>
                            <select v-model="when" class="search-select" name="when">
                                <option
                                    v-for="option in whenOptions"
                                    :key="option.value"
                                    :value="option.value"
                                >
                                    {{ option.label }}
                                </option>
                            </select>
                        </label>
                    </div>
                    <button type="submit" class="btn btn-outline search-submit">Search →</button>
                </form>
            </div>
        </div>
    </div>
</template>

<style scoped>
    /* Slide-down panel: the grid row grows from 0fr to 1fr. Closed, it is inert (no focus, hidden
       from screen readers) and its hairline is clipped away. */
    .search-panel {
        display: grid;
        grid-template-rows: 0fr;
        background: var(--ah-ink);
        transition: grid-template-rows 0.3s ease-out;
    }
    .search-panel--open {
        grid-template-rows: 1fr;
    }
    .search-panel-inner {
        min-height: 0;
        overflow: hidden;
    }
    /* Band background runs the full width; the contents stay inside the page column. */
    .search-band {
        padding: 20px var(--ah-edge) 19px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .search-form {
        display: grid;
        grid-template-columns: 1fr 158px;
        align-items: center;
    }
    .search-fields {
        display: grid;
        grid-template-columns: 1fr 260px 260px;
        height: 70px;
        border: 1px solid var(--ah-rule);
    }
    .search-field {
        position: relative;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 6px;
        min-width: 0;
        margin: 0;
        padding: 0 20px;
        cursor: text;
    }
    .search-where,
    .search-when {
        border-left: 1px solid var(--ah-rule);
        cursor: pointer;
    }
    .search-field:focus-within {
        outline: 2px solid var(--ah-signal);
        outline-offset: -2px;
    }
    .search-label {
        display: block;
        font-size: 0.6875rem;
        letter-spacing: 0.3em;
    }
    .search-input,
    .search-select {
        width: 100%;
        padding: 0;
        border: 0;
        border-radius: 0;
        outline: 0;
        background: transparent;
        color: var(--ah-bone);
        font: 400 1rem/1.3 var(--ah-font-sans);
    }
    .search-input::placeholder {
        color: var(--ah-bone);
        opacity: 1;
    }
    .search-select {
        appearance: none;
        cursor: pointer;
    }
    .search-select option {
        background: var(--ah-ink);
        color: var(--ah-bone);
    }
    .search-submit {
        justify-self: stretch;
        justify-content: center;
        height: 58px;
        padding: 0;
    }

    /* Phone: one stacked column, WHAT, WHERE, WHEN, then a full-width SEARCH →. */
    @media (max-width: 767.98px) {
        .search-band {
            padding: 16px var(--ah-edge) 20px;
        }
        .search-form {
            display: block;
        }
        .search-fields {
            display: flex;
            flex-direction: column;
            height: auto;
        }
        .search-field {
            height: 70px;
        }
        .search-where,
        .search-when {
            border-left: 0;
            border-top: 1px solid var(--ah-rule);
        }
        .search-submit {
            width: 100%;
            margin-top: 12px;
        }
    }
</style>
