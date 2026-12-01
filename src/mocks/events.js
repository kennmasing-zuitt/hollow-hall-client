// Mock events until the real API exists. Prices are all-in pesos (fees included).
// Dates are ISO strings in Manila time (+08:00).
export const mockEvents = [
    {
        id: "1",
        title: "SB19",
        venue: "Hollow Hall Main Stage",
        startsAt: "2027-04-17T20:00:00+08:00",
        photoId: "sb19-crimzone",
        tiers: [
            { id: "ga", name: "General admission", price: 2500 },
            { id: "vip", name: "VIP", price: 6500 },
        ],
    },
    {
        id: "2",
        title: "BINI",
        venue: "Hollow Hall Main Stage",
        startsAt: "2027-05-08T19:30:00+08:00",
        photoId: "bini",
        tiers: [
            { id: "ga", name: "General admission", price: 2000 },
            { id: "vip", name: "VIP", price: 5500 },
        ],
    },
    {
        id: "3",
        title: "Ben&Ben",
        venue: "Hollow Hall Main Stage",
        startsAt: "2027-06-12T20:00:00+08:00",
        photoId: "ben-and-ben",
        tiers: [
            { id: "ga", name: "General admission", price: 1800 },
            { id: "vip", name: "VIP", price: 4800 },
        ],
    },
];
