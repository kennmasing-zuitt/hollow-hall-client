<script setup>
    // Tempo marks for the checkout steps (Figma 42-827 and 46-1280): a short tick over each
    // label. The step you are on has a long red tick and a bright label; the steps before it are
    // done (white tick, dim label); the ones after are dim.
    defineProps({
        // 1 Tickets, 2 Payment, 3 Done
        current: { type: Number, default: 1 },
    });

    const steps = ["Tickets", "Payment", "Done"];
</script>

<template>
    <ol class="checkout-steps" aria-label="Checkout steps">
        <li
            v-for="(name, index) in steps"
            :key="name"
            class="label checkout-step"
            :class="{
                'is-active': index + 1 === current,
                'is-done': index + 1 < current,
            }"
            :aria-current="index + 1 === current ? 'step' : undefined"
        >
            <span class="checkout-tick" aria-hidden="true"></span>
            {{ String(index + 1).padStart(2, "0") }} {{ name }}
        </li>
    </ol>
</template>

<style scoped>
    .checkout-steps {
        display: flex;
        gap: 24px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .checkout-step {
        white-space: nowrap;
        letter-spacing: 0.3em;
    }
    /* Ticks are 32px wide, the current one 72px, all 2px thick. */
    .checkout-tick {
        display: block;
        width: 32px;
        height: 2px;
        margin-bottom: 8px;
        background: var(--ah-rule);
    }
    .is-done .checkout-tick {
        background: var(--ah-white);
    }
    .is-active {
        color: var(--ah-bone);
    }
    .is-active .checkout-tick {
        width: 72px;
        background: var(--ah-primary);
    }
    /* Phone: the labels stay, closer together, with shorter ticks (20px, current 48px). */
    @media (max-width: 767.98px) {
        .checkout-steps {
            gap: 10px;
        }
        .checkout-tick {
            width: 20px;
            margin-bottom: 7px;
        }
        .is-active .checkout-tick {
            width: 48px;
        }
    }
</style>
