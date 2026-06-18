import { db, type Tenant, type TenantSettings, TenantStatus } from "@platform/db";
import { extractTenantSlug } from "@platform/auth";

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface TenantContext {
  tenant: Tenant & { settings: TenantSettings | null };
}

export class TenantNotFoundError extends Error {
  constructor(identifier: string) {
    super(`Tenant not found: ${identifier}`);
    this.name = "TenantNotFoundError";
  }
}

export class TenantSuspendedError extends Error {
  constructor(slug: string) {
    super(`Tenant is suspended: ${slug}`);
    this.name = "TenantSuspendedError";
  }
}

// ─── Resolver ──────────────────────────────────────────────────────────────────

/**
 * Resolves a tenant from an incoming hostname.
 * Handles both subdomain routing and custom domains.
 *
 * Throws TenantNotFoundError | TenantSuspendedError.
 */
export async function resolveTenantFromHostname(
  hostname: string,
  baseDomain: string
): Promise<TenantContext> {
  const slug = extractTenantSlug(hostname, baseDomain);

  let tenant: (Tenant & { settings: TenantSettings | null }) | null = null;

  if (slug) {
    tenant = await db.tenant.findUnique({
      where: { slug },
      include: { settings: true },
    });
  } else {
    // Custom domain lookup
    const settings = await db.tenantSettings.findUnique({
      where: { customDomain: hostname },
      include: { tenant: true },
    });
    if (settings) {
      tenant = { ...settings.tenant, settings };
    }
  }

  if (!tenant) {
    throw new TenantNotFoundError(hostname);
  }

  if (tenant.status === TenantStatus.SUSPENDED) {
    throw new TenantSuspendedError(tenant.slug);
  }

  if (tenant.status === TenantStatus.CANCELLED) {
    throw new TenantNotFoundError(tenant.slug);
  }

  return { tenant };
}

export async function resolveTenantById(tenantId: string): Promise<TenantContext> {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    include: { settings: true },
  });

  if (!tenant) throw new TenantNotFoundError(tenantId);
  if (tenant.status !== TenantStatus.ACTIVE) throw new TenantSuspendedError(tenant.slug);

  return { tenant };
}

// ─── Plan gating ───────────────────────────────────────────────────────────────

import { Plan } from "@platform/db";

const PLAN_HIERARCHY: Record<Plan, number> = {
  [Plan.STARTER]: 0,
  [Plan.GROWTH]: 1,
  [Plan.ENTERPRISE]: 2,
};

export function tenantHasPlan(tenant: Tenant, minimumPlan: Plan): boolean {
  return PLAN_HIERARCHY[tenant.plan] >= PLAN_HIERARCHY[minimumPlan];
}

export function assertPlan(tenant: Tenant, minimumPlan: Plan): void {
  if (!tenantHasPlan(tenant, minimumPlan)) {
    throw new Error(
      `This feature requires the ${minimumPlan} plan. Current plan: ${tenant.plan}`
    );
  }
}

export { Plan };
