export type MetaConnectionStateInput = {
  phoneNumberId?: string | null;
  wabaId?: string | null;
  encryptedAccessToken?: string | null;
  registrationPending?: boolean | null;
};

export function getMetaConnectionStatus(input: MetaConnectionStateInput) {
  const hasConnection = Boolean(input.phoneNumberId && input.wabaId && input.encryptedAccessToken);
  const metaRegistrationPending = hasConnection && input.registrationPending === true;
  return {
    metaConnected: hasConnection && !metaRegistrationPending,
    metaRegistrationPending,
  };
}
