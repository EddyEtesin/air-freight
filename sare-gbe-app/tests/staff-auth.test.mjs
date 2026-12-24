import test from "node:test";
import assert from "node:assert/strict";
import { isStaffRole } from "../lib/staff-auth-core.mjs";

test("recognises only the four configured staff roles", () => {
  for (const role of ["pricing_desk", "ops_agent", "finance", "admin"]) {
    assert.equal(isStaffRole(role), true);
  }
});

test("does not treat customer or unknown roles as staff", () => {
  for (const role of ["shipper", "customer", "guest", "", null, undefined]) {
    assert.equal(isStaffRole(role), false);
  }
});
