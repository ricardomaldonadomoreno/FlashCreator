import { createContext, useContext } from "react";

export type SettingsResponse = { configured: boolean; secureStorageReady: boolean; metaConnected: boolean; metaRegistrationPending: boolean; openRouterConnected: boolean; openRouterModel: string; assistantInstructions: string };

export type SettingsContextValue = {
  settings: SettingsResponse;
  loading: boolean;
  loadError: string;
  locked: boolean;
  refreshSettings: () => Promise<void>;
};

export const emptySettings: SettingsResponse = { configured: false, secureStorageReady: false, metaConnected: false, metaRegistrationPending: false, openRouterConnected: false, openRouterModel: "", assistantInstructions: "" };

export const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error("useSettings debe utilizarse dentro de SettingsLayout.");
  return value;
}
