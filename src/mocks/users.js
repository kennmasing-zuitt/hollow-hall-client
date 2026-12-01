// Mock accounts until the real API exists (EBS-3 / EBS-8).
// The password is only used by the mock adapter and is never sent back to the client.
export const MOCK_PASSWORD = "demo1234";

export const mockUsers = [
    {
        id: "u_001",
        name: "Ana Reyes",
        email: "ana.reyes@example.com",
        role: "customer",
        password: MOCK_PASSWORD,
    },
    {
        id: "u_002",
        name: "Hollow Hall Admin",
        email: "admin@example.com",
        role: "admin",
        password: MOCK_PASSWORD,
    },
];

// The shape the API returns for a user: no password.
export function toPublicUser({ id, name, email, role }) {
    return { id, name, email, role };
}
