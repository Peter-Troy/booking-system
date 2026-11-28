import Link from "next/link";
import type { DayList, DayRow } from "@/lib/dal/operations";
import { formatMoney } from "@/lib/money";
import { STATUS_LABELS, type BookingStatusValue } from "@/lib/bookings/status";

type Format = { timeZone: string; locale: string; currency: string };

function time(d: Date, f: Format) {
  return new Intl.DateTimeFormat(f.locale, { hour: "numeric", minute: "2-digit", timeZone: f.timeZone }).format(d);
}

function Rows({
  title,
  rows,
  when,
  f,
  showProperty,
}: {
  title: string;
  rows: DayRow[];
  when: (r: DayRow) => string;
  f: Format;
  showProperty: boolean;
}) {
  return (
    <div className="grid gap-1">
      <h4 className="text-sm font-semibold">
        {title} <span className="font-normal text-muted-foreground">({rows.length})</span>
      </h4>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">None</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.bookingId}-${r.unit}`} className="border-t align-top">
                <td className="w-20 py-1.5 pr-2 tabular-nums">{when(r)}</td>
                <td className="py-1.5 pr-2">
                  <Link href={`/manage/bookings/${r.bookingId}`} className="font-medium underline-offset-4 hover:underline print:no-underline">
                    {r.guestName}
                  </Link>
                  <span className="text-muted-foreground"> · {r.guestPhone}</span>
                  {r.notes && <div className="text-xs text-muted-foreground">{r.notes}</div>}
                </td>
                <td className="py-1.5 pr-2">
                  {r.unitType} · {r.unit}
                  {showProperty && <div className="text-xs text-muted-foreground">{r.property}</div>}
                  {r.eventType && <div className="text-xs text-muted-foreground">{r.eventType}</div>}
                </td>
                <td className="py-1.5 pr-2 text-muted-foreground">
                  {r.guests} guest{r.guests === 1 ? "" : "s"}
                  {r.status !== "CONFIRMED" && <div className="text-xs">{STATUS_LABELS[r.status as BookingStatusValue]}</div>}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {r.balance > 0n ? <span>{formatMoney(r.balance, f.currency, f.locale)} due</span> : <span className="text-muted-foreground">Paid</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function DayTables({ list, f, showProperty = false }: { list: DayList; f: Format; showProperty?: boolean }) {
  return (
    <div className="grid gap-4">
      <Rows title="Arriving" rows={list.arrivals} when={(r) => time(r.startAt, f)} f={f} showProperty={showProperty} />
      <Rows title="Leaving" rows={list.departures} when={(r) => time(r.endAt, f)} f={f} showProperty={showProperty} />
      <Rows
        title="Events"
        rows={list.events}
        when={(r) => `${time(r.startAt, f)}–${time(r.endAt, f)}`}
        f={f}
        showProperty={showProperty}
      />
    </div>
  );
}
