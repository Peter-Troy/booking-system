import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountCard } from "../card";
import { ResetPasswordForm } from "../account-forms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

async function Form({ searchParams }: Pick<PageProps<"/account/reset-password">, "searchParams">) {
  const { token, error } = await searchParams;
  if (error || typeof token !== "string" || !token) {
    return (
      <p className="text-sm">
        This link has expired or was already used.{" "}
        <Link href="/account/forgot-password" className="underline underline-offset-4">
          Ask for a new one
        </Link>
        .
      </p>
    );
  }
  return <ResetPasswordForm token={token} />;
}

export default function ResetPasswordPage({ searchParams }: PageProps<"/account/reset-password">) {
  return (
    <AccountCard title="Choose a new password">
      <Suspense fallback={null}>
        <Form searchParams={searchParams} />
      </Suspense>
    </AccountCard>
  );
}
