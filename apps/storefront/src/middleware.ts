import { NextRequest, NextResponse } from "next/server";

const BASE_DOMAIN = process.env["BASE_DOMAIN"] ?? "yourplatform.com";

/**
 * Runs at the edge before every request.
 * Resolves the tenant slug and injects it as a header for downstream
 * Server Components and API routes to consume without re-querying.
 *
 * NOTE: We don't query the DB here (Edge Runtime has no Prisma).
 * We only extract the slug from the hostname and pass it downstream.
 * The actual DB lookup happens in the layout Server Component.
 */
export function middleware(request: NextRequest) {
  const hostname = request.headers.get("host") ?? "";
  const slug = extractSlug(hostname, BASE_DOMAIN);

  if (!slug) {
    // Request is to the root marketing/platform domain
    return NextResponse.next();
  }

  const response = NextResponse.next();
  response.headers.set("x-tenant-slug", slug);
  response.headers.set("x-hostname", hostname);
  return response;
}

function extractSlug(hostname: string, baseDomain: string): string | null {
  // Strip port
  const host = hostname.split(":")[0] ?? hostname;
  if (host === baseDomain) return null;
  if (host.endsWith(`.${baseDomain}`)) {
    return host.slice(0, -(baseDomain.length + 1)) || null;
  }
  // Custom domain — treat the full hostname as the lookup key
  return host;
}

export const config = {
  matcher: [
    // Skip static files and internal Next.js routes
    "/((?!_next/static|_next/image|favicon.ico|robots.txt).*)",
  ],
};
