import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { ShieldAlertIcon } from "lucide-react";
import { MobileNav, NavLinks, type NavItem } from "@/components/manage/nav";
import { UserMenu } from "@/components/manage/user-menu";
import { RequestAlerts } from "@/components/manage/request-alerts";
import { Skeleton } from "@/components/ui/skeleton";
import { requireStaff } from "@/lib/dal/staff";
import { ROLE_LABELS, type StaffRole } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";

function navItemsFor(role: StaffRole): NavItem[] {
  const items: NavItem[] = [
    { href: "/manage", label: "Dashboard", icon: "dashboard" },
    { href: "/manage/requests", label: "Requests", icon: "requests" },
    { href: "/manage/calendar", label: "Calendar", icon: "calendar" },
    { href: "/manage/bookings", label: "Bookings", icon: "bookings" },
    { href: "/manage/customers", label: "Guests", icon: "guests" },
    { href: "/manage/properties", label: "Properties", icon: "properties" },
  ];
  if (role !== "frontdesk") items.push({ href: "/manage/reports", label: "Reports", icon: "reports" });
  if (role === "admin") {
    items.push(
      { href: "/manage/staff", label: "Staff", icon: "staff" },
      { href: "/manage/activity", label: "Change log", icon: "activity" },
      { href: "/manage/settings", label: "Settings", icon: "settings" },
    );
  }
  return items;
}

async function BusinessName() {
  await connection();
  const settings = await getSettings();
  return (
    <Link href="/manage" className="truncate font-semibold">
      {settings.businessName}
    </Link>
  );
}

async function SideNav() {
  const staff = await requireStaff();
  return <NavLinks items={navItemsFor(staff.role)} />;
}

async function TopBar() {
  // Check the login first: it marks this part as per-request, so settings are never
  // read while the app is being built (when there is no database).
  const staff = await requireStaff();
  const settings = await getSettings();
  return (
    <>
      <MobileNav items={navItemsFor(staff.role)} businessName={settings.businessName} />
      <div className="flex-1" />
      <RequestAlerts />
      <UserMenu name={staff.name} email={staff.email} roleLabel={ROLE_LABELS[staff.role]} />
    </>
  );
}

/** Reminds admins to protect their account with 2-step login. */
async function AdminSecurityBanner() {
  const staff = await requireStaff();
  if (staff.role !== "admin" || staff.twoFactorEnabled) return null;
  return (
    <div className="flex items-center gap-2 border-b border-amber-300/60 print:hidden bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      <ShieldAlertIcon className="size-4 shrink-0" />
      <span>
        Protect your admin account: turn on 2-step login in{" "}
        <Link href="/manage/account" className="font-medium underline underline-offset-2">
          My account
        </Link>
        .
      </span>
    </div>
  );
}

export default function OwnerAppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh w-full bg-muted/30">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r bg-background md:flex print:hidden">
        <div className="flex h-14 items-center border-b px-4">
          <Suspense fallback={<Skeleton className="h-5 w-32" />}>
            <BusinessName />
          </Suspense>
        </div>
        <Suspense
          fallback={
            <div className="grid gap-2 p-3">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          }
        >
          <SideNav />
        </Suspense>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-4 print:hidden">
          <Suspense fallback={<Skeleton className="ml-auto h-8 w-32" />}>
            <TopBar />
          </Suspense>
        </header>
        <Suspense fallback={null}>
          <AdminSecurityBanner />
        </Suspense>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
