<script setup>
    import { RouterLink } from "vue-router";

    // Who the tickets are for. Read-only: it comes from the profile, and the order has one
    // purchaser (no name per guest).
    defineProps({
        purchaser: { type: Object, required: true },
    });
</script>

<template>
    <section class="purchaser" aria-labelledby="purchaser-heading">
        <h2 id="purchaser-heading" class="label">Purchaser /</h2>
        <dl class="mono purchaser-list">
            <div class="purchaser-row">
                <dt class="label">Name</dt>
                <dd>{{ purchaser.name }}</dd>
            </div>
            <div class="purchaser-row">
                <dt class="label">Email</dt>
                <dd>{{ purchaser.email }}</dd>
            </div>
            <div class="purchaser-row">
                <dt class="label">Mobile</dt>
                <dd>{{ purchaser.mobile || "Not added yet" }}</dd>
            </div>
        </dl>
        <p class="purchaser-note">
            Your tickets come to this email. We do not need the name of each guest.
            <RouterLink :to="{ name: 'Profile' }">Edit in profile</RouterLink>
        </p>
    </section>
</template>

<style scoped>
    .purchaser-list {
        margin: 16px 0 0;
    }
    .purchaser-row {
        display: flex;
        gap: 24px;
        padding: 12px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .purchaser-row dt {
        flex: 0 0 80px;
    }
    .purchaser-row dd {
        margin: 0;
        overflow-wrap: anywhere;
    }
    .purchaser-note {
        margin: 16px 0 0;
        color: var(--ah-ash);
    }
</style>
