<script setup>
    // The organiser frame: top bar, side navigation (a tab row on small screens) and the page.
    import { RouterLink } from "vue-router";

    defineProps({
        // How many enquiries are New. Only the inbox page knows it, so nothing else asks for it.
        newEnquiries: { type: Number, default: null },
    });

    // TODO(EBS-14): Reports and Settings are other tickets. They show as "soon".
    const SOON = ["Reports", "Settings"];
</script>

<template>
    <div class="admin">
        <header class="admin-bar">
            <div class="admin-brand">
                <span class="admin-brand-name">Hollow Hall</span>
                <span class="admin-brand-tag">Organiser</span>
            </div>
            <RouterLink class="label admin-site" to="/">View site</RouterLink>
        </header>
        <div class="admin-body">
            <nav class="admin-nav" aria-label="Organiser">
                <RouterLink class="label admin-link" :to="{ name: 'AdminEvents' }">
                    Events
                </RouterLink>
                <RouterLink class="label admin-link" :to="{ name: 'AdminBookings' }">
                    Bookings
                </RouterLink>
                <RouterLink class="label admin-link" :to="{ name: 'AdminRefunds' }">
                    Refunds
                </RouterLink>
                <RouterLink class="label admin-link" :to="{ name: 'AdminEnquiries' }">
                    Enquiries
                    <span v-if="newEnquiries" class="mono admin-count" data-test="new-count">
                        {{ newEnquiries }}<span class="visually-hidden"> new</span>
                    </span>
                </RouterLink>
                <span
                    v-for="name in SOON"
                    :key="name"
                    class="label admin-link is-soon"
                    aria-disabled="true"
                >
                    {{ name }}<span class="visually-hidden"> (coming soon)</span>
                </span>
            </nav>
            <div class="admin-content">
                <slot />
            </div>
        </div>
    </div>
</template>

<style scoped>
    .admin {
        min-height: 100vh;
    }
    .admin-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        height: 72px;
        padding: 0 var(--ah-margin);
        border-bottom: 1px solid var(--ah-rule);
    }
    .admin-brand {
        display: flex;
        flex-direction: column;
        gap: 4px;
        text-transform: uppercase;
    }
    .admin-brand-name {
        font: 800 1.625rem/1 var(--ah-font-display);
        letter-spacing: 0.02em;
    }
    .admin-brand-tag {
        font: 500 0.5625rem/1.2 var(--ah-font-label);
        letter-spacing: 0.6em;
        color: var(--ah-ash);
    }
    .admin-site {
        color: var(--ah-bone);
        text-decoration: none;
    }
    .admin-site:hover {
        color: var(--ah-signal);
    }
    .admin-body {
        display: grid;
        grid-template-columns: 200px minmax(0, 1fr);
        min-height: calc(100vh - 72px);
    }
    .admin-nav {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 32px 0 32px var(--ah-margin);
        border-right: 1px solid var(--ah-rule);
    }
    .admin-link {
        display: block;
        padding: 12px 16px;
        border-left: 2px solid transparent;
        color: var(--ah-ash);
        text-decoration: none;
    }
    a.admin-link:hover {
        color: var(--ah-signal);
    }
    a.admin-link.router-link-active {
        border-left-color: var(--ah-primary);
        color: var(--ah-bone);
    }
    .admin-link.is-soon {
        opacity: 0.5;
    }
    .admin-count {
        margin-left: 8px;
        color: var(--ah-signal);
    }
    .admin-content {
        min-width: 0;
        padding: 32px var(--ah-margin) 128px;
    }
    @media (max-width: 767.98px) {
        .admin-bar {
            padding: 0 24px;
        }
        .admin-body {
            display: block;
        }
        .admin-nav {
            flex-direction: row;
            gap: 0;
            padding: 0 24px;
            overflow-x: auto;
            border-right: 0;
            border-bottom: 1px solid var(--ah-rule);
            scrollbar-width: none;
        }
        .admin-link {
            flex: none;
            padding: 16px 14px;
            border-left: 0;
            border-bottom: 2px solid transparent;
            white-space: nowrap;
        }
        a.admin-link.router-link-active {
            border-bottom-color: var(--ah-primary);
        }
        .admin-content {
            padding: 24px 24px 128px;
        }
    }
</style>
