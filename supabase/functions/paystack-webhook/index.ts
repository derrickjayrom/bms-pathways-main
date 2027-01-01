import {
  createServiceClient,
  getPaystackSecretKey,
  jsonResponse,
  verifyAndApprovePaystackTransaction,
  verifyPaystackWebhookSignature,
} from "../_shared/paystack.ts";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ received: false, error: "Method not allowed" }, 405);
  }

  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-paystack-signature");
    const secretKey = getPaystackSecretKey();

    const isValid = await verifyPaystackWebhookSignature(rawBody, signature, secretKey);
    if (!isValid) {
      return jsonResponse({ received: false, error: "Invalid signature" }, 401);
    }

    const payload = JSON.parse(rawBody) as {
      event?: string;
      data?: {
        reference?: string;
        status?: string;
      };
    };

    if (payload.event === "charge.success" && payload.data?.reference) {
      const supabase = createServiceClient();
      const result = await verifyAndApprovePaystackTransaction(
        supabase,
        secretKey,
        payload.data.reference,
      );

      if (!result.success) {
        console.warn("Paystack webhook charge.success not approved:", payload.data.reference, result.error);
      }
    }

    // Acknowledge receipt so Paystack doesn't keep retrying valid events
    return jsonResponse({ received: true }, 200);
  } catch (err) {
    console.error("paystack-webhook error:", err);
    return jsonResponse({ received: false, error: "Webhook processing error" }, 500);
  }
});
