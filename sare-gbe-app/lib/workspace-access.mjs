export const STAFF_ROLES = Object.freeze([
  "pricing_desk",
  "ops_agent",
  "finance",
  "admin",
]);

const OPERATIONS_ACCESS = Object.freeze({
  "/ops/rfqs": ["pricing_desk", "admin"],
  "/ops/tariffs": ["pricing_desk", "admin"],
  "/ops/payments": ["finance", "admin"],
  "/ops/verification": ["ops_agent", "admin"],
  "/ops/dispatch": ["ops_agent", "admin"],
  "/ops/audit": ["admin"],
  "/ops": STAFF_ROLES,
});

export function canAccessCustomerWorkspace(role) {
  return role === "shipper";
}

export function canAccessOperationsWorkspace(role) {
  return STAFF_ROLES.includes(role);
}

export function canAccessOperationsPath(role, pathname) {
  const path = Object.keys(OPERATIONS_ACCESS)
    .filter((base) => pathname === base || pathname.startsWith(base + "/"))
    .sort((a, b) => b.length - a.length)[0];

  if (!path) return false;
  return OPERATIONS_ACCESS[path].includes(role);
}

export function getWorkspaceHome(role) {
  if (canAccessCustomerWorkspace(role)) return "/dashboard";
  if (canAccessOperationsWorkspace(role)) return "/ops";
  return "/login";
}
