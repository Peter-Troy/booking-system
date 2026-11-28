"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Building2Icon, CalendarDaysIcon, CalendarCheckIcon, ChartColumnIcon, ContactIcon, HistoryIcon, InboxIcon, LayoutDashboardIcon, MenuIcon, SettingsIcon, UsersIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const ICONS = {
  dashboard: LayoutDashboardIcon,
  requests: InboxIcon,
  calendar: CalendarDaysIcon,
  bookings: CalendarCheckIcon,
  guests: ContactIcon,
  properties: Building2Icon,
  reports: ChartColumnIcon,
  staff: UsersIcon,
  activity: HistoryIcon,
  settings: SettingsIcon,
};

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS };

export function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="grid gap-1 p-2">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.href === "/manage" ? pathname === "/manage" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              active && "bg-muted text-foreground",
            )}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNav({ items, businessName }: { items: NavItem[]; businessName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" />}>
        <MenuIcon />
      </SheetTrigger>
      <SheetContent side="left" className="w-64 p-0">
        <SheetHeader className="border-b">
          <SheetTitle>{businessName}</SheetTitle>
        </SheetHeader>
        <NavLinks items={items} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
