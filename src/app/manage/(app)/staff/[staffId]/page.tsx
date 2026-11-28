import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckCircle2Icon } from "lucide-react";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { PageHeader, Section } from "@/components/manage/page-header";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/dal/staff";
import { isStaffRole, ROLE_LABELS } from "@/lib/permissions";
import { resetPassword, setStaffActive, signOutEverywhere, updateStaff } from "../actions";
import { EditStaffForm, ResetPasswordForm } from "../staff-forms";

export const metadata: Metadata = { title: "Staff member" };

type Props = PageProps<"/manage/staff/[staffId]">;

async function StaffDetail({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const me = await requirePermission("staff.manage");
  const [{ staffId }, query] = await Promise.all([params, searchParams]);
  const [user, properties] = await Promise.all([
    prisma.staffUser.findUnique({
      where: { id: staffId },
      include: {
        propertyAccess: true,
        sessions: { where: { expiresAt: { gt: new Date() } }, select: { id: true } },
      },
    }),
    prisma.property.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  if (!user || !isStaffRole(user.role)) notFound();

  const isSelf = user.id === me.id;

  return (
    <>
      <PageHeader
        back={{ href: "/manage/staff", label: "Staff" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {user.name}
            {user.banned ? <Badge variant="destructive">Deactivated</Badge> : <Badge variant="outline">Active</Badge>}
          </span>
        }
        description={`${user.email} · ${ROLE_LABELS[user.role]} · 2-step login ${user.twoFactorEnabled ? "on" : "off"}`}
      />

      {query.created === "1" && (
        <div className="mb-6 flex items-start gap-2 rounded-xl border border-emerald-300/60 bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2Icon className="mt-0.5 size-4 shrink-0" />
          <p>
            Account created. Give {user.name} their email and starting password privately. They sign in at{" "}
            <strong>/manage/login</strong>.
          </p>
        </div>
      )}

      <div className="grid gap-6">
        <Section title="Role and properties" description="Changes apply immediately, even if they're signed in.">
          <EditStaffForm
            action={updateStaff}
            isSelf={isSelf}
            properties={properties}
            staff={{
              id: user.id,
              name: user.name,
              role: user.role,
              propertyIds: user.propertyAccess.map((a) => a.propertyId),
            }}
          />
        </Section>

        <Section title="Password" description="Setting a new password signs this person out on every device.">
          <ResetPasswordForm action={resetPassword} staffId={user.id} />
        </Section>

        <Section
          title="Signed-in devices"
          description={`Signed in on ${user.sessions.length} device${user.sessions.length === 1 ? "" : "s"}.`}
        >
          <ActionForm action={signOutEverywhere} hidden={{ staffId: user.id }}>
            <Button type="submit" variant="outline" disabled={user.sessions.length === 0}>
              Sign out on all devices
            </Button>
          </ActionForm>
        </Section>

        {!isSelf && (
          <Section
            title={user.banned ? "Reactivate account" : "Deactivate account"}
            description={
              user.banned
                ? "Let this person sign in again."
                : "Signs them out immediately and stops them signing in. Their history is kept."
            }
          >
            <ActionForm action={setStaffActive} hidden={{ staffId: user.id, activate: String(Boolean(user.banned)) }}>
              {user.banned ? (
                <Button type="submit" variant="outline">
                  Reactivate account
                </Button>
              ) : (
                <ConfirmSubmit confirmText={`Deactivate ${user.name}? They will be signed out immediately.`} size="default">
                  Deactivate account
                </ConfirmSubmit>
              )}
            </ActionForm>
          </Section>
        )}
      </div>
    </>
  );
}

export default function StaffDetailPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}
