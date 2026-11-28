import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage";

async function Brand() {
  const settings = await getSettings();
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2 font-semibold">
      {settings.logoKey && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={fileUrl(settings.logoKey)} alt="" className="size-8 rounded-md object-contain" />
      )}
      <span className="truncate">{settings.businessName}</span>
    </Link>
  );
}

async function Footer() {
  const settings = await getSettings();
  const links = [
    settings.facebookUrl && { href: settings.facebookUrl, label: "Facebook" },
    settings.instagramUrl && { href: settings.instagramUrl, label: "Instagram" },
    settings.websiteUrl && { href: settings.websiteUrl, label: "Website" },
  ].filter(Boolean) as { href: string; label: string }[];
  return (
    <div className="grid gap-2 text-sm text-muted-foreground sm:flex sm:items-start sm:justify-between">
      <div className="grid gap-1">
        <p className="font-medium text-foreground">{settings.businessName}</p>
        {settings.address && <p>{settings.address}</p>}
        {(settings.contactPhone || settings.contactEmail) && (
          <p>{[settings.contactPhone, settings.contactEmail].filter(Boolean).join(" · ")}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-4">
        {links.map((l) => (
          <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
            {l.label}
          </a>
        ))}
        <Link href="/manage" className="hover:text-foreground">
          Staff sign in
        </Link>
      </div>
    </div>
  );
}

/** Sets the business colour for buttons and links on the public site. */
async function BrandColour() {
  const settings = await getSettings();
  if (!/^#[0-9a-fA-F]{6}$/.test(settings.primaryColor)) return null;
  return <style>{`.site{--primary:${settings.primaryColor};--ring:${settings.primaryColor};--primary-foreground:#ffffff}`}</style>;
}

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="site flex min-h-svh flex-col">
      <Suspense fallback={null}>
        <BrandColour />
      </Suspense>
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur print:hidden">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4">
          <Suspense fallback={<span className="h-5 w-32 rounded bg-muted" />}>
            <Brand />
          </Suspense>
          <nav className="ml-auto flex items-center gap-4 text-sm">
            <Link href="/" className="text-muted-foreground hover:text-foreground">
              Places
            </Link>
            <Link href="/account" className="text-muted-foreground hover:text-foreground">
              My bookings
            </Link>
          </nav>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="border-t bg-muted/30 print:hidden">
        <div className="mx-auto w-full max-w-6xl px-4 py-8">
          <Suspense fallback={null}>
            <Footer />
          </Suspense>
        </div>
      </footer>
    </div>
  );
}
