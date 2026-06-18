import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { resolveTenantFromHostname, TenantNotFoundError } from "@platform/tenant";

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headerStore = headers();
  const hostname = headerStore.get("x-hostname") ?? "";
  const baseDomain = process.env["BASE_DOMAIN"] ?? "yourplatform.com";

  // If no hostname header, we're on the platform root — skip tenant resolution
  if (!hostname) {
    return (
      <html lang="en">
        <body>{children}</body>
      </html>
    );
  }

  try {
    const { tenant } = await resolveTenantFromHostname(hostname, baseDomain);

    return (
      <html lang="en">
        <head>
          <title>{tenant.name}</title>
          {tenant.settings?.primaryColor && (
            <style>{`:root { --brand-color: ${tenant.settings.primaryColor}; }`}</style>
          )}
        </head>
        <body>{children}</body>
      </html>
    );
  } catch (err) {
    if (err instanceof TenantNotFoundError) {
      notFound();
    }
    throw err;
  }
}
