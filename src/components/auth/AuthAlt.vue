<script setup>
    import { RouterLink } from "vue-router";

    // Under every sign-in step: terms line, hairline, organiser sign-in row, and the demo line.
    defineProps({
        // Dev hint for testers. Empty when the real API is in use.
        demo: { type: String, default: "" },
    });
</script>

<template>
    <div class="signin-alt">
        <!-- TODO(EBS-8): link Terms and Privacy Policy once those pages exist. -->
        <p class="signin-terms">By continuing you agree to the Terms and Privacy Policy.</p>
        <hr class="signin-rule" />
        <div class="signin-organiser">
            <span class="signin-organiser__ask">Running an event?</span>
            <RouterLink to="/admin" class="text-link">Organiser sign-in →</RouterLink>
        </div>
        <p v-if="demo" class="signin-demo mono">{{ demo }}</p>
    </div>
</template>
