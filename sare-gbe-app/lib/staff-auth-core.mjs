export const STAFF_ROLES = Object.freeze([
  "pricing_desk",
  "ops_agent",
  "finance",
  "admin",
]);

export function isStaffRole(role) {
  return typeof role === "string" && STAFF_ROLES.includes(role);
}
