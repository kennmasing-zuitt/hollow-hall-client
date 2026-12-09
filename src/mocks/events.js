// Mock events until the real API exists. Prices are all-in pesos (fees included).
// Dates are ISO strings in Manila time (+08:00).
//
// Dates are built from "now" so that Tonight, This week and Later this month
// always have events while developing. They are fixed when this file loads.

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// "2026-12-03T20:00:00+08:00" for 3 days from today (Manila date) at 20:00.
export function daysFromNow(days, time) {
    const manilaNow = new Date(Date.now() + 8 * HOUR_MS + days * DAY_MS);
    return `${manilaNow.toISOString().slice(0, 10)}T${time}:00+08:00`;
}

const MAIN_STAGE = "Hollow Hall Main Stage";

// TODO(EBS-16): `type`, `sortOrder` (the admin's order) and `salesStartAt` are guesses until the
// backend exists.
// TODO(EBS-10): `inclusions` (what a tier gives you, shown in checkout) is a guess until the
// backend exists. The VIP tier uses its `benefits` plus "General admission included".
const ga = (price, extra = {}) => ({
    id: "ga",
    name: "General admission",
    type: "ga",
    sortOrder: 1,
    price,
    soldOut: false,
    inclusions: ["Entry to the event", "E-ticket by email"],
    ...extra,
});
// VIP tiers (EBS-7). Prices stay all-in pesos: general admission is included.
// TODO(EBS-7): the field names (vip, benefits, includesAdmission, vipStory, vipNotIncluded,
// vipHeadline) are guesses until the backend exists.
const VIP_BENEFITS = ["Own VIP entrance", "VIP bar and restrooms", "Standing room near the stage"];
const vip = (price, extra = {}) => ({
    id: "vip",
    name: "VIP",
    type: "vip",
    sortOrder: 2,
    price,
    soldOut: false,
    vip: true,
    description: "General admission plus a faster way in and a better spot.",
    benefits: VIP_BENEFITS,
    includesAdmission: true,
    ...extra,
});

// Detail-page fields (EBS-6). Events without them simply hide those sections.
// TODO(EBS-6): field names are guesses until the backend exists.
const MAIN_STAGE_ADDRESS = "Hollow Hall Main Stage, Araneta Ave, Quezon City";
const STANDARD_FAQ = [
    {
        q: "Is the venue outdoors?",
        a: "The Main Stage is covered. The standing area is open-air, so bring a light rain jacket.",
    },
    {
        q: "Is there a shuttle?",
        a: "A free shuttle runs from the nearest train station from gates until one hour after the show.",
    },
    {
        q: "Can I change the name on my ticket?",
        a: "Yes, up to 48 hours before gates. Open My bookings and choose the ticket.",
    },
];
// TODO(EBS-33): the Good to know copy is the Figma sample; the real values come from the API.
const STANDARD_FACTS = [
    { label: "Weather", value: "Open-air · No umbrellas" },
    { label: "Photos", value: "No pro cameras" },
    { label: "Policy", value: "Paid: ask organiser" },
    { label: "Access", value: "PWD lane at Gate 2" },
];

export const mockEvents = [
    {
        id: "1",
        title: "WAKAS AT SIMULA",
        acts: ["SB19", "Gloc-9"],
        venue: "SMDC Festival Grounds, Parañaque",
        city: "Parañaque",
        category: "P-Pop",
        startsAt: daysFromNow(2, "18:00"),
        doorsAt: daysFromNow(2, "15:00"),
        // TODO(EBS-29): `featured` (the Home hero) and `tagline` are guesses until the API has them.
        featured: true,
        tagline: "The trilogy finale",
        // TODO(EBS-31): `organiser` (right side of the event page sub-bar) is a guess until the API has it.
        organiser: "Live Nation PH × 1Z Entertainment",
        // TODO(EBS-42): `organiserName` (booking details help) and `doorsLabel` are guesses until the API has them.
        organiserName: "Live Nation PH",
        doorsLabel: "Gates",
        photoId: "sb19-crimzone",
        status: "scheduled",
        soldOut: false,
        pick: false,
        description:
            "SB19 close the Simula at Wakas era where it began: a homecoming trilogy finale under the open sky, with four stages, fireworks and the full trilogy setlist.",
        // TODO(EBS-33): `lineup`, `venueName` and `venueDetail` are guesses until the API has them.
        lineup: { headliner: "SB19", members: ["Pablo", "Josh", "Stell", "Ken", "Justin"] },
        guestsNote: "Special guests to be announced",
        ageLimit: "7 and up",
        venueAddress: "SMDC Festival Grounds, Parañaque",
        venueName: "SMDC Festival Grounds",
        venueDetail: "Aseana City, Parañaque City · Shuttle from SM Mall of Asia",
        goodToKnow: STANDARD_FACTS,
        faq: [
            {
                q: "Is the venue outdoors?",
                a: "Yes. Bring a poncho; umbrellas are not allowed inside.",
            },
            ...STANDARD_FAQ.slice(1),
        ],
        vipHeadline: "Soundcheck at two. Your own gate at three. The barrier at six.",
        // TODO(EBS-34): `caption` (the one-line label on the VIP tickets page) is a guess until the API has it.
        vipStory: [
            {
                time: "14:00",
                title: "Soundcheck, before anyone else",
                caption: "Soundcheck 14:00",
                text: "Watch SB19 run two songs on an almost empty field. Phones away, it is their rehearsal.",
                photoId: "band",
            },
            {
                time: "15:00",
                title: "Your own gate",
                caption: "Gate 1",
                text: "Gate 1 opens for VIP only. Pick up your wristband and merch pack at the VIP tent, then walk straight in.",
                photoId: "vip-gate",
            },
            {
                time: "16:00",
                title: "A bar with a short line",
                caption: "VIP bar",
                text: "The VIP bar and restrooms sit behind the pit. Drinks are paid, the queue is not.",
                photoId: "vip-bar",
            },
            {
                time: "18:00",
                title: "The front pit",
                caption: "Front pit",
                text: "Standing room at the barrier in front of the main stage. Only 1,500 wristbands for 25,000 people.",
                photoId: "vip-pit",
            },
            {
                time: "22:30",
                title: "After the last song",
                text: "Stay in the pit while the field empties, then leave through Gate 1. No crush at the exit.",
                photoId: "after",
            },
        ],
        vipNotIncluded: ["Meet and greet with SB19", "A seat", "Parking", "Re-entry after 19:00"],
        // EBS-32: the four tiers of the Figma ticket panel. GA has no `remaining`; its sales end
        // the day before the show. Gold ended on a fixed date.
        tiers: [
            ga(2500, {
                sortOrder: 2,
                salesEndAt: daysFromNow(1, "23:59"),
                // TODO(EBS-16): `summary` (the one-line list on the VIP page) is a guess until the
                // backend exists.
                summary: ["Festival grounds", "All stages", "Food village"],
            }),
            vip(12500, {
                name: "VIP standing",
                sortOrder: 1,
                remaining: 38,
                summary: [
                    "Front pit",
                    "Gate 1",
                    "VIP bar and restrooms",
                    "Soundcheck",
                    "Merch pack",
                ],
                description:
                    "Standing room at the front pit, with your own gate and the VIP bar. Soundcheck included.",
                benefits: [
                    "Front pit standing",
                    "Gate 1 entry and VIP tent",
                    "VIP bar and restrooms (drinks paid)",
                    "Soundcheck at 14:00 (no photos)",
                    "Merch pack: shirt and lanyard",
                ],
            }),
            {
                id: "gold",
                name: "Gold",
                type: "ga",
                sortOrder: 3,
                price: 7800,
                soldOut: true,
                summary: ["Raised section", "Own bars"],
                salesEndAt: "2026-03-02T23:59:00+08:00",
            },
            {
                id: "skybox",
                name: "Skybox",
                type: "vip",
                sortOrder: 4,
                price: null,
                soldOut: false,
                // The server sends the Skybox as vip: true, onRequest: true, price: null.
                vip: true,
                onRequest: true,
                description:
                    "Private box with a host, your own bar and restroom, and parking for two cars. 18 and up. Priced on request.",
                photoId: "skybox",
                // TODO(EBS-17): maxParty, benefits, boxesLeft and boxesTotal are guesses until
                // the backend exists.
                // The server caps an order at 6, so the Skybox party is 6 too.
                maxParty: 6,
                benefits: [
                    "Private box for up to 6",
                    "Host service and own bar",
                    "Private restroom",
                    "Parking for 2 cars",
                ],
                boxesLeft: 2,
                boxesTotal: 6,
                // TODO(EBS-43): the entry note is a guess until the API has it.
                entryNote: "18+ · Valid ID for every guest",
            },
        ],
    },
    {
        id: "2",
        title: "BINI",
        acts: ["BINI"],
        venue: "Philippine Arena, Bulacan",
        city: "Bulacan",
        category: "P-Pop",
        startsAt: daysFromNow(3, "18:00"),
        doorsAt: daysFromNow(3, "16:30"),
        photoId: "bini",
        status: "scheduled",
        soldOut: false,
        pick: false,
        description:
            "BINI take over the Main Stage for one night: the full Biniverse setlist, a live band and a closing run of the fan-voted favourites.",
        guestsNote: "",
        ageLimit: "All ages",
        venueAddress: MAIN_STAGE_ADDRESS,
        goodToKnow: STANDARD_FACTS,
        faq: STANDARD_FAQ,
        tiers: [
            ga(3500, { remaining: 400, salesEndAt: daysFromNow(2, "23:00") }),
            // Sales open tomorrow: shown with its date, cannot be picked yet.
            vip(5500, { remaining: 30, salesStartAt: daysFromNow(1, "10:00") }),
        ],
    },
    {
        id: "3",
        title: "Ben&Ben",
        acts: ["Ben&Ben", "Moira Dela Torre"],
        venue: "Smart Araneta Coliseum, Quezon City",
        city: "Quezon City",
        category: "OPM",
        startsAt: daysFromNow(3, "19:00"),
        doorsAt: daysFromNow(3, "17:30"),
        photoId: "ben-and-ben",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [
            ga(1800, { sortOrder: 1 }),
            vip(4800, { sortOrder: 2 }),
            // An early-bird tier whose sales are over: shows the end date, cannot be picked.
            {
                id: "early-bird",
                name: "Early bird",
                type: "ga",
                sortOrder: 3,
                price: 2200,
                soldOut: false,
                remaining: 100,
                salesEndAt: daysFromNow(-5, "23:00"),
            },
        ],
    },
    {
        id: "4",
        title: "Comedy Manila: Open Late",
        acts: ["Jo Koy Jr.", "Ryan Rems"],
        venue: "Hollow Hall · Lounge, Makati",
        city: "Makati",
        category: "Comedy",
        startsAt: daysFromNow(0, "21:00"),
        doorsAt: daysFromNow(0, "20:00"),
        photoId: "comedy",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(650)],
    },
    {
        id: "5",
        title: "Hollow Sessions 04",
        acts: ["Lola Amour", "Dilaw"],
        venue: "The Basement, Makati",
        city: "Makati",
        category: "Bands",
        startsAt: daysFromNow(0, "22:00"),
        doorsAt: daysFromNow(0, "21:00"),
        photoId: "band",
        status: "scheduled",
        soldOut: false,
        pick: false,
        // Figma shows this one as FREE. No event is free: the server has no zero-price tier, so it
        // keeps its paid tier (EBS-90).
        tiers: [ga(450)],
    },
    {
        id: "6",
        title: "IV of Spades",
        acts: ["IV of Spades", "Cebu Sunrise"],
        venue: "SM Mall of Asia Arena, Pasay",
        city: "Pasay",
        category: "Bands",
        startsAt: daysFromNow(1, "20:00"),
        doorsAt: daysFromNow(1, "18:30"),
        photoId: "iv-of-spades",
        status: "scheduled",
        soldOut: false,
        pick: false,
        // Few left: the cheapest open tier has 40 tickets left (FEW LEFT · ₱2,200 on the card).
        tiers: [ga(2200, { remaining: 40 }), vip(3800)],
    },
    {
        id: "7",
        title: "SB19 · Wakas at Simula",
        acts: ["SB19", "Gloc-9"],
        venue: "SMDC Festival Grounds, Parañaque",
        city: "Parañaque",
        category: "P-Pop",
        startsAt: daysFromNow(2, "18:00"),
        doorsAt: daysFromNow(2, "15:00"),
        photoId: "sb19-crimzone",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(2500), vip(6500)],
    },
    {
        id: "8",
        title: "Hollow Sessions 05",
        acts: ["Munimuni", "Reality Club"],
        venue: "The Basement",
        // TODO(EBS-29): `admission` is a guess until the API exists.
        admission: "Standing",
        city: "Manila",
        category: "Bands",
        startsAt: daysFromNow(10, "20:00"),
        doorsAt: daysFromNow(10, "19:00"),
        photoId: "after",
        status: "scheduled",
        soldOut: false,
        pick: false,
        // TODO(EBS-27): Figma shows 800 with FEW LEFT; `remaining: 30` is a guess until the API sends it.
        tiers: [ga(800, { remaining: 30 })],
    },
    {
        id: "9",
        title: "Manila Music Fest",
        acts: ["Moonstar88", "Juan Karlos"],
        venue: "BGC, Taguig",
        city: "Taguig",
        category: "Festivals",
        startsAt: daysFromNow(6, "14:00"),
        doorsAt: daysFromNow(6, "12:00"),
        photoId: "crowd",
        status: "cancelled",
        soldOut: false,
        pick: false,
        description: "This festival day was cancelled. We will announce a new date soon.",
        ageLimit: "All ages",
        tiers: [ga(2200)],
    },
    {
        // EBS-48: the cancelled row of Home "Later this month" (Figma 61-1820 / 62-1734). It sits
        // 9 days out; the This week copy above (id 9) stays for the Events list.
        id: "21",
        title: "Manila Music Fest",
        acts: ["Moonstar88", "Juan Karlos"],
        venue: "BGC, Taguig",
        city: "Taguig",
        category: "Festivals",
        startsAt: daysFromNow(9, "14:00"),
        doorsAt: daysFromNow(9, "12:00"),
        photoId: "crowd",
        status: "cancelled",
        soldOut: false,
        pick: false,
        description: "This festival day was cancelled. We will announce a new date soon.",
        ageLimit: "All ages",
        tiers: [ga(2200)],
    },
    {
        id: "10",
        title: "Comedy Manila: Big Room",
        acts: ["Michael V", "Pooh"],
        venue: "Main Hall",
        admission: "Seated",
        city: "Quezon City",
        category: "Comedy",
        startsAt: daysFromNow(14, "19:30"),
        doorsAt: daysFromNow(14, "18:30"),
        photoId: "comedy",
        status: "scheduled",
        soldOut: true,
        pick: false,
        description:
            "Two of the funniest people in Manila share one big room. Every ticket for this night is gone.",
        ageLimit: "18 and up",
        faq: [
            {
                q: "Will more tickets be released?",
                a: "Returned tickets go back on sale here without notice. Check again closer to the show.",
            },
        ],
        tiers: [ga(1200, { soldOut: true }), vip(2800, { soldOut: true })],
    },
    {
        id: "11",
        title: "Hollow Sessions 06",
        acts: ["Over October", "Calista"],
        venue: "The Basement, Manila",
        city: "Manila",
        category: "Bands",
        startsAt: daysFromNow(15, "20:00"),
        doorsAt: daysFromNow(15, "19:00"),
        photoId: "band",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(300)],
    },
    {
        id: "12",
        title: "OPM Nights",
        acts: ["Zack Tabudlo", "Over October"],
        venue: MAIN_STAGE,
        city: "Quezon City",
        category: "OPM",
        startsAt: daysFromNow(20, "19:00"),
        doorsAt: daysFromNow(20, "17:30"),
        photoId: "vip-pit",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(1400), vip(3600)],
    },
    {
        id: "13",
        title: "Parokya Reunion",
        acts: ["Parokya ni Edgar", "Mayonnaise"],
        venue: "The Basement, Manila",
        city: "Manila",
        category: "Bands",
        startsAt: daysFromNow(21, "20:00"),
        doorsAt: daysFromNow(21, "19:00"),
        photoId: "band",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(900)],
    },
    {
        id: "14",
        title: "Cebu Sunrise Live",
        acts: ["Cebu Sunrise", "Dilaw"],
        venue: "Lounge, Makati",
        city: "Makati",
        category: "Bands",
        startsAt: daysFromNow(22, "21:00"),
        doorsAt: daysFromNow(22, "20:00"),
        photoId: "after",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(750)],
    },
    {
        id: "15",
        title: "Dilaw: Acoustic Night",
        acts: ["Dilaw", "Moira Dela Torre"],
        venue: "Main Hall, Quezon City",
        city: "Quezon City",
        category: "OPM",
        startsAt: daysFromNow(23, "19:00"),
        doorsAt: daysFromNow(23, "18:00"),
        photoId: "ben-and-ben",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(1100), vip(2600)],
    },
    {
        id: "16",
        title: "Stand-up Sundays",
        acts: ["Ryan Rems", "Jo Koy Jr."],
        venue: "Lounge, Makati",
        city: "Makati",
        category: "Comedy",
        startsAt: daysFromNow(25, "20:00"),
        doorsAt: daysFromNow(25, "19:00"),
        photoId: "comedy",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(500)],
    },
    {
        id: "17",
        title: "Pop Rush Festival",
        acts: ["BINI", "SB19", "KAIA"],
        venue: "BGC, Taguig",
        city: "Taguig",
        category: "P-Pop",
        startsAt: daysFromNow(16, "15:00"),
        doorsAt: daysFromNow(16, "13:00"),
        photoId: "crowd",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(2800), vip(7000)],
    },
    {
        id: "19",
        title: "Moira Dela Torre: Intimate",
        acts: ["Moira Dela Torre"],
        venue: "Main Hall, Quezon City",
        city: "Quezon City",
        category: "OPM",
        startsAt: daysFromNow(30, "19:30"),
        doorsAt: daysFromNow(30, "18:00"),
        photoId: "vip-pit",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(2400), vip(5200)],
    },
    {
        id: "20",
        title: "Hall of Asia Rock Night",
        acts: ["IV of Spades", "Urbandub"],
        venue: "Hall of Asia Arena, Pasay",
        city: "Pasay",
        category: "Bands",
        startsAt: daysFromNow(38, "19:00"),
        doorsAt: daysFromNow(38, "17:30"),
        photoId: "iv-of-spades",
        status: "scheduled",
        soldOut: false,
        pick: false,
        tiers: [ga(1600), vip(4000)],
    },
];
