<script setup>
    defineProps({
        count: { type: Number, default: 6 },
    });
</script>

<template>
    <div class="skeleton-grid" role="status" aria-live="polite">
        <span class="visually-hidden">Searching…</span>
        <div v-for="n in count" :key="n" aria-hidden="true">
            <div class="skeleton-card">
                <div class="skeleton-block skeleton-photo"></div>
                <div class="skeleton-body">
                    <div class="skeleton-block skeleton-line skeleton-line--short"></div>
                    <div class="skeleton-block skeleton-line"></div>
                    <div class="skeleton-block skeleton-line skeleton-line--mid"></div>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
    .skeleton-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 40px;
    }
    @media (min-width: 768px) {
        .skeleton-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 32px;
        }
    }
    @media (min-width: 1104px) {
        .skeleton-grid {
            grid-template-columns: repeat(3, 1fr);
        }
    }
    .skeleton-block {
        background: var(--ah-haze);
        animation: skeleton-pulse 1.4s ease-in-out infinite;
    }
    .skeleton-photo {
        aspect-ratio: 3 / 2;
    }
    .skeleton-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px 0 0;
    }
    .skeleton-line {
        height: 16px;
    }
    .skeleton-line--short {
        width: 35%;
    }
    .skeleton-line--mid {
        width: 60%;
    }
    @keyframes skeleton-pulse {
        50% {
            opacity: 0.5;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        .skeleton-block {
            animation: none;
        }
    }
</style>
