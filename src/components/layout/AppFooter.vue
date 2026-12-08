<script setup>
    import { ref } from "vue";
    import { RouterLink } from "vue-router";
    import { notify } from "../../lib/notify.js";

    const columns = [
        {
            title: "Visit",
            links: [
                { label: "Venues", to: "/venues" },
                { label: "Getting here", to: "/getting-here" },
                { label: "Accessibility", to: "/accessibility" },
            ],
        },
        {
            title: "Tickets",
            links: [
                { label: "My bookings", to: "/my-bookings" },
                { label: "Refunds", to: "/refunds" },
                { label: "Gift cards", to: "/gift-cards" },
            ],
        },
        {
            title: "Company",
            links: [
                { label: "About", to: "/about" },
                { label: "Careers", to: "/careers" },
                { label: "Contact", to: "/contact" },
            ],
        },
    ];

    defineProps({
        // Booking-flow routes hide the footer. Wired in the booking tickets (EBS-34/39/40).
        hide: { type: Boolean, default: false },
    });

    const email = ref("");

    // TODO(EBS-1): no newsletter API yet. Show a toast only.
    function join() {
        notify().success("You're on the list");
        email.value = "";
    }
</script>

<template>
    <footer v-if="!hide" class="ah-footer">
        <div class="ah-footer-main">
            <div class="ah-footer-links-grid">
                <div v-for="column in columns" :key="column.title" class="ah-footer-column">
                    <h2 class="label ah-footer-title">{{ column.title }}</h2>
                    <ul class="list-unstyled ah-footer-links">
                        <li v-for="link in column.links" :key="link.to">
                            <RouterLink :to="link.to">{{ link.label }}</RouterLink>
                        </li>
                    </ul>
                </div>
            </div>
            <form class="ah-footer-news ah-newsletter" @submit.prevent="join">
                <label class="label ah-footer-title" for="newsletter-email">Newsletter</label>
                <div class="ah-newsletter-row">
                    <input
                        id="newsletter-email"
                        v-model="email"
                        class="form-control"
                        type="email"
                        name="email"
                        placeholder="EMAIL ADDRESS"
                        autocomplete="off"
                        required
                    />
                    <button type="submit" class="btn btn-outline">Join</button>
                </div>
            </form>
        </div>
        <div class="ah-footer-bottom mono">
            <span>© 2026 HOLLOW HALL</span>
            <span class="mono">N° 0322</span>
        </div>
    </footer>
</template>
