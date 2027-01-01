import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-paystack-signature",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

export function createServiceClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function getPaystackSecretKey(): string {
  const key = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!key || !key.trim()) {
    throw new Error("Missing PAYSTACK_SECRET_KEY secret in Supabase Edge Functions.");
  }
  return key.trim();
}

export function generateReferenceCode(): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `BMS-${suffix}`;
}

export function sanitizeCallbackUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function formatGhs(amountMinor: number): string {
  const ghs = amountMinor / 100;
  return Number.isInteger(ghs) ? `GHS ${ghs}` : `GHS ${ghs.toFixed(2)}`;
}

export function normalizePhoneDigits(raw: string): string {
  const digits = (raw || "").replace(/[^0-9]/g, "");
  if (!digits) return "";

  // +2330XXXXXXXXX or 2330XXXXXXXXX -> 233XXXXXXXXX
  if (digits.length === 13 && digits.startsWith("2330")) {
    return "233" + digits.slice(4);
  }
  // 0XXXXXXXXX -> 233XXXXXXXXX
  if (digits.length === 10 && digits.startsWith("0")) {
    return "233" + digits.slice(1);
  }
  // 233XXXXXXXXX
  if (digits.length === 12 && digits.startsWith("233")) {
    return digits;
  }
  // 9-digit Ghana number without leading 0
  if (digits.length === 9 && (digits.startsWith("2") || digits.startsWith("5"))) {
    return "233" + digits;
  }
  // Other valid international lengths
  if (digits.length >= 9 && digits.length <= 15) {
    return digits;
  }
  return "";
}

export function pathwayMatches(userPathwayId: string, targetPathwayId: string): boolean {
  const user = (userPathwayId || "").trim().toLowerCase();
  const target = (targetPathwayId || "").trim().toLowerCase();

  if (!target) return true;
  if (!user) return false;

  if (
    user === "all-pathways" ||
    user === "all" ||
    user === "all_access" ||
    user === "all-access"
  ) {
    return true;
  }

  if (user === target) return true;

  const groups = [
    ["uk-plab", "uk-residency"],
    ["us-residency", "usmle"],
    [
      "australia-residency",
      "amc",
      "australia",
      "amc-pathway",
      "australia-pathway",
      "australian-medical",
    ],
    [
      "canada-residency",
      "carms",
      "canada",
      "mccqe",
      "canada-pathway",
      "canadian-medical",
    ],
    [
      "uk-postgraduate",
      "postgraduate",
      "international-postgraduate",
      "uk-pg",
      "other-international",
    ],
  ];

  return groups.some((group) => group.includes(user) && group.includes(target));
}

export async function getAuthoritativePriceGhs(
  supabase: SupabaseClient,
  tier: "single" | "all",
): Promise<{ amountGhs: number; amountMinor: number }> {
  const settingKey = tier === "all" ? "all_access_price_ghs" : "single_price_ghs";
  const displayKey = tier === "all" ? "all_access_price" : "subscription_price";
  const fallbackGhs = tier === "all" ? 550 : 350;

  const { data } = await supabase
    .from("bms_settings")
    .select("value")
    .eq("key", settingKey)
    .maybeSingle();

  let parsed = data?.value ? Number(String(data.value).replace(/[^0-9.]/g, "")) : NaN;

  if (!Number.isFinite(parsed) || parsed <= 0) {
    const { data: displayRow } = await supabase
      .from("bms_settings")
      .select("value")
      .eq("key", displayKey)
      .maybeSingle();
    const match = displayRow?.value
      ? String(displayRow.value).match(/GHS\s*([0-9]+(?:\.[0-9]+)?)/i)
      : null;
    if (match && match[1]) {
      parsed = Number(match[1]);
    }
  }

  const amountGhs = Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackGhs;
  return {
    amountGhs,
    amountMinor: Math.round(amountGhs * 100),
  };
}

export interface PaystackVerifyResult {
  success: boolean;
  status: "approved" | "pending" | "failed" | "not_found" | "mismatch";
  subscription?: Record<string, unknown>;
  error?: string;
}

export async function verifyAndApprovePaystackTransaction(
  supabase: SupabaseClient,
  secretKey: string,
  reference: string,
  deviceId?: string | null,
  deviceName?: string | null,
): Promise<PaystackVerifyResult> {
  const cleanRef = reference.trim();
  if (!cleanRef || !/^[A-Za-z0-9_-]{3,80}$/.test(cleanRef)) {
    return { success: false, status: "not_found", error: "Invalid payment reference." };
  }

  // 1. Find subscription row using safe parameterized .eq() lookups
  let { data: sub, error: findError } = await supabase
    .from("pathway_subscriptions")
    .select("*")
    .eq("paystack_reference", cleanRef)
    .maybeSingle();

  if (!findError && !sub) {
    const fallbackRes = await supabase
      .from("pathway_subscriptions")
      .select("*")
      .eq("reference_code", cleanRef.toUpperCase())
      .maybeSingle();
    sub = fallbackRes.data;
    findError = fallbackRes.error;
  }

  if (findError || !sub) {
    return {
      success: false,
      status: "not_found",
      error: "No subscription record matches this payment reference.",
    };
  }

  // Helper to return a consistent public subscription shape
  const serializeSub = (row: Record<string, unknown>) => ({
    id: row.id,
    created_at: row.created_at,
    reference_code: row.reference_code,
    full_name: row.full_name,
    email: row.email,
    phone_whatsapp: row.phone_whatsapp,
    pathway_id: row.pathway_id,
    status: row.status,
    amount_paid: row.amount_paid,
    amount_minor: row.amount_minor,
    currency: row.currency,
    payment_provider: row.payment_provider,
    paystack_reference: row.paystack_reference,
    payment_channel: row.payment_channel,
    paid_at: row.paid_at,
    approved_at: row.approved_at,
    bound_device_id: row.bound_device_id,
    last_device_name: row.last_device_name,
    last_accessed_at: row.last_accessed_at,
  });

  // Already approved — optionally bind device if webhook approved before callback arrived
  if (sub.status === "approved") {
    let currentSub = sub as Record<string, unknown>;
    if (!sub.bound_device_id && deviceId && deviceId.trim()) {
      const { data: bindingRow } = await supabase
        .from("bms_settings")
        .select("value")
        .eq("key", "enable_device_binding")
        .maybeSingle();

      if (String(bindingRow?.value ?? "false").toLowerCase() === "true") {
        const nowIso = new Date().toISOString();
        const { data: boundSub } = await supabase
          .from("pathway_subscriptions")
          .update({
            bound_device_id: deviceId.trim(),
            last_device_name: deviceName?.trim() || "Registered Device",
            last_accessed_at: nowIso,
          })
          .eq("id", sub.id)
          .is("bound_device_id", null)
          .select("*")
          .maybeSingle();

        if (boundSub) {
          currentSub = boundSub as Record<string, unknown>;
        }
      }
    }

    return {
      success: true,
      status: "approved",
      subscription: serializeSub(currentSub),
    };
  }

  // 2. Verify transaction directly with Paystack API
  const verifyRes = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(cleanRef)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
    },
  );

  const verifyJson = await verifyRes.json().catch(() => null);

  if (!verifyRes.ok || !verifyJson?.status || !verifyJson?.data) {
    return {
      success: false,
      status: "failed",
      error: verifyJson?.message || "Could not verify transaction with Paystack.",
    };
  }

  const tx = verifyJson.data as {
    status?: string;
    amount?: number;
    currency?: string;
    channel?: string;
    paid_at?: string;
    reference?: string;
    customer?: { email?: string };
  };

  if (tx.status !== "success") {
    return {
      success: false,
      status: tx.status === "abandoned" || tx.status === "failed" ? "failed" : "pending",
      error: `Payment status is "${tx.status ?? "unknown"}". Please complete payment and try again.`,
    };
  }

  const txCustomerEmail = (tx.customer?.email || "").trim().toLowerCase();
  const subEmail = String(sub.email || "").trim().toLowerCase();
  if (txCustomerEmail && subEmail && txCustomerEmail !== subEmail) {
    return {
      success: false,
      status: "mismatch",
      error: "Payment customer email does not match the subscription record.",
    };
  }

  const txCurrency = (tx.currency || "").toUpperCase();
  const txAmount = Number(tx.amount ?? 0);
  const tier: "single" | "all" =
    sub.pathway_id === "all-pathways" || sub.pathway_id === "all" ? "all" : "single";

  let expectedMinor = Number(sub.amount_minor ?? 0);
  if (!Number.isFinite(expectedMinor) || expectedMinor <= 0) {
    const fallback = await getAuthoritativePriceGhs(supabase, tier);
    expectedMinor = fallback.amountMinor;
  }

  if (txCurrency !== "GHS" || txAmount < expectedMinor) {
    return {
      success: false,
      status: "mismatch",
      error: `Paid amount/currency (${txCurrency} ${txAmount / 100}) does not match expected GHS ${expectedMinor / 100}.`,
    };
  }

  // 3. Optionally bind device on initial approval if device binding is enabled
  const { data: bindingRow } = await supabase
    .from("bms_settings")
    .select("value")
    .eq("key", "enable_device_binding")
    .maybeSingle();

  const shouldBind =
    String(bindingRow?.value ?? "false").toLowerCase() === "true" &&
    !sub.bound_device_id &&
    Boolean(deviceId && deviceId.trim());

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, unknown> = {
    status: "approved",
    payment_provider: "paystack",
    paystack_reference: tx.reference || cleanRef,
    currency: "GHS",
    amount_minor: txAmount,
    amount_paid: formatGhs(txAmount),
    payment_channel: tx.channel || null,
    paid_at: tx.paid_at || nowIso,
    approved_at: nowIso,
  };

  if (shouldBind) {
    updatePayload.bound_device_id = deviceId!.trim();
    updatePayload.last_device_name = deviceName?.trim() || "Registered Device";
    updatePayload.last_accessed_at = nowIso;
  }

  const { data: updated, error: updateError } = await supabase
    .from("pathway_subscriptions")
    .update(updatePayload)
    .eq("id", sub.id)
    .select("*")
    .single();

  if (updateError || !updated) {
    console.error("Failed to approve verified Paystack subscription:", updateError);
    return {
      success: false,
      status: "failed",
      error: "Payment succeeded on Paystack, but updating subscription failed. Please contact support with your reference code.",
    };
  }

  return {
    success: true,
    status: "approved",
    subscription: {
      id: updated.id,
      created_at: updated.created_at,
      reference_code: updated.reference_code,
      full_name: updated.full_name,
      email: updated.email,
      phone_whatsapp: updated.phone_whatsapp,
      pathway_id: updated.pathway_id,
      status: updated.status,
      amount_paid: updated.amount_paid,
      amount_minor: updated.amount_minor,
      currency: updated.currency,
      payment_provider: updated.payment_provider,
      paystack_reference: updated.paystack_reference,
      payment_channel: updated.payment_channel,
      paid_at: updated.paid_at,
      approved_at: updated.approved_at,
      bound_device_id: updated.bound_device_id,
      last_device_name: updated.last_device_name,
      last_accessed_at: updated.last_accessed_at,
    },
  };
}

export async function verifyPaystackWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secretKey: string,
): Promise<boolean> {
  if (!signatureHeader || !signatureHeader.trim()) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );

  const signatureBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const computedHex = Array.from(new Uint8Array(signatureBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const receivedHex = signatureHeader.trim().toLowerCase();
  if (computedHex.length !== receivedHex.length) return false;

  // Constant-time comparison
  let diff = 0;
  for (let i = 0; i < computedHex.length; i++) {
    diff |= computedHex.charCodeAt(i) ^ receivedHex.charCodeAt(i);
  }
  return diff === 0;
}
