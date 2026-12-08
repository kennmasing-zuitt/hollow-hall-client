<script setup>
    import { RouterLink } from "vue-router";

    // DESIGN.md text-link: small Jura caps with a long thin arrow.
    // With `to` it is a RouterLink, with `href` an anchor, otherwise a button.
    // `back` puts the arrow first and points it left ("← MY BOOKINGS").
    // `disabled` (button form only) shows an action that is not available yet: it does nothing.
    defineProps({
        to: { type: [String, Object], default: null },
        href: { type: String, default: "" },
        back: { type: Boolean, default: false },
        disabled: { type: Boolean, default: false },
    });
</script>

<template>
    <RouterLink v-if="to" :to="to" class="text-link" :class="{ 'text-link--back': back }">
        <span v-if="back" class="text-link__arrow" aria-hidden="true"></span>
        <slot />
        <span v-if="!back" class="text-link__arrow" aria-hidden="true"></span>
    </RouterLink>
    <a v-else-if="href" :href="href" class="text-link" :class="{ 'text-link--back': back }">
        <span v-if="back" class="text-link__arrow" aria-hidden="true"></span>
        <slot />
        <span v-if="!back" class="text-link__arrow" aria-hidden="true"></span>
    </a>
    <button
        v-else
        type="button"
        class="text-link"
        :class="{ 'text-link--back': back }"
        :disabled="disabled"
        :aria-disabled="disabled ? 'true' : undefined"
    >
        <span v-if="back" class="text-link__arrow" aria-hidden="true"></span>
        <slot />
        <span v-if="!back" class="text-link__arrow" aria-hidden="true"></span>
    </button>
</template>
