import { describe, expect, it } from "vitest";
import { getMetaConnectionStatus } from "./metaConnection";

describe("Meta connection state", () => {
  it("treats a complete connection as connected without any per-user app secret", () => {
    expect(getMetaConnectionStatus({
      phoneNumberId: "phone-1",
      wabaId: "waba-1",
      encryptedAccessToken: "encrypted-business-token",
      registrationPending: false,
    })).toEqual({ metaConnected: true, metaRegistrationPending: false });
  });

  it("keeps a valid Embedded Signup connection pending until phone registration finishes", () => {
    expect(getMetaConnectionStatus({
      phoneNumberId: "phone-1",
      wabaId: "waba-1",
      encryptedAccessToken: "encrypted-business-token",
      registrationPending: true,
    })).toEqual({ metaConnected: false, metaRegistrationPending: true });
  });

  it("does not report a connection when its phone, WABA, or business token is missing", () => {
    expect(getMetaConnectionStatus({
      phoneNumberId: "phone-1",
      wabaId: "waba-1",
      encryptedAccessToken: null,
      registrationPending: true,
    })).toEqual({ metaConnected: false, metaRegistrationPending: false });
  });
});
