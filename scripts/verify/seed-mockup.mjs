// Local verify fixtures only: no database writes, production origins or invented prices.
import { mockEvents } from "../../src/mocks/events.js";
import { localApi, realUsers } from "./runtime.mjs";
import { VerifyError } from "./core.mjs";

const EVENT_FIELDS =
    "title headliner presentedBy description acts startsAt doorsLabel organiser organiserName category admission tagline ageLimit weather lineup guestsNote faq photoId photoCredit vipHeadline vipNotIncluded salesStartAt venue venueName venueAddress venueDetail city".split(
        " ",
    );
const TIER_FIELDS =
    "name description benefits inclusions summary includesAdmission waitlist ageRule releaseLabel entryNote photoId salesStartAt salesEndAt".split(
        " ",
    );
const take = (source, fields) =>
    Object.fromEntries(
        fields.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]),
    );

export function mapMockupEvent(event) {
    const skipped = [];
    const payload = {
        ...take(event, EVENT_FIELDS),
        gatesAt: event.doorsAt,
        visibility: event.visibility ?? "public",
        pick: event.pick ?? false,
        goLive: "now",
    };
    for (const field of Object.keys(event)) {
        if (
            ![...EVENT_FIELDS, "id", "doorsAt", "tiers", "status", "visibility", "pick"].includes(
                field,
            )
        ) {
            skipped.push(`${field}: not writable in the admin DTO (omitted)`);
        }
    }
    payload.tiers = [...event.tiers]
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        .flatMap((tier) => {
            const prefix = `tiers.${tier.name}`;
            const enquire = tier.onRequest === true;
            if (!enquire && !(typeof tier.price === "number" && tier.price > 0)) {
                skipped.push(`${prefix}: paid tier requires a price above 0 (not invented)`);
                return [];
            }
            const mapped = { ...take(tier, TIER_FIELDS), type: enquire ? "enquire" : tier.type };
            if (enquire) {
                mapped.price = null;
                if (tier.maxParty >= 1 && tier.maxParty <= 6) mapped.maxParty = tier.maxParty;
                else if (tier.maxParty != null)
                    skipped.push(
                        `${prefix}.maxParty: ${tier.maxParty} exceeds server maximum 6 (omitted)`,
                    );
                if (tier.boxesTotal != null) mapped.boxes = tier.boxesTotal;
            } else {
                mapped.price = tier.price;
                // Missing mock stock becomes 100; WAKAS VIP is the explicit low-stock fixture.
                mapped.quantity =
                    event.id === "1" && tier.id === "vip" ? 3 : (tier.remaining ?? 100);
            }
            if (tier.soldOut)
                skipped.push(
                    `${prefix}.soldOut: sold counters cannot be set through admin API (omitted)`,
                );
            if (tier.boxesLeft != null)
                skipped.push(
                    `${prefix}.boxesLeft: booked counters cannot be set through admin API (omitted)`,
                );
            return [mapped];
        });
    return { payload, skipped };
}

export async function seedMockup(base, dir) {
    const origin = localApi(base.replace(/\/$/, ""));
    const cookies = new Map();
    let csrf;
    const call = async (method, path, body) => {
        const res = await fetch(`${origin}/api${path}`, {
            method,
            redirect: "error",
            signal: AbortSignal.timeout(15000),
            headers: {
                Origin: origin,
                Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
                ...(csrf ? { "X-CSRF-Token": csrf } : {}),
                ...(body ? { "Content-Type": "application/json" } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
        });
        for (const cookie of res.headers.getSetCookie()) {
            const pair = cookie.split(";")[0];
            const i = pair.indexOf("=");
            cookies.set(pair.slice(0, i), pair.slice(i + 1));
        }
        return { status: res.status, body: await res.json().catch(() => null) };
    };
    const token = await call("GET", "/auth/csrf");
    csrf = token.body?.token;
    if (!csrf) throw new VerifyError("Mock-up seed could not obtain CSRF token.");
    const signin = await call("POST", "/auth/sign-in", realUsers(dir).admin);
    if (signin.status !== 200)
        throw new VerifyError(`Mock-up admin sign-in failed (${signin.status}).`);
    // Sign-in rotates the session and CSRF token.
    csrf = (await call("GET", "/auth/csrf")).body?.token;
    const summary = {
        created: 0,
        published: 0,
        cancelled: 0,
        existing: 0,
        events: [],
        skipped: [],
        mixedTier: "WAKAS AT SIMULA",
        lowStock: "WAKAS AT SIMULA / VIP standing: 3",
    };
    try {
        for (const event of mockEvents) {
            const { payload, skipped } = mapMockupEvent(event);
            summary.skipped.push(
                ...skipped.map((reason) => ({ event: `${event.id}: ${event.title}`, reason })),
            );
            // API search includes drafts/cancelled; exact title AND start distinguish duplicate titles.
            const prior = await call("GET", `/admin/events?q=${encodeURIComponent(event.title)}`);
            if (prior.status !== 200)
                throw new VerifyError(`Mock-up seed list failed (${prior.status}).`);
            const existing = prior.body.items?.find(
                (e) =>
                    e.title === event.title &&
                    Date.parse(e.startsAt) === Date.parse(event.startsAt),
            );
            if (existing) {
                summary.existing++;
                continue;
            }
            const draft = await call("POST", "/admin/events");
            const id = draft.body?.event?.id;
            if (draft.status !== 201 || !id)
                throw new VerifyError(`Mock-up draft creation failed (${draft.status}).`);
            summary.created++;
            const patch = await call("PATCH", `/admin/events/${id}`, payload);
            if (patch.status !== 200) {
                summary.skipped.push({
                    event: event.title,
                    stage: "patch",
                    status: patch.status,
                    reason: patch.body,
                });
                continue;
            }
            const publish = await call("POST", `/admin/events/${id}/publish`);
            if (publish.status !== 200) {
                summary.skipped.push({
                    event: event.title,
                    stage: "publish",
                    status: publish.status,
                    reason: publish.body,
                });
                continue;
            }
            summary.published++;
            if (event.status === "cancelled") {
                const cancel = await call("POST", `/admin/events/${id}/cancel`);
                if (cancel.status === 200) summary.cancelled++;
                else
                    summary.skipped.push({
                        event: event.title,
                        stage: "cancel",
                        status: cancel.status,
                        reason: cancel.body,
                    });
            }
            const read = await call("GET", `/events/${id}`);
            if (read.status !== 200 || read.body.photoId !== payload.photoId)
                throw new VerifyError(`Mock-up public readback failed: ${event.title}.`);
            summary.events.push({
                mockId: event.id,
                id,
                title: event.title,
                status: read.body.status,
            });
        }
    } finally {
        await call("POST", "/auth/sign-out");
    }
    return summary;
}
