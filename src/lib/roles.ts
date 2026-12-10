// Roles and where each one lands after signing in. Safe for client and server.

export type Role = "customer" | "admin" | "employee";
export type Portal = "admin" | "helper";

// The role a staff portal is for (helpers are `employee` in the database)
export const PORTAL_ROLE: Record<Portal, Role> = { admin: "admin", helper: "employee" };

export function isStaff(role: unknown): role is "admin" | "employee" {
    return role === "admin" || role === "employee";
}

// Whether this signed-in user may use the customer pages: customers, and helpers who
// added a customer account by signing up. Never admins.
export function canBook(user: { role?: unknown; customerAccount?: unknown } | null | undefined): boolean {
    return !!user && user.role !== "admin" && user.customerAccount !== false;
}

// A signed-in user's home: the staff portals for staff, the customer dashboard otherwise
export function homeFor(role: unknown): string {
    if (role === "admin") return "/admin";
    if (role === "employee") return "/helper";
    return "/dashboard";
}
