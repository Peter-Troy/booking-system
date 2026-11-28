import Link from "next/link";
import type { Metadata } from "next";
import { AccountCard } from "../card";
import { SignUpForm } from "../account-forms";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

export default function SignUpPage() {
  return (
    <AccountCard
      title="Create an account"
      description={
        <>
          See all your bookings in one place. Already have one?{" "}
          <Link href="/account/sign-in" className="underline underline-offset-4">
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm />
    </AccountCard>
  );
}
