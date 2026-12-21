import { describe, expect, it } from "vitest";
import { isMetaFacebookOrigin, parseMetaSignupSession } from "./metaEmbeddedSignup";

describe("Meta Embedded Signup v5", () => {
  it("extracts the selected phone and messaging account", () => {
    expect(parseMetaSignupSession({ phone_number_id: "12345", messaging_account_ids: ["67890"], is_on_biz_app: true })).toEqual({ phoneNumberId: "12345", wabaId: "67890" });
  });

  it("rejects malformed or missing asset IDs", () => {
    expect(parseMetaSignupSession({ phone_number_id: "123", messaging_account_ids: ["bad-id"] })).toBeNull();
    expect(parseMetaSignupSession(null)).toBeNull();
  });

  it("accepts Facebook subdomains but rejects lookalike hosts", () => {
    expect(isMetaFacebookOrigin("https://www.facebook.com")).toBe(true);
    expect(isMetaFacebookOrigin("https://evilfacebook.com")).toBe(false);
    expect(isMetaFacebookOrigin("not a URL")).toBe(false);
  });
});
