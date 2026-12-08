<script setup>
    // The organiser frame: top bar, side navigation (a tab strip on small screens) and the page.
    import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import { useAuthStore } from "../mods/auth/auth.store.js";
    import { signOutAndLeave } from "../mods/auth/lib/signOut.js";
    import { ADMIN_CREATE } from "./adminChrome.js";

    const props = defineProps({
        // The "+ Create event" button in the top bar: red on the Events list ("primary"), outlined
        // on the other organiser pages ("outline"), or left out ("none"). A page can change it
        // while it is open (useAdminCreate).
        create: {
            type: String,
            default: "outline",
            validator: (value) => ["primary", "outline", "none"].includes(value),
        },
    });

    const pageCreate = ref(null);
    provide(ADMIN_CREATE, (mode) => {
        pageCreate.value = mode;
    });
    const createMode = computed(() => pageCreate.value ?? props.create);

    const auth = useAuthStore();
    const route = useRoute();
    const router = useRouter();

    // TODO(EBS-44): organiser switching has no backend yet. The menu shows the one organiser.
    const ORGANISER = "Live Nation PH";

    const menuOpen = ref(false);
    const menuRoot = ref(null);
    const closeMenu = () => {
        menuOpen.value = false;
    };
    const toggleMenu = () => {
        menuOpen.value = !menuOpen.value;
    };
    const onDocumentClick = (event) => {
        if (menuOpen.value && !menuRoot.value?.contains(event.target)) closeMenu();
    };
    const onKeydown = (event) => {
        if (event.key === "Escape") closeMenu();
    };
    onMounted(() => {
        document.addEventListener("click", onDocumentClick);
        document.addEventListener("keydown", onKeydown);
    });
    onBeforeUnmount(() => {
        document.removeEventListener("click", onDocumentClick);
        document.removeEventListener("keydown", onKeydown);
    });
    watch(() => route.fullPath, closeMenu);

    async function signOut() {
        closeMenu();
        await signOutAndLeave(auth, router, "/");
    }
</script>

<template>
    <main id="main" class="page page-admin" tabindex="-1">
        <div class="admin">
            <header class="admin-bar" data-test="admin-bar">
                <div class="admin-brand">
                    <span class="admin-brand-name">Hollow Hall</span>
                    <span class="admin-brand-tag admin-brand-tag--wide">Organiser</span>
                    <span class="admin-brand-tag admin-brand-tag--narrow">
                        Organiser · {{ ORGANISER }}
                    </span>
                </div>
                <div ref="menuRoot" class="admin-actions">
                    <RouterLink class="label admin-site admin-wide" to="/">View site →</RouterLink>
                    <RouterLink
                        v-if="createMode !== 'none'"
                        class="btn admin-create admin-wide"
                        :class="createMode === 'primary' ? 'btn-primary' : 'btn-outline'"
                        :to="{ name: 'AdminEventNew' }"
                        data-test="admin-create"
                    >
                        + Create event
                    </RouterLink>
                    <button
                        type="button"
                        class="label admin-menu-btn admin-wide"
                        aria-haspopup="true"
                        :aria-expanded="menuOpen"
                        aria-controls="admin-menu"
                        data-test="admin-menu-button"
                        @click="toggleMenu"
                    >
                        {{ ORGANISER }} <span aria-hidden="true">▾</span>
                    </button>
                    <button
                        type="button"
                        class="label admin-menu-btn admin-narrow"
                        aria-haspopup="true"
                        :aria-expanded="menuOpen"
                        aria-controls="admin-menu"
                        data-test="admin-menu-button-mobile"
                        @click="toggleMenu"
                    >
                        Menu <i class="bi bi-list" aria-hidden="true" />
                    </button>
                    <div v-if="menuOpen" id="admin-menu" class="admin-menu" data-test="admin-menu">
                        <p class="admin-menu-who">
                            <span class="label">Signed in as</span>
                            <span class="admin-menu-name">{{ auth.user?.name }}</span>
                            <span class="admin-menu-org">{{ ORGANISER }}</span>
                        </p>
                        <RouterLink class="label admin-menu-item admin-narrow" to="/">
                            View site
                        </RouterLink>
                        <button
                            type="button"
                            class="label admin-menu-item"
                            data-test="admin-menu-signout"
                            @click="signOut"
                        >
                            Sign out
                        </button>
                    </div>
                </div>
            </header>
            <div class="admin-body">
                <aside class="admin-side">
                    <nav class="admin-nav" aria-label="Organiser">
                        <RouterLink class="admin-link" :to="{ name: 'AdminEvents' }"
                            >Events</RouterLink
                        >
                        <RouterLink class="admin-link" :to="{ name: 'AdminBookings' }">
                            Bookings
                        </RouterLink>
                        <RouterLink class="admin-link" :to="{ name: 'AdminReports' }">
                            Reports
                        </RouterLink>
                        <RouterLink class="admin-link" :to="{ name: 'AdminSettings' }">
                            Settings
                        </RouterLink>
                    </nav>
                    <div class="admin-side-foot admin-wide">
                        <!-- TODO(EBS-44): there is no help centre yet. This link is a mock. -->
                        <a class="label admin-foot-link" href="#help" @click.prevent
                            >Help centre →</a
                        >
                        <button
                            type="button"
                            class="label admin-foot-link"
                            data-test="admin-side-signout"
                            @click="signOut"
                        >
                            Sign out
                        </button>
                    </div>
                </aside>
                <div class="admin-content">
                    <slot />
                </div>
            </div>
        </div>
    </main>
</template>

<style scoped>
    .admin {
        min-height: 100vh;
    }
    .admin-narrow {
        display: none;
    }
    .admin-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        height: 93px;
        padding: 0 32px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .admin-brand {
        display: flex;
        align-items: baseline;
        gap: 12px;
        text-transform: uppercase;
    }
    .admin-brand-name {
        font: 800 1.46rem/1 var(--ah-font-display);
        letter-spacing: 0.02em;
    }
    .admin-brand-tag {
        font: 500 0.6875rem/1.2 var(--ah-font-label);
        letter-spacing: 0.3em;
        color: var(--ah-ash);
    }
    .admin-brand-tag--narrow {
        display: none;
    }
    .admin-actions {
        position: relative;
        display: flex;
        align-items: center;
        gap: 24px;
    }
    .admin-site {
        text-decoration: none;
    }
    .admin-site:hover,
    .admin-menu-btn:hover {
        color: var(--ah-signal);
    }
    .admin-create {
        padding-right: 24px;
        padding-left: 24px;
        white-space: nowrap;
    }
    .admin-menu-btn {
        padding: 0;
        border: 0;
        background: transparent;
        white-space: nowrap;
    }
    .admin-menu {
        position: absolute;
        top: calc(100% + 12px);
        right: 0;
        z-index: 20;
        display: flex;
        flex-direction: column;
        min-width: 240px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-ink);
    }
    .admin-menu-who {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin: 0;
        padding: 16px 20px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .admin-menu-name {
        color: var(--ah-bone);
        font: 400 1rem/1.3 var(--ah-font-sans);
    }
    .admin-menu-org {
        color: var(--ah-ash);
        font: 400 0.875rem/1.3 var(--ah-font-sans);
    }
    .admin-menu-item {
        padding: 14px 20px;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
        text-align: left;
        text-decoration: none;
    }
    .admin-menu-item:hover {
        color: var(--ah-signal);
    }
    .admin-body {
        display: grid;
        grid-template-columns: 232px minmax(0, 1fr);
        min-height: calc(100vh - 93px);
    }
    .admin-side {
        padding: 32px 0 32px 24px;
        border-right: 1px solid var(--ah-rule);
    }
    .admin-nav {
        display: flex;
        flex-direction: column;
    }
    .admin-link {
        display: block;
        padding: 15px 0 15px 15px;
        box-shadow: inset 1px 0 var(--ah-rule);
        color: var(--ah-ash);
        font: 400 1rem/20px var(--ah-font-sans);
        text-decoration: none;
    }
    a.admin-link:hover {
        color: var(--ah-signal);
    }
    a.admin-link.router-link-active {
        box-shadow: inset 2px 0 var(--ah-primary);
        color: var(--ah-bone);
    }
    .admin-side-foot {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 7px;
        margin-top: 39px;
    }
    .admin-foot-link {
        padding: 0;
        border: 0;
        background: transparent;
        text-align: left;
        text-decoration: none;
    }
    .admin-foot-link:hover {
        color: var(--ah-signal);
    }
    .admin-content {
        min-width: 0;
        padding: 40px 48px 128px;
    }
    @media (max-width: 767.98px) {
        .admin-wide {
            display: none;
        }
        .admin-narrow {
            display: inline;
        }
        .admin-brand-tag--narrow {
            display: block;
        }
        .admin-bar {
            height: 65px;
            padding: 0 24px;
        }
        .admin-brand {
            flex-direction: column;
            align-items: flex-start;
            gap: 4px;
        }
        .admin-brand-name {
            font-size: 1.1875rem;
        }
        .admin-brand-tag--wide {
            display: none;
        }
        .admin-brand-tag {
            font-size: 0.5625rem;
        }
        .admin-menu-btn {
            color: var(--ah-bone);
        }
        .admin-menu {
            top: calc(100% + 14px);
            right: -8px;
        }
        .admin-menu-item.admin-narrow {
            display: block;
        }
        .admin-body {
            display: block;
        }
        .admin-side {
            padding: 0 24px;
            border-right: 0;
            border-bottom: 1px solid var(--ah-rule);
        }
        /* The tab strip scrolls inside the page when the four labels do not fit (as in Figma). */
        .admin-nav {
            flex-direction: row;
            justify-content: space-between;
            overflow-x: auto;
            scrollbar-width: none;
        }
        .admin-nav::-webkit-scrollbar {
            display: none;
        }
        .admin-link {
            flex: none;
            padding: 14px 0 12px;
            border-bottom: 2px solid transparent;
            box-shadow: none;
            font: 500 0.75rem/1.2 var(--ah-font-label);
            letter-spacing: 0.24em;
            text-transform: uppercase;
            white-space: nowrap;
        }
        a.admin-link.router-link-active {
            border-bottom-color: var(--ah-primary);
            box-shadow: none;
        }
        .admin-content {
            padding: 24px 24px 128px;
        }
    }
</style>
