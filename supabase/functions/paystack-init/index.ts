import {
  corsHeaders,
  createServiceClient,
  formatGhs,
  generateReferenceCode,
  getAuthoritativePriceGhs,
  getPaystackSecretKey,
  jsonResponse,
  normalizePhoneDigits,
  pathwayMatches,
  sanitizeCallbackUrl,
} from "../_shared/paystack.ts";

interface InitRequestBody {
  fullName?: string;
  email?: string;
  phoneWhatsApp?: string;
  network?: string;
  pathwayId?: string;
  tier?: "single" | "all";
  callbackUrl?: string;
}

const PUBLIC_SUB_SELECT =
  "id, created_at, reference_code, full_name, email, phone_whatsapp, pathway_id, status, amount_paid, amount_minor, currency, payment_provider, paystack_reference, payment_channel, paid_at, approved_at, bound_device_id, last_device_name, last_accessed_at";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    const body = (await req.json().catch(() => ({}))) as InitRequestBody;
    const fullName = (body.fullName || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const rawPhone = (body.phoneWhatsApp || "").trim();
    const network = (body.network || "").trim();
    const normalizedDigits = normalizePhoneDigits(rawPhone);
    const phoneWhatsApp =
      normalizedDigits.length === 12 && normalizedDigits.startsWith("233")
        ? `+${normalizedDigits}`
        : rawPhone;
    const tier: "single" | "all" = body.tier === "all" ? "all" : "single";
    const pathwayId =
      tier === "all" ? "all-pathways" : (body.pathwayId || "us-residency").trim() || "us-residency";
    const callbackUrl = sanitizeCallbackUrl(body.callbackUrl);

    if (!normalizedDigits && (!email || !email.includes("@"))) {
      return jsonResponse(
        { success: false, error: "Please provide a valid mobile number." },
        400,
      );
    }

    const resolvedEmail =
      email && email.includes("@")
        ? email
        : `${normalizedDigits}@pay.beyondmedicalschool.com`;

    const formattedGhanaLocal =
      normalizedDigits.length === 12 && normalizedDigits.startsWith("233")
        ? `0${normalizedDigits.slice(3, 5)} ${normalizedDigits.slice(5, 8)} ${normalizedDigits.slice(8)}`
        : "";
    const resolvedName = fullName || formattedGhanaLocal || phoneWhatsApp || resolvedEmail;

    const supabase = createServiceClient();
    const secretKey = getPaystackSecretKey();

    // Prevent duplicate charges: check for an already approved subscription by email or phone
    const escapedEmail = resolvedEmail.replace(/[\\%_]/g, "\\$&");
    const { data: emailMatches } = await supabase
      .from("pathway_subscriptions")
      .select(PUBLIC_SUB_SELECT)
      .eq("status", "approved")
      .ilike("email", escapedEmail)
      .order("created_at", { ascending: false })
      .limit(10);

    const existingEmailSub = (emailMatches || []).find(
      (row) =>
        String(row.email || "").trim().toLowerCase() === resolvedEmail &&
        pathwayMatches(String(row.pathway_id || ""), pathwayId),
    );

    if (existingEmailSub) {
      return jsonResponse({
        success: true,
        already_approved: true,
        subscription: existingEmailSub,
      });
    }

    if (normalizedDigits) {
      const { data: phoneRows } = await supabase
        .from("pathway_subscriptions")
        .select(PUBLIC_SUB_SELECT)
        .eq("status", "approved")
        .neq("phone_whatsapp", "")
        .order("created_at", { ascending: false })
        .limit(500);

      const existingPhoneSub = (phoneRows || []).find(
        (row) =>
          normalizePhoneDigits(String(row.phone_whatsapp || "")) === normalizedDigits &&
          pathwayMatches(String(row.pathway_id || ""), pathwayId),
      );

      if (existingPhoneSub) {
        return jsonResponse({
          success: true,
          already_approved: true,
          subscription: existingPhoneSub,
        });
      }
    }

    // Always compute charge amount on the server from bms_settings
    const { amountGhs, amountMinor } = await getAuthoritativePriceGhs(supabase, tier);

    // Generate a unique reference code (retry briefly on unlikely collision)
    let createdSub: Record<string, unknown> | null = null;
    let referenceCode = "";
    let insertError: string | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      referenceCode = generateReferenceCode();
      const { data, error } = await supabase
        .from("pathway_subscriptions")
        .insert({
          reference_code: referenceCode,
          paystack_reference: referenceCode,
          full_name: resolvedName,
          email: resolvedEmail,
          phone_whatsapp: phoneWhatsApp,
          pathway_id: pathwayId,
          status: "pending",
          payment_provider: "paystack",
          currency: "GHS",
          amount_minor: amountMinor,
          amount_paid: formatGhs(amountMinor),
        })
        .select("id, reference_code, paystack_reference, email, full_name, phone_whatsapp, pathway_id, status, amount_paid, currency, amount_minor, created_at")
        .single();

      if (!error && data) {
        createdSub = data as Record<string, unknown>;
        insertError = null;
        break;
      }
      insertError = error?.message || "Failed to create subscription record.";
    }

    if (!createdSub || !referenceCode) {
      return jsonResponse(
        { success: false, error: insertError || "Could not create pending subscription." },
        500,
      );
    }

    // Initialize transaction with Paystack
    const paystackMetadata: Record<string, unknown> = {
      reference_code: referenceCode,
      subscription_id: createdSub.id,
      full_name: resolvedName,
      phone_whatsapp: phoneWhatsApp,
      pathway_id: pathwayId,
      tier,
    };
    if (network) {
      paystackMetadata.network = network;
    }

    const paystackPayload: Record<string, unknown> = {
      email: resolvedEmail,
      amount: amountMinor,
      currency: "GHS",
      reference: referenceCode,
      channels: ["mobile_money", "card", "bank_transfer"],
      metadata: paystackMetadata,
    };

    if (callbackUrl) {
      paystackPayload.callback_url = callbackUrl;
    }

    const paystackRes = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(paystackPayload),
    });

    const paystackJson = await paystackRes.json().catch(() => null);

    if (!paystackRes.ok || !paystackJson?.status || !paystackJson?.data?.authorization_url) {
      // Remove orphaned pending record so admin list stays clean
      await supabase.from("pathway_subscriptions").delete().eq("id", createdSub.id);
      return jsonResponse(
        {
          success: false,
          error: paystackJson?.message || "Failed to start Paystack checkout. Please try again.",
        },
        502,
      );
    }

    return jsonResponse({
      success: true,
      authorization_url: paystackJson.data.authorization_url,
      access_code: paystackJson.data.access_code,
      reference: paystackJson.data.reference || referenceCode,
      amount_ghs: amountGhs,
      amount_minor: amountMinor,
      currency: "GHS",
      subscription: createdSub,
    });
  } catch (err) {
    console.error("paystack-init error:", err);
    const message = err instanceof Error ? err.message : "Unexpected error starting payment.";
    return jsonResponse({ success: false, error: message }, 500);
  }
});
