"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { InboxIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Summary = { count: number; latest: { id: string; ref: string; name: string } | null };

/** A short two-note chime made in the browser (no sound file needed). */
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.32);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // Sound not allowed yet (the browser needs one click on the page first).
  }
}

/**
 * Checks for new online requests every 30 seconds while the owner app is open.
 * A new one shows a pop-up and plays a chime.
 */
export function RequestAlerts() {
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const lastSeen = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    let stopped = false;
    async function check() {
      try {
        const response = await fetch("/api/manage/requests", { cache: "no-store" });
        if (!response.ok || stopped) return;
        const data = (await response.json()) as Summary;
        setSummary(data);
        const latestId = data.latest?.id ?? null;
        // The first check only remembers what's there; later checks alert on anything new.
        if (lastSeen.current !== undefined && latestId && latestId !== lastSeen.current) {
          chime();
          toast.info(`New booking request from ${data.latest!.name}`, {
            description: data.latest!.ref,
            duration: 60_000,
            action: { label: "Open", onClick: () => router.push(`/manage/bookings/${latestId}`) },
          });
        }
        lastSeen.current = latestId;
      } catch {
        // Offline for a moment; try again next time.
      }
    }
    void check();
    const timer = setInterval(check, 30_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [router]);

  const count = summary?.count ?? 0;
  return (
    <Link
      href="/manage/requests"
      className={cn(
        "relative inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground",
        count > 0 && "text-foreground",
      )}
      aria-label={count > 0 ? `${count} booking request${count === 1 ? "" : "s"} waiting` : "Booking requests"}
      title="Booking requests"
    >
      <InboxIcon className="size-5" />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
