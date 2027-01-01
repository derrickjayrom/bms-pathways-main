import {
  corsHeaders,
  createServiceClient,
  getPaystackSecretKey,
  jsonResponse,
  verifyAndApprovePaystackTransaction,
} from "../_shared/paystack.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST" && req.method !== "GET") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    let reference = "";
    let deviceId: string | null = null;
    let deviceName: string | null = null;

    if (req.method === "GET") {
      const url = new URL(req.url);
      reference = url.searchParams.get("reference") || url.searchParams.get("trxref") || "";
      deviceId = url.searchParams.get("deviceId");
      deviceName = url.searchParams.get("deviceName");
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        reference?: string;
        trxref?: string;
        deviceId?: string;
        deviceName?: string;
      };
      reference = body.reference || body.trxref || "";
      deviceId = body.deviceId || null;
      deviceName = body.deviceName || null;
    }

    if (!reference.trim()) {
      return jsonResponse({ success: false, status: "not_found", error: "Missing payment reference." }, 400);
    }

    const supabase = createServiceClient();
    const secretKey = getPaystackSecretKey();

    const result = await verifyAndApprovePaystackTransaction(
      supabase,
      secretKey,
      reference,
      deviceId,
      deviceName,
    );

    return jsonResponse(result, result.success ? 200 : result.status === "not_found" ? 404 : 400);
  } catch (err) {
    console.error("paystack-verify error:", err);
    const message = err instanceof Error ? err.message : "Unexpected error verifying payment.";
    return jsonResponse({ success: false, status: "failed", error: message }, 500);
  }
});
