import { PrismaClient } from "@prisma/client";

// Singleton pattern: prevents connection pool exhaustion in dev (Next.js HMR)
// and in serverless environments that reuse module scope.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env["NODE_ENV"] === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });

if (process.env["NODE_ENV"] !== "production") {
  globalForPrisma.prisma = db;
}

// Re-export all generated types so consumers don't need @prisma/client directly
export type {
  Tenant,
  TenantSettings,
  User,
  Session,
  Product,
  ProductVariant,
  Customer,
  Order,
  OrderItem,
  Payment,
} from "@prisma/client";

export {
  Plan,
  TenantStatus,
  UserRole,
  ProductStatus,
  OrderStatus,
  PaymentStatus,
} from "@prisma/client";
