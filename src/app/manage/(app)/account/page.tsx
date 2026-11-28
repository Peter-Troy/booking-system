import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { requireStaff } from "@/lib/dal/staff";
import { ROLE_LABELS } from "@/lib/permissions";
import { ChangePasswordForm, ProfileForm, TwoFactorPanel } from "./account-forms";

export const metadata: Metadata = { title: "My account" };

async function AccountContent() {
  const staff = await requireStaff();
  return (
    <div className="grid gap-6">
      <Section title="Profile" description={`${staff.email} · ${ROLE_LABELS[staff.role]}`}>
        <ProfileForm name={staff.name} />
      </Section>
      <Section title="Password" description="Changing it signs you out on your other devices.">
        <ChangePasswordForm />
      </Section>
      <Section title="2-step login" description={staff.role === "admin" ? "Strongly recommended for admins." : undefined}>
        <TwoFactorPanel enabled={staff.twoFactorEnabled} />
      </Section>
    </div>
  );
}

export default function AccountPage() {
  return (
    <>
      <PageHeader title="My account" />
      <Suspense fallback={<PageSkeleton />}>
        <AccountContent />
      </Suspense>
    </>
  );
}
