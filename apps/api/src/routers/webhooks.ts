import type { FastifyPluginAsync } from "fastify";
import { createBillingService } from "@platform/billing";

export const webhookRoutes: FastifyPluginAsync = async (app) => {
  const billing = createBillingService(process.env["STRIPE_SECRET_KEY"]!);
  const webhookSecret = process.env["STRIPE_WEBHOOK_SECRET"]!;

  // Raw body needed for Stripe signature verification
  app.addContentTypeParser(
    "application/json",
    { parseAs: "buffer" },
    (_req, body, done) => done(null, body)
  );

  app.post("/stripe", async (request, reply) => {
    const sig = request.headers["stripe-signature"];

    if (!sig || typeof sig !== "string") {
      return reply.status(400).send({ error: "Missing stripe-signature header" });
    }

    let event;
    try {
      event = billing.constructWebhookEvent(request.body as Buffer, sig, webhookSecret);
    } catch (err) {
      app.log.warn({ err }, "Invalid Stripe webhook signature");
      return reply.status(400).send({ error: "Invalid signature" });
    }

    try {
      await billing.handleWebhookEvent(event);
      return reply.status(200).send({ received: true });
    } catch (err) {
      app.log.error({ err, eventType: event.type }, "Webhook handler failed");
      // Return 200 to prevent Stripe retrying for non-retryable errors
      return reply.status(200).send({ received: true, warning: "Handler error" });
    }
  });
};
