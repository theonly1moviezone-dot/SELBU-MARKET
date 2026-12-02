import { supabase } from "@/lib/supabase";

export type AuthProviderSettings = {
  email_enabled: boolean;
  google_enabled: boolean;
  apple_enabled: boolean;
  phone_enabled: boolean;
};

export const DEFAULT_AUTH_PROVIDER_SETTINGS: AuthProviderSettings = {
  email_enabled: true,
  google_enabled: true,
  apple_enabled: false,
  phone_enabled: false,
};

export async function getAuthProviderSettings(): Promise<AuthProviderSettings> {
  const { data, error } = await supabase
    .from("auth_provider_settings")
    .select(
      "email_enabled, google_enabled, apple_enabled, phone_enabled"
    )
    .eq("id", true)
    .single();

  if (error || !data) {
    console.error("Unable to load authentication settings:", error);

    return DEFAULT_AUTH_PROVIDER_SETTINGS;
  }

  return data;
}