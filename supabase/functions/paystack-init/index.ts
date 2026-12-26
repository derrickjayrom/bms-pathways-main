import {
  corsHeaders,
  createServiceClient,
  formatGhs,
  generateReferenceCode,
  getAuthoritativePriceGhs,
  getPaystackSecretKey,
  jsonResponse,
  sanitizeCallbackUrl,
} from "../_shared/paystack.ts";

interface InitRequestBody {
  fullName?: string;
  email?: string;
  phoneWhatsApp?: string;
  pathwayId?: string;
  tier?: "single" | "all";
  callbackUrl?: string;
}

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
    const phoneWhatsApp = (body.phoneWhatsApp || "").trim();
    const tier: "single" | "all" = body.tier === "all" ? "all" : "single";
    const pathwayId =
      tier === "all" ? "all-pathways" : (body.pathwayId || "us-residency").trim() || "us-residency";
    const callbackUrl = sanitizeCallbackUrl(body.callbackUrl);

    if (!fullName || !email || !email.includes("@")) {
      return jsonResponse(
        { success: false, error: "Please provide a valid full name and email address." },
        400,
      );
    }

    const supabase = createServiceClient();
    const secretKey = getPaystackSecretKey();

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
          full_name: fullName,
          email,
          phone_whatsapp: phoneWhatsApp,
          pathway_id: pathwayId,
          status: "pending",
          payment_provider: "paystack",
          currency: "GHS",
          amount_minor: amountMinor,
          amount_paid: formatGhs(amountMinor),
        })
        .select("id, reference_code, paystack_reference, email, full_name, pathway_id, status, amount_paid, currency, amount_minor, created_at")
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
    const paystackPayload: Record<string, unknown> = {
      email,
      amount: amountMinor,
      currency: "GHS",
      reference: referenceCode,
      channels: ["mobile_money", "card", "bank_transfer"],
      metadata: {
        reference_code: referenceCode,
        subscription_id: createdSub.id,
        full_name: fullName,
        phone_whatsapp: phoneWhatsApp,
        pathway_id: pathwayId,
        tier,
      },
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
