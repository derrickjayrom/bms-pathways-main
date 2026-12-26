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

export async function getAuthoritativePriceGhs(
  supabase: SupabaseClient,
  tier: "single" | "all",
): Promise<{ amountGhs: number; amountMinor: number }> {
  const settingKey = tier === "all" ? "all_access_price_ghs" : "single_price_ghs";
  const fallbackGhs = tier === "all" ? 550 : 350;

  const { data } = await supabase
    .from("bms_settings")
    .select("value")
    .eq("key", settingKey)
    .maybeSingle();

  const parsed = data?.value ? Number(String(data.value).replace(/[^0-9.]/g, "")) : NaN;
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
  if (!cleanRef) {
    return { success: false, status: "not_found", error: "Missing payment reference." };
  }

  // 1. Find subscription row by paystack_reference or reference_code
  const { data: sub, error: findError } = await supabase
    .from("pathway_subscriptions")
    .select("*")
    .or(`paystack_reference.eq.${cleanRef},reference_code.eq.${cleanRef.toUpperCase()}`)
    .maybeSingle();

  if (findError || !sub) {
    return {
      success: false,
      status: "not_found",
      error: "No subscription record matches this payment reference.",
    };
  }

  // Already approved — still return clean idempotent response
  if (sub.status === "approved") {
    return {
      success: true,
      status: "approved",
      subscription: {
        id: sub.id,
        created_at: sub.created_at,
        reference_code: sub.reference_code,
        full_name: sub.full_name,
        email: sub.email,
        phone_whatsapp: sub.phone_whatsapp,
        pathway_id: sub.pathway_id,
        status: sub.status,
        amount_paid: sub.amount_paid,
        amount_minor: sub.amount_minor,
        currency: sub.currency,
        payment_provider: sub.payment_provider,
        paystack_reference: sub.paystack_reference,
        payment_channel: sub.payment_channel,
        paid_at: sub.paid_at,
        approved_at: sub.approved_at,
        bound_device_id: sub.bound_device_id,
        last_device_name: sub.last_device_name,
        last_accessed_at: sub.last_accessed_at,
      },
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
  };

  if (tx.status !== "success") {
    return {
      success: false,
      status: tx.status === "abandoned" || tx.status === "failed" ? "failed" : "pending",
      error: `Payment status is "${tx.status ?? "unknown"}". Please complete payment and try again.`,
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
