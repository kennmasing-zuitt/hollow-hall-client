// Sends the buyer to the provider's page (`nextAction.url`), where an e-wallet payment is approved.
// The page of this app (the mock's) is reached with the router, so the tab and the mock state
// stay. Any other address is another site: the tab leaves the app, and the way back is the
// payment page, which then reads the payment (the redirect itself proves nothing).
export function goToProvider(router, url, here = window.location) {
    const target = new URL(url, here.origin);
    if (target.origin === here.origin) {
        return router.push(`${target.pathname}${target.search}`);
    }
    here.assign(target.href);
    return Promise.resolve();
}
