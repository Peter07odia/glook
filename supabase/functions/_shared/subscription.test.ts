import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { consumeTryOnCredit } from "./subscription.ts";

// Mock supabase client: no usage row found.
function clientWithNoRow() {
  return {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        lte() { return this; },
        gt() { return this; },
        maybeSingle() { return Promise.resolve({ data: null, error: null }); },
        update() { return { eq: () => Promise.resolve({ error: null }) }; },
      };
    },
  };
}

Deno.test("no usage row in production throws NO_USAGE_BALANCE (not unlimited)", async () => {
  Deno.env.delete("ALLOW_TEST_CREDIT_FALLBACK");
  await assertRejects(
    () => consumeTryOnCredit(clientWithNoRow() as any, "user-123"),
    Error,
    "NO_USAGE_BALANCE",
  );
});

Deno.test("no usage row with test flag returns generous allowance", async () => {
  Deno.env.set("ALLOW_TEST_CREDIT_FALLBACK", "true");
  const res = await consumeTryOnCredit(clientWithNoRow() as any, "user-123");
  assertEquals(res.remainingCredits, 999_999);
  Deno.env.delete("ALLOW_TEST_CREDIT_FALLBACK");
});
