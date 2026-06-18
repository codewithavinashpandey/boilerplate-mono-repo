import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { webhookRoutes } from "./routers/webhooks.js";

const app = Fastify({
  logger: {
    level: process.env["LOG_LEVEL"] ?? "info",
  },
  // Trust proxy headers when running behind a load balancer
  trustProxy: true,
});

// ─── Plugins ───────────────────────────────────────────────────────────────────

await app.register(helmet);
await app.register(cors, {
  origin: process.env["ALLOWED_ORIGINS"]?.split(",") ?? false,
  credentials: true,
});
await app.register(rateLimit, {
  max: 100,
  timeWindow: "1 minute",
});

// ─── Routes ────────────────────────────────────────────────────────────────────

// Webhooks must use raw body — register before any body parsers
await app.register(webhookRoutes, { prefix: "/webhooks" });

// Health check
app.get("/health", async () => ({ status: "ok", ts: new Date().toISOString() }));

// ─── Start ─────────────────────────────────────────────────────────────────────

const port = parseInt(process.env["PORT"] ?? "3001", 10);

try {
  await app.listen({ port, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
