import type { Metadata } from "next";
import { AccountCard } from "../card";
import { ForgotPasswordForm } from "../account-forms";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <AccountCard title="Forgot your password?" description="Enter your email and we'll send you a link to choose a new one.">
      <ForgotPasswordForm />
    </AccountCard>
  );
}
