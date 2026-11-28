import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/manage/action-form";
import { ConfirmSubmit } from "@/components/manage/confirm-submit";
import { PageHeader, Section } from "@/components/manage/page-header";
import { PhotoManager } from "@/components/manage/photo-manager";
import { PageSkeleton } from "@/components/manage/skeletons";
import { Badge } from "@/components/ui/badge";
import { getUnitTypeDetail } from "@/lib/dal/properties";
import { requirePermission } from "@/lib/dal/staff";
import { currencyDecimals, formatMoney, moneyToInput } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage";
import { formatDateRange, timeToInput } from "@/lib/time";
import { BOOKING_MODE_INFO } from "@/lib/validation/property";
import { deletePhoto, uploadPhoto } from "../../../actions";
import {
  addSeasonalRate,
  addUnits,
  createBlockAction,
  deleteBlockAction,
  archiveUnit,
  archiveUnitType,
  deleteSeasonalRate,
  updateUnit,
  updateUnitType,
} from "../actions";
import { UnitTypeForm } from "../unit-type-form";
import { SeasonalRates } from "./seasonal-rates";
import { UnitsManager } from "./units-manager";
import { BlocksManager } from "./blocks-manager";
import { prisma } from "@/lib/db";
import { formatDay } from "@/lib/bookings/format";
import { todayLocal } from "@/lib/bookings/time";

export const metadata: Metadata = { title: "Type" };

type Params = PageProps<"/manage/properties/[propertyId]/unit-types/[unitTypeId]">["params"];

async function UnitTypeContent({ params }: { params: Params }) {
  const { propertyId, unitTypeId } = await params;
  const staff = await requirePermission("property.view", propertyId);
  const [unitType, settings] = await Promise.all([getUnitTypeDetail(propertyId, unitTypeId), getSettings()]);
  if (!unitType) notFound();

  const canEdit = can(staff, "property.edit", propertyId);
  const canBlock = can(staff, "booking.manage", propertyId);
  const blocks = await prisma.bookingItem.findMany({
    where: { kind: "BLOCK", unit: { unitTypeId: unitType.id }, endAt: { gte: new Date() } },
    include: { unit: { select: { name: true } } },
    orderBy: { startAt: "asc" },
  });
  const decimals = currencyDecimals(settings.currency);
  const money = (amount: bigint) => formatMoney(amount, settings.currency, settings.locale);
  const toInput = (amount: bigint | null) => (amount === null ? "" : moneyToInput(amount, decimals));
  const mode = BOOKING_MODE_INFO[unitType.bookingMode];

  return (
    <>
      <PageHeader
        back={{ href: `/manage/properties/${propertyId}`, label: unitType.property.name }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {unitType.name}
            {!unitType.isActive && <Badge variant="secondary">Not bookable</Badge>}
          </span>
        }
        description={`${mode.label} · ${money(unitType.baseRate)} per ${mode.one} · ${unitType.units.length} ${unitType.label.toLowerCase()}${unitType.units.length === 1 ? "" : "s"}`}
      />

      <div className="grid gap-6">
        <Section
          title={`${unitType.label}s`}
          description={`Each ${unitType.label.toLowerCase()} guests can book. A booking always holds one specific ${unitType.label.toLowerCase()}.`}
        >
          <UnitsManager
            unitTypeId={unitType.id}
            label={unitType.label}
            canEdit={canEdit}
            actions={{ add: addUnits, update: updateUnit, archive: archiveUnit }}
            units={unitType.units.map((u) => ({ id: u.id, name: u.name, notes: u.notes, isActive: u.isActive }))}
          />
        </Section>

        <Section title="Prices, guests & rules">
          <UnitTypeForm
            action={updateUnitType}
            currency={settings.currency}
            submitLabel="Save changes"
            readOnly={!canEdit}
            initial={{
              unitTypeId: unitType.id,
              name: unitType.name,
              label: unitType.label,
              bookingMode: unitType.bookingMode,
              description: unitType.description ?? "",
              baseCapacity: String(unitType.baseCapacity),
              maxCapacity: String(unitType.maxCapacity),
              baseRate: toInput(unitType.baseRate),
              weekendRate: toInput(unitType.weekendRate),
              extraPersonFee: unitType.extraPersonFee === 0n ? "" : toInput(unitType.extraPersonFee),
              minDuration: String(unitType.minDuration),
              maxDuration: unitType.maxDuration === null ? "" : String(unitType.maxDuration),
              openTime: unitType.openMinutes === null ? "08:00" : timeToInput(unitType.openMinutes),
              closeTime: unitType.closeMinutes === null ? "22:00" : timeToInput(unitType.closeMinutes),
              bufferMinutes: String(unitType.bufferMinutes),
              advanceNoticeHours: String(unitType.advanceNoticeHours),
              bookingWindowDays: String(unitType.bookingWindowDays),
              depositPercent: unitType.depositBasisPoints ? String(unitType.depositBasisPoints / 100) : "",
              depositDueDays: String(unitType.depositDueDays),
              isActive: unitType.isActive,
            }}
          />
        </Section>

        <Section title="Blocked dates" description="Blocked units can't be booked on those days.">
          <BlocksManager
            canEdit={canBlock}
            today={todayLocal(settings.timeZone)}
            actions={{ create: createBlockAction, remove: deleteBlockAction }}
            units={unitType.units.map((u) => ({ id: u.id, name: u.name }))}
            blocks={blocks.map((b) => ({
              id: b.id,
              unitName: b.unit.name,
              period: `${formatDay(b.startAt, settings.timeZone, settings.locale)} – ${formatDay(new Date(b.endAt.getTime() - 1), settings.timeZone, settings.locale)}`,
              reason: b.blockReason ?? "",
            }))}
          />
        </Section>

        <Section
          title="Special prices"
          description="Holiday and seasonal prices replace the normal price on those dates."
        >
          <SeasonalRates
            unitTypeId={unitType.id}
            per={mode.one}
            currency={settings.currency}
            canEdit={canEdit}
            actions={{ add: addSeasonalRate, remove: deleteSeasonalRate }}
            rates={unitType.seasonalRates.map((r) => ({
              id: r.id,
              name: r.name,
              dates: formatDateRange(r.startDate, r.endDate, settings.locale),
              rate: money(r.rate),
              weekendRate: r.weekendRate === null ? null : money(r.weekendRate),
            }))}
          />
        </Section>

        <Section title="Photos">
          <PhotoManager
            canEdit={canEdit}
            target={{ unitTypeId: unitType.id }}
            uploadAction={uploadPhoto}
            deleteAction={deletePhoto}
            photos={unitType.photos.map((p) => ({
              id: p.id,
              url: fileUrl(p.key),
              caption: p.caption,
              width: p.width,
              height: p.height,
            }))}
          />
        </Section>

        {canEdit && (
          <Section
            title="Archive this type"
            description="It disappears from lists and can no longer be booked. Past bookings keep their history."
          >
            <ActionForm action={archiveUnitType} hidden={{ unitTypeId: unitType.id }}>
              <ConfirmSubmit confirmText={`Archive “${unitType.name}” and all its units?`}>Archive type</ConfirmSubmit>
            </ActionForm>
          </Section>
        )}
      </div>
    </>
  );
}

export default function UnitTypePage({ params }: PageProps<"/manage/properties/[propertyId]/unit-types/[unitTypeId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UnitTypeContent params={params} />
    </Suspense>
  );
}
