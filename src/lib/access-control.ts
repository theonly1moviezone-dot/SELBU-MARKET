import "server-only";

import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export type AccessContext = {
  user: User;
  accountStatus: "active" | "suspended";
  isSuperAdmin: boolean;
  staffRole: "agent" | "senior_agent" | "supervisor" | "support_admin" | null;
  sellerStatus: string | null;
  preferredMode: "buyer" | "seller" | "both" | null;
};

export async function getAccessContext(): Promise<AccessContext | null> {
  const supabase = await createSupabaseServerClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) return null;

  // Resolve the two authoritative platform-level checks first. A Super Admin
  // must not be blocked by unrelated seller/staff profile lookups.
  const [statusResult, adminResult] = await Promise.all([
    supabase.rpc("platform_my_account_status_v1"),
    supabase.rpc("platform_is_current_user_super_admin_v1"),
  ]);

  if (statusResult.error || adminResult.error) {
    throw new Error("ACCESS_CONTROL_NOT_READY");
  }

  const rawStatus = statusResult.data;
  if (rawStatus !== "active" && rawStatus !== "suspended") {
    throw new Error("INVALID_ACCOUNT_ACCESS_STATUS");
  }

  const isSuperAdmin = adminResult.data === true;

  const [staffResult, sellerResult] = await Promise.all([
    supabase
      .from("support_staff_memberships")
      .select("role,is_active")
      .eq("user_id", authData.user.id)
      .maybeSingle(),
    supabase
      .from("seller_applications")
      .select("status")
      .eq("user_id", authData.user.id)
      .maybeSingle(),
  ]);

  // For ordinary accounts these records are needed to resolve their
  // destination, so keep the existing fail-closed behavior. Super Admin
  // authorization comes from the protected database RPC, not either lookup.
  if (!isSuperAdmin && (staffResult.error || sellerResult.error)) {
    throw new Error("ACCESS_CONTROL_NOT_READY");
  }

  const staffRole =
    !staffResult.error &&
    staffResult.data?.is_active &&
    ["agent", "senior_agent", "supervisor", "support_admin"].includes(
      staffResult.data.role
    )
      ? (staffResult.data.role as AccessContext["staffRole"])
      : null;

  const preferredMode = authData.user.user_metadata?.account_type;
  const safePreferredMode =
    preferredMode === "buyer" ||
    preferredMode === "seller" ||
    preferredMode === "both"
      ? preferredMode
      : null;

  return {
    user: authData.user,
    accountStatus: rawStatus,
    isSuperAdmin,
    staffRole,
    sellerStatus: sellerResult.error ? null : sellerResult.data?.status ?? null,
    preferredMode: safePreferredMode,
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

export async function requireApprovedSeller() {
  const context = await requireSignedInUser();

  // Super Admin may open the seller dashboard for platform oversight.
  // This is only a page-entry exception: seller APIs, ownership checks,
  // and Supabase RLS policies remain unchanged.
  if (context.isSuperAdmin) return context;

  if (context.sellerStatus !== "approved") {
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

  // Customer Care remains a separate staff workflow protected by MFA.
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

  if (!context.isSuperAdmin) redirect("/account");

  return context;
}

export async function getPostLoginDestination() {
  const context = await getAccessContext();

  if (!context) return "/login";
  if (context.accountStatus === "suspended") return "/account-suspended";

  // Always send the verified platform owner into the admin workspace first,
  // regardless of buyer/seller metadata or Customer Care membership.
  if (context.isSuperAdmin) return "/admin/products";

  if (context.staffRole) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    return data?.claims?.aal === "aal2"
      ? "/customer-care/dashboard"
      : "/customer-care/mfa-setup";
  }

  if (context.preferredMode === "both") return "/auth/choose-mode";
  if (context.preferredMode === "seller" && context.sellerStatus === "approved") {
    return "/seller";
  }
  if (context.preferredMode === "seller" && context.sellerStatus !== null) {
    return "/sell?application=pending";
  }

  return "/account";
}
