import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">You don&apos;t have access to this page</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Ask an admin if you think you should be able to see it.
      </p>
      <Link href="/manage" className="text-sm font-medium underline underline-offset-4">
        Back to the dashboard
      </Link>
    </main>
  );
}
