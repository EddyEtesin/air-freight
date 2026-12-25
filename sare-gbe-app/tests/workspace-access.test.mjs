import test from "node:test";
import assert from "node:assert/strict";
import {
  canAccessCustomerWorkspace,
  canAccessOperationsWorkspace,
  canAccessOperationsPath,
  getWorkspaceHome,
} from "../lib/workspace-access.mjs";

test("shipper accounts enter the customer workspace only", () => {
  assert.equal(canAccessCustomerWorkspace("shipper"), true);
  assert.equal(canAccessOperationsWorkspace("shipper"), false);
  assert.equal(getWorkspaceHome("shipper"), "/dashboard");
});

test("pricing desk can open the pricing desk but not other staff desks", () => {
  assert.equal(canAccessOperationsPath("pricing_desk", "/ops"), true);
  assert.equal(canAccessOperationsPath("pricing_desk", "/ops/rfqs"), true);
  assert.equal(canAccessOperationsPath("pricing_desk", "/ops/tariffs"), true);
  assert.equal(canAccessOperationsPath("pricing_desk", "/ops/payments"), false);
  assert.equal(canAccessOperationsPath("pricing_desk", "/ops/dispatch"), false);
});

test("finance can open only finance operations", () => {
  assert.equal(canAccessOperationsPath("finance", "/ops/payments"), true);
  assert.equal(canAccessOperationsPath("finance", "/ops/rfqs"), false);
  assert.equal(canAccessOperationsPath("finance", "/ops/verification"), false);
  assert.equal(canAccessOperationsPath("finance", "/ops/tariffs"), false);
});

test("operations agents can open dispatch only", () => {
  assert.equal(canAccessOperationsPath("ops_agent", "/ops/dispatch"), true);
  assert.equal(canAccessOperationsPath("ops_agent", "/ops/verification"), true);
  assert.equal(canAccessOperationsPath("ops_agent", "/ops/rfqs"), false);
});

test("admins can access all staff areas but not customer workspace", () => {
  assert.equal(canAccessCustomerWorkspace("admin"), false);
  assert.equal(canAccessOperationsPath("admin", "/ops/rfqs"), true);
  assert.equal(canAccessOperationsPath("admin", "/ops/payments"), true);
  assert.equal(canAccessOperationsPath("admin", "/ops/dispatch"), true);
  assert.equal(canAccessOperationsPath("admin", "/ops/verification"), true);
  assert.equal(canAccessOperationsPath("admin", "/ops/audit"), true);
  assert.equal(canAccessOperationsPath("admin", "/ops/tariffs"), true);
  assert.equal(getWorkspaceHome("admin"), "/ops");
});

test("unknown roles have no workspace", () => {
  assert.equal(canAccessCustomerWorkspace("unknown"), false);
  assert.equal(canAccessOperationsWorkspace("unknown"), false);
  assert.equal(canAccessOperationsPath("unknown", "/ops"), false);
  assert.equal(getWorkspaceHome("unknown"), "/login");
});
