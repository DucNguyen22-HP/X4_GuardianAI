import assert from "node:assert/strict";
import { canReadAsGuardian, canReadOwnedResource } from "../lib/authz-policy.ts";

assert.equal(canReadOwnedResource("user-a", "user-a"), true);
assert.equal(canReadOwnedResource("user-a", "user-b"), false);
assert.equal(canReadOwnedResource("user-a", null), false);
const links = [{ guardian_auth_user_id: "guardian", protected_auth_user_id: "user-a" }];
assert.equal(canReadAsGuardian("guardian", "user-a", links), true);
assert.equal(canReadAsGuardian("guardian", "user-b", links), false);
assert.equal(canReadAsGuardian("user-a", "user-a", links), false);
assert.equal(canReadAsGuardian("guardian", "user-a", []), false);
console.log("authz policy checks passed");