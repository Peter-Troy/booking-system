import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountCard } from "../card";
import { SignInForm } from "../account-forms";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

async function Form({ searchParams }: Pick<PageProps<"/account/sign-in">, "searchParams">) {
  const { next } = await searchParams;
  return <SignInForm next={typeof next === "string" ? next : undefined} />;
}

export default function SignInPage({ searchParams }: PageProps<"/account/sign-in">) {
  return (
    <AccountCard
      title="Sign in"
      description={
        <>
          New here?{" "}
          <Link href="/account/sign-up" className="underline underline-offset-4">
            Create an account
          </Link>
          . You don&apos;t need one to book.
        </>
      }
    >
      <Suspense fallback={null}>
        <Form searchParams={searchParams} />
      </Suspense>
    </AccountCard>
  );
}
