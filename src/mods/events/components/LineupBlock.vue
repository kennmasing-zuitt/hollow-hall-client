<script setup>
    // The event page lineup (Figma 39-644): a label, the headliner set big and solid, the other
    // names in a row split by red squares, and a small note under them.
    // A square follows every name except the last, so when the row wraps the square stays at
    // the end of the line, as in the frame.
    defineProps({
        headliner: { type: String, default: "" },
        members: { type: Array, default: () => [] },
        note: { type: String, default: "" },
    });
</script>

<template>
    <section v-if="headliner || members.length" class="lineup">
        <h2 class="label lineup-label">Lineup /</h2>
        <h3 v-if="headliner" class="display lineup-headliner">{{ headliner }}</h3>
        <ul v-if="members.length" class="lineup-names">
            <li v-for="(name, index) in members" :key="index" class="lineup-name">{{ name }}</li>
        </ul>
        <p v-if="note" class="label lineup-note">{{ note }}</p>
    </section>
</template>

<style scoped>
    .lineup-label {
        margin: 0;
    }
    .lineup-headliner {
        margin: 26px 0 0;
        color: var(--ah-white);
        font-size: 6rem;
        font-weight: 800;
        line-height: 1;
    }
    .lineup-names {
        display: flex;
        flex-wrap: wrap;
        margin: 23px 0 0;
        padding: 0;
        color: var(--ah-bone);
        font-family: var(--ah-font-display);
        font-size: 3rem;
        font-weight: 700;
        line-height: 54px;
        text-transform: uppercase;
        list-style: none;
    }
    .lineup-name {
        display: flex;
        align-items: center;
    }
    /* Red 6px square after every name but the last. */
    .lineup-name:not(:last-child)::after {
        content: "";
        flex: none;
        width: 6px;
        height: 6px;
        margin: 0 24px;
        background: var(--ah-signal);
    }
    .lineup-note {
        margin: 28px 0 0;
        color: var(--ah-ash);
        text-transform: uppercase;
        letter-spacing: 0.12em;
    }
    @media (max-width: 767.98px) {
        .lineup-headliner {
            margin-top: 15px;
            font-size: 3rem;
        }
        .lineup-names {
            margin-top: 11px;
            font-family: var(--ah-font-sans);
            font-size: 1.5rem;
            font-weight: 400;
            line-height: 38px;
        }
        .lineup-name:not(:last-child)::after {
            margin: 0 14px;
        }
        .lineup-note {
            margin-top: 12px;
        }
    }
</style>
