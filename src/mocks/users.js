// Mock accounts until the real API exists (EBS-3 / EBS-8 / EBS-9).
// The password is only used by the mock adapter and is never sent back to the client.
export const MOCK_PASSWORD = "demo1234";

export const mockUsers = [
    {
        id: "u_001",
        name: "Kenneth Masing",
        firstName: "Kenneth",
        lastName: "Masing",
        email: "kenneth@example.com",
        mobile: "+63 917 555 0142",
        city: "Makati City",
        createdAt: "2026-11-04T10:00:00+08:00",
        role: "customer",
        password: MOCK_PASSWORD,
    },
    {
        id: "u_002",
        name: "Hollow Hall Admin",
        firstName: "Hollow Hall",
        lastName: "Admin",
        email: "admin@example.com",
        mobile: "",
        city: "",
        createdAt: "2026-11-01T09:00:00+08:00",
        role: "admin",
        password: MOCK_PASSWORD,
    },
];

// The shape the API returns for a user: no password.
export function toPublicUser({ id, name, email, role }) {
    return { id, name, email, role };
}

// GET /auth/me also sends createdAt (hollow-hall-server me.dto.ts).
export function toMeUser({ id, name, email, role, createdAt }) {
    return { id, name, email, role, createdAt };
}
