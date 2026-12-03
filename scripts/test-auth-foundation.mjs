import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/^\//, "").replaceAll("/", "\\");
const read = (file) => fs.readFileSync(`${root}${file}`, "utf8");

const validation = read("lib\\auth-validation.ts");
assert.match(read("lib\\auth.ts"), /auth\.getUser\(\)/);
assert.match(validation, /Password must contain at least 8 characters/);
assert.match(read("app\\api\\auth\\me\\route.ts"), /status: 401/);
assert.match(read("middleware.ts"), /supabase\.auth\.getUser\(\)/);
assert.match(read("supabase\\migrations\\003_profiles.sql"), /references auth\.users\(id\) on delete cascade/);
assert.doesNotMatch(read("lib\\supabase\\browser.ts"), /SERVICE_ROLE/);
console.log("auth-foundation checks passed");