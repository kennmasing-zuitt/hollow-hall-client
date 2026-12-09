// Stripe.js for the card form (EBS-93). The publishable TEST key comes only from the build
// (`VITE_STRIPE_PUBLISHABLE_KEY`, set by the local verify build); there is no key in the source.
// Without it the card row is "Coming soon". The card number, expiry and security code live in
// Stripe's own iframes and never reach this code, our API, logs or web storage.
//
// `@stripe/stripe-js/pure` does not add the Stripe.js script when it is imported: the script is
// fetched only when a payment page that needs it asks for it. Mock mode never does.

export const stripeKey = () => String(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY ?? "").trim();

// Can this build show Stripe's card fields at all?
export const stripeConfigured = () => stripeKey() !== "";

let loading = null;

// Resolves the Stripe object, or null when there is no key or Stripe.js did not load.
export function getStripe() {
    if (!stripeConfigured()) return Promise.resolve(null);
    loading ??= import("@stripe/stripe-js/pure")
        .then(({ loadStripe }) => loadStripe(stripeKey()))
        .catch(() => {
            loading = null;
            return null;
        });
    return loading;
}
