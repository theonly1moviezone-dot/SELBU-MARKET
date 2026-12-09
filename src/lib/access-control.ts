import "server-only";

import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export type AccessContext = {
  user: User;
  accountStatus: "active" | "suspended";
  staffRole: "agent" | "senior_agent" | "supervisor" | "support_admin" | null;
  isPlatformSuperAdmin: boolean;
  sellerStatus: string | null;
  buyerRoleActive: boolean;
  sellerRoleActive: boolean;
  roles: Array<"buyer" | "seller">;
  preferredMode: "buyer" | "seller" | "both" | null;
};

export async function getAccessContext(client?: SupabaseClient): Promise<AccessContext | null> {
  const supabase = client ?? await createSupabaseServerClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) return null;

  const [statusResult, staffResult, accountResult, adminResult] = await Promise.all([
    supabase.rpc("platform_my_account_status_v1"),
    supabase
      .from("support_staff_memberships")
      .select("role,is_active")
      .eq("user_id", authData.user.id)
      .maybeSingle(),
    supabase.rpc("account_my_access_v1"),
    supabase.rpc("platform_is_current_user_super_admin_v1"),
  ]);

  // Fail closed when the security migration has not been applied or a role
  // source cannot be read. Never fall back to user-editable metadata.
  if (statusResult.error || staffResult.error || accountResult.error || adminResult.error || !accountResult.data) {
    throw new Error("ACCESS_CONTROL_NOT_READY");
  }

  const rawStatus = statusResult.data;
  if (rawStatus !== "active" && rawStatus !== "suspended") {
    throw new Error("INVALID_ACCOUNT_ACCESS_STATUS");
  }

  const staffRole =
    staffResult.data?.is_active &&
    ["agent", "senior_agent", "supervisor", "support_admin"].includes(
      staffResult.data.role
    )
      ? (staffResult.data.role as AccessContext["staffRole"])
      : null;

  const accountData = accountResult.data as {
    roles?: unknown;
    active_mode?: unknown;
    seller_status?: unknown;
  };
  const roles = Array.isArray(accountData.roles)
    ? accountData.roles.filter((role): role is "buyer" | "seller" => role === "buyer" || role === "seller")
    : [];
  const buyerRoleActive = roles.includes("buyer");
  const sellerRoleActive = roles.includes("seller");
  const activeMode = accountData.active_mode === "buyer" || accountData.active_mode === "seller"
    ? accountData.active_mode
    : null;
  const preferredMode: AccessContext["preferredMode"] =
    buyerRoleActive && sellerRoleActive
      ? activeMode ?? "both"
      : sellerRoleActive
        ? "seller"
        : buyerRoleActive
          ? "buyer"
          : null;

  return {
    user: authData.user,
    accountStatus: rawStatus,
    staffRole,
    isPlatformSuperAdmin: adminResult.data === true,
    sellerStatus: typeof accountData.seller_status === "string" ? accountData.seller_status : null,
    buyerRoleActive,
    sellerRoleActive,
    roles,
    preferredMode,
  };
}

export async function requireSignedInUser() {
  let context: AccessContext | null;

  try {
    context = await getAccessContext();
  } catch {
    redirect("/login?error=access_control_unavailable");
  }

  if (!context) redirect("/login");
  if (context.accountStatus === "suspended") redirect("/account-suspended");

  return context;
}

export async function requireBuyerRole() {
  const context = await requireSignedInUser();
  if (!context.buyerRoleActive) redirect("/become-buyer");
  return context;
}

export async function requireApprovedSeller() {
  const context = await requireSignedInUser();

  if (context.sellerStatus !== "approved" || !context.sellerRoleActive) {
    redirect(
      context.sellerStatus
        ? "/sell?application=pending"
        : "/sell?application=required"
    );
  }

  return context;
}

export async function requireCustomerCareStaff() {
  const context = await requireSignedInUser();

  if (!context.staffRole) redirect("/customer-care/login");

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.aal !== "aal2") {
    redirect("/customer-care/mfa-setup");
  }

  return context;
}

export async function requirePlatformSuperAdmin() {
  const context = await requireSignedInUser();
  if (!context.isPlatformSuperAdmin) redirect("/account");
  return context;
}

export async function getPostLoginDestination() {
  const context = await getAccessContext();

  if (!context) return "/login";
  if (context.accountStatus === "suspended") return "/account-suspended";

  if (context.isPlatformSuperAdmin) return "/admin";

  if (context.staffRole) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    return data?.claims?.aal === "aal2"
      ? "/customer-care/dashboard"
      : "/customer-care/mfa-setup";
  }

  if (context.preferredMode === "both") return "/auth/choose-mode";
  if (context.preferredMode === "seller" && context.sellerRoleActive && context.sellerStatus === "approved") {
    return "/seller";
  }
  if (context.preferredMode === "seller" && context.sellerStatus !== "approved") {
    return context.sellerStatus ? "/sell?application=pending" : "/sell?application=required";
  }
  if (context.buyerRoleActive) return "/account";
  if (context.sellerRoleActive && context.sellerStatus === "approved") return "/seller";
  if (context.sellerStatus) return "/sell?application=pending";
  return "/sell?application=required";
}
