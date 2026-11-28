import { Skeleton } from "@/components/ui/skeleton";

export function SectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="rounded-xl border bg-card p-4 sm:p-6">
      <Skeleton className="mb-4 h-5 w-40" />
      <div className="grid gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading">
      <SectionSkeleton rows={4} />
      <SectionSkeleton rows={2} />
    </div>
  );
}
