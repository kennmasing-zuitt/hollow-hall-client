<script setup>
    import { ref } from "vue";
    import { useRouter } from "vue-router";
    import { toListingQuery, WHEN_OPTIONS } from "../../utils/listingQuery.js";

    const router = useRouter();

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
    }
</script>

<template>
    <div class="search-band">
        <form class="search-form" role="search" aria-label="Find events" @submit.prevent="submit">
            <div class="search-fields">
                <label class="search-field search-what">
                    <span class="label search-label">
                        <span class="search-label-wide">What</span>
                        <span class="search-label-narrow">Search</span>
                    </span>
                    <input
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
            <button type="submit" class="btn btn-outline search-submit">
                <span class="search-submit-text">Search →</span>
                <span class="visually-hidden search-submit-sr">Search</span>
            </button>
        </form>
    </div>
</template>

<style scoped>
    /* Full-bleed band: cancels the page margin so the hairline runs edge to edge. */
    .search-band {
        margin: 0 calc(var(--ah-margin) * -1) 40px;
        padding: 20px var(--ah-margin) 19px;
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
    .search-label-narrow {
        display: none;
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
    .search-submit-sr {
        display: none;
    }

    @media (max-width: 767.98px) {
        .search-band {
            padding: 16px var(--ah-margin) 15px;
            margin-bottom: 25px;
        }
        .search-form {
            display: block;
        }
        .search-fields {
            display: flex;
            flex-wrap: wrap;
            gap: 10px 8px;
            height: auto;
            border: 0;
        }
        .search-field {
            padding: 0 20px;
            border: 1px solid var(--ah-rule);
        }
        .search-what {
            flex: 1 0 100%;
            height: 70px;
        }
        .search-where,
        .search-when {
            flex: 0 0 auto;
            flex-direction: row;
            align-items: center;
            height: 36px;
            padding: 0 16px;
            border-left: 1px solid var(--ah-rule);
        }
        .search-where .search-label,
        .search-when .search-label {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
        }
        .search-where::after,
        .search-when::after {
            content: "▾";
            margin-left: 12px;
            font-size: 0.5rem;
            color: var(--ah-bone);
            pointer-events: none;
        }
        .search-where .search-select,
        .search-when .search-select {
            width: auto;
            field-sizing: content;
            font: 500 0.75rem/1 var(--ah-font-label);
            letter-spacing: 0.26em;
            text-transform: uppercase;
        }
        .search-label-wide {
            display: none;
        }
        .search-label-narrow {
            display: inline;
        }
        /* Figma 390 shows no SEARCH button: Enter still submits, and screen readers can reach it. */
        .search-submit {
            position: absolute;
            width: 1px;
            height: 1px;
            padding: 0;
            overflow: hidden;
            border: 0;
            clip-path: inset(50%);
            white-space: nowrap;
        }
        .search-submit-text {
            display: none;
        }
        .search-submit-sr {
            display: inline;
        }
    }
</style>
