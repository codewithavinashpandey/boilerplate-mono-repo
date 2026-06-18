import Stripe from "stripe";
import { db, Plan } from "@platform/db";

// ─── Setup ─────────────────────────────────────────────────────────────────────

export function createBillingService(secretKey: string) {
  const stripe = new Stripe(secretKey, {
    apiVersion: "2024-04-10",
    typescript: true,
  });

  return { stripe, ...createOperations(stripe) };
}

// ─── Plan → Stripe Price ID mapping ───────────────────────────────────────────
// These are your Stripe Price IDs. Load from env in production.

export interface PlanPriceConfig {
  [Plan.STARTER]: string;
  [Plan.GROWTH]: string;
  [Plan.ENTERPRISE]: string;
}

// ─── Operations ────────────────────────────────────────────────────────────────

function createOperations(stripe: Stripe) {
  /**
   * Creates a Stripe customer for a tenant and starts a subscription.
   * Call this when a new tenant upgrades from the free tier.
   */
  async function createTenantSubscription(params: {
    tenantId: string;
    email: string;
    name: string;
    priceId: string;
  }) {
    const customer = await stripe.customers.create({
      email: params.email,
      name: params.name,
      metadata: { tenantId: params.tenantId },
    });

    const subscription = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: params.priceId }],
      payment_behavior: "default_incomplete",
      expand: ["latest_invoice.payment_intent"],
    });

    return { customer, subscription };
  }

  /**
   * Creates a Stripe Checkout session for an order payment.
   * Use this for tenant-to-customer checkout flows.
   */
  async function createCheckoutSession(params: {
    tenantStripeAccountId: string; // Stripe Connect — each tenant has their own account
    orderId: string;
    lineItems: Stripe.Checkout.SessionCreateParams.LineItem[];
    successUrl: string;
    cancelUrl: string;
    customerEmail?: string;
  }) {
    return stripe.checkout.sessions.create(
      {
        mode: "payment",
        line_items: params.lineItems,
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
        customer_email: params.customerEmail,
        metadata: { orderId: params.orderId },
        payment_intent_data: {
          metadata: { orderId: params.orderId },
        },
      },
      {
        // Stripe Connect: charge on behalf of the tenant's account
        stripeAccount: params.tenantStripeAccountId,
      }
    );
  }

  /**
   * Validates and parses an incoming Stripe webhook.
   * Always verify the signature — never trust raw webhook payloads.
   */
  function constructWebhookEvent(
    payload: Buffer,
    signature: string,
    secret: string
  ): Stripe.Event {
    return stripe.webhooks.constructEvent(payload, signature, secret);
  }

  /**
   * Handles a Stripe webhook event and updates the DB accordingly.
   * Wire this into your /webhooks/stripe endpoint.
   */
  async function handleWebhookEvent(event: Stripe.Event): Promise<void> {
    switch (event.type) {
      case "payment_intent.succeeded": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const orderId = pi.metadata["orderId"];
        if (!orderId) break;

        await db.payment.updateMany({
          where: { providerPaymentId: pi.id },
          data: { status: "PAID" },
        });
        await db.order.update({
          where: { id: orderId },
          data: { status: "CONFIRMED" },
        });
        break;
      }

      case "payment_intent.payment_failed": {
        const pi = event.data.object as Stripe.PaymentIntent;
        await db.payment.updateMany({
          where: { providerPaymentId: pi.id },
          data: { status: "FAILED" },
        });
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        // Handle plan changes / cancellations
        // Implement based on your plan-to-price mapping
        break;
      }

      default:
        // Unhandled event type — log and move on
        console.info(`Unhandled Stripe webhook event: ${event.type}`);
    }
  }

  return {
    createTenantSubscription,
    createCheckoutSession,
    constructWebhookEvent,
    handleWebhookEvent,
  };
}

export type BillingService = ReturnType<typeof createBillingService>;
