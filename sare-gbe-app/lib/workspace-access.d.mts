export type AppRole = "shipper" | "pricing_desk" | "ops_agent" | "finance" | "admin";

export const STAFF_ROLES: readonly AppRole[];

export function canAccessCustomerWorkspace(role: string | null | undefined): role is "shipper";
export function canAccessOperationsWorkspace(role: string | null | undefined): boolean;
export function canAccessOperationsPath(role: string | null | undefined, pathname: string): boolean;
export function getWorkspaceHome(role: string | null | undefined): "/dashboard" | "/ops" | "/login";
