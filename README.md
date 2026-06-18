# Platform — Multi-Tenant Ecommerce Monorepo

## Stack

| Layer | Technology |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Versioning | Changesets (independent mode) |
| Apps | Next.js 14 (App Router), Fastify 4 |
| Language | TypeScript 5 (strict) |
| Database | PostgreSQL + Prisma |
| Auth | JWT (jose) + PBKDF2 (Web Crypto) |
| Payments | Stripe + Stripe Connect |

## Structure

```
platform/
├── apps/
│   ├── storefront/     # Tenant storefronts — subdomain/custom-domain routed
│   ├── admin/          # Platform admin
│   └── api/            # Fastify API — webhooks, background jobs
├── packages/
│   ├── @platform/ui        # React component library         [versioned]
│   ├── @platform/db        # Prisma client + schema          [versioned]
│   ├── @platform/auth      # JWT, password hashing           [versioned]
│   ├── @platform/billing   # Stripe integration              [versioned]
│   ├── @platform/tenant    # Tenant resolution + plan gating [versioned]
│   └── @platform/config    # tsconfig presets                [NOT versioned]
```

## Getting Started

```bash
# 1. Install dependencies
pnpm install

# 2. Set up environment
cp .env.example .env
# Fill in DATABASE_URL, JWT_SECRET, STRIPE_* vars

# 3. Generate Prisma client and run migrations
pnpm db:generate
pnpm db:migrate

# 4. Start all apps in dev mode
pnpm dev
```

## Dependency Protocol

Internal packages use `workspace:^` protocol in `dependencies`:
```json
"@platform/db": "workspace:^"
```

- `workspace:^` — resolves to workspace version, published as `^X.Y.Z`
- `workspace:*` — resolves to exact version (used for tooling/config only)

## Releasing

```bash
# 1. Stage changes
pnpm changeset

# 2. Apply version bumps
pnpm version-packages

# 3. Build and publish (CI only)
pnpm release
```

## Tenant Routing

Requests are routed to tenants via:
1. **Subdomain**: `acme.yourplatform.com` → slug `acme`
2. **Custom domain**: `shop.acme.com` → looked up in `TenantSettings.customDomain`

The Next.js Edge Middleware extracts the slug without hitting the DB.
The root layout Server Component does the actual DB lookup.

## Key Decisions

**Why `workspace:^` not `workspace:*`?**
`workspace:*` means "exact version" at publish time, giving you no range flexibility for consumers. `workspace:^` is correct for packages that follow semver.

**Why Turborepo with pnpm workspaces?**
pnpm workspaces handle linking. Turborepo handles caching and task orchestration. They solve different problems.

**Why PBKDF2 over bcrypt?**
bcrypt requires native bindings that break in Edge Runtime. PBKDF2 via Web Crypto API is available in Node 20+, Vercel Edge, and Cloudflare Workers.

**Why Stripe Connect?**
Each tenant processes payments into their own Stripe account. Platform takes a cut via application fees. This separates legal/tax liability per tenant.
