import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { NAME_RE, hashPassword, verifyPassword } from "@/lib/arcade-auth.server";

describe("arcade accounts", () => {
  it("accepts the right password and rejects a wrong one", () => {
    const h = hashPassword("pass1");
    expect(verifyPassword("pass1", h)).toBe(true);
    expect(verifyPassword("pass2", h)).toBe(false);
  });
  it("player names are 3-16 letters, numbers or underscores", () => {
    expect(NAME_RE.test("zzzk")).toBe(true);
    expect(NAME_RE.test("ab")).toBe(false);
    expect(NAME_RE.test("bad name")).toBe(false);
  });
});
