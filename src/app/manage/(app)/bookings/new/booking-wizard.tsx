"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { AlertTriangleIcon, CalculatorIcon, SearchIcon, UserIcon, XIcon } from "lucide-react";
import { initialFormState } from "@/lib/form";
import { cn } from "@/lib/utils";
import { FormFeedback, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/manage/form-parts";
import { EmptyState } from "@/components/manage/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createBookingAction,
  findCustomers,
  previewBookingAction,
  searchAction,
  type CustomerMatch,
  type PreviewState,
  type SearchResultView,
  type SearchState,
} from "../actions";

type Mode = "NIGHT" | "DAY" | "HOUR";

const MODE_TABS: { value: Mode; label: string; hint: string }[] = [
  { value: "NIGHT", label: "Overnight stay", hint: "Rooms and villas" },
  { value: "DAY", label: "Day use", hint: "Cottages, cabanas" },
  { value: "HOUR", label: "By the hour", hint: "Halls, gardens, events" },
];

function Hidden({ values }: { values: Record<string, string> }) {
  return (
    <>
      {Object.entries(values).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );
}

function CustomerPicker({ onPick, picked }: { onPick: (c: CustomerMatch | null) => void; picked: CustomerMatch | null }) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<CustomerMatch[]>([]);
  const [searching, startSearch] = useTransition();

  const tooShort = query.trim().length < 2;
  useEffect(() => {
    if (tooShort) return;
    const timer = setTimeout(() => startSearch(async () => setMatches(await findCustomers(query))), 250);
    return () => clearTimeout(timer);
  }, [query, tooShort]);

  if (picked) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-3">
        <UserIcon className="size-4 text-muted-foreground" />
        <div className="min-w-0 flex-1 text-sm">
          <div className="font-medium">{picked.name}</div>
          <div className="text-muted-foreground">
            {picked.phone}
            {picked.email && ` · ${picked.email}`} · {picked.bookings} previous booking{picked.bookings === 1 ? "" : "s"}
          </div>
        </div>
        {picked.noShowCount > 0 && (
          <Badge variant="destructive">
            {picked.noShowCount} no-show{picked.noShowCount === 1 ? "" : "s"}
          </Badge>
        )}
        {picked.blocked && <Badge variant="destructive">Blocked</Badge>}
        <Button type="button" variant="ghost" size="sm" onClick={() => onPick(null)}>
          <XIcon />
          Change
        </Button>
        <input type="hidden" name="customerId" value={picked.id} />
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Returning guest? Search by phone or name"
          className="pl-8"
          aria-label="Search existing guests"
        />
      </div>
      {!tooShort && (matches.length > 0 || searching) && (
        <ul className="divide-y rounded-lg border">
          {searching && matches.length === 0 && <li className="p-2 text-sm text-muted-foreground">Searching…</li>}
          {matches.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c)} className="flex w-full items-center gap-2 p-2 text-left text-sm hover:bg-muted">
                <span className="font-medium">{c.name}</span>
                <span className="text-muted-foreground">{c.phone}</span>
                {c.noShowCount > 0 && <Badge variant="destructive">{c.noShowCount} no-show</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SearchForm({
  state,
  action,
  properties,
  initialValues,
}: {
  state: SearchState;
  action: (fd: FormData) => void;
  properties: { id: string; name: string }[];
  initialValues: Record<string, string>;
}) {
  const v = state.values ?? initialValues;
  const [mode, setMode] = useState<Mode>((["NIGHT", "DAY", "HOUR"].includes(v.mode) ? v.mode : "NIGHT") as Mode);
  return (
    <form action={action} className="grid gap-4 rounded-xl border bg-card p-4 sm:p-6">
      <div className="grid gap-2 sm:grid-cols-3">
        {MODE_TABS.map((tab) => (
          <label key={tab.value} className={cn("cursor-pointer rounded-lg border p-3 text-sm", mode === tab.value && "border-primary bg-primary/5")}>
            <input type="radio" name="mode" value={tab.value} checked={mode === tab.value} onChange={() => setMode(tab.value)} className="sr-only" />
            <span className="block font-medium">{tab.label}</span>
            <span className="block text-muted-foreground">{tab.hint}</span>
          </label>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        {mode === "NIGHT" && (
          <>
            <TextField label="Check-in" name="checkIn" type="date" state={state} defaultValue={v.checkIn} required />
            <TextField label="Check-out" name="checkOut" type="date" state={state} defaultValue={v.checkOut} required />
          </>
        )}
        {mode === "DAY" && (
          <>
            <TextField label="First day" name="startDate" type="date" state={state} defaultValue={v.startDate} required />
            <TextField label="Last day" name="endDate" type="date" state={state} defaultValue={v.endDate} required />
          </>
        )}
        {mode === "HOUR" && (
          <>
            <TextField label="Date" name="date" type="date" state={state} defaultValue={v.date} required />
            <div className="grid grid-cols-2 gap-2">
              <TextField label="From" name="startTime" type="time" state={state} defaultValue={v.startTime ?? "18:00"} required />
              <TextField label="Until" name="endTime" type="time" state={state} defaultValue={v.endTime ?? "22:00"} required />
            </div>
          </>
        )}
        <TextField label="Guests" name="guests" type="number" min={1} state={state} defaultValue={v.guests ?? "2"} required />
        <SelectField
          label="Property"
          name="propertyId"
          state={state}
          defaultValue={v.propertyId ?? "all"}
          options={[{ value: "all", label: "All my properties" }, ...properties.map((p) => ({ value: p.id, label: p.name }))]}
        />
      </div>
      <FormFeedback state={state} />
      <div>
        <SubmitButton pendingText="Searching…">
          <SearchIcon />
          Find free {mode === "HOUR" ? "spaces" : mode === "DAY" ? "cottages" : "rooms"}
        </SubmitButton>
      </div>
    </form>
  );
}

function Results({
  results,
  selected,
  onSelect,
}: {
  results: SearchResultView[];
  selected: { unitTypeId: string; unitIds: string[] } | null;
  onSelect: (unitTypeId: string, unitIds: string[]) => void;
}) {
  if (results.length === 0) {
    return <EmptyState title="Nothing of this kind at these properties">Try another booking type or property.</EmptyState>;
  }
  return (
    <div className="grid gap-3">
      {results.map((r) => {
        const isSelected = selected?.unitTypeId === r.unitTypeId;
        const chosen = isSelected ? selected.unitIds : [];
        return (
          <div key={r.unitTypeId} className={cn("rounded-xl border bg-card p-4", isSelected && "border-primary ring-1 ring-primary/30")}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-xs text-muted-foreground">{r.propertyName}</div>
                <div className="font-semibold">{r.unitTypeName}</div>
                <div className="text-sm text-muted-foreground">
                  Up to {r.maxCapacity} guests · {r.freeUnits.length} free
                </div>
              </div>
              {r.price && (
                <div className="text-right">
                  <div className="text-lg font-semibold">{r.price}</div>
                  <div className="text-xs text-muted-foreground">for one {r.label.toLowerCase()}, before fees</div>
                </div>
              )}
            </div>
            {r.error && <p className="mt-2 text-sm text-destructive">{r.error}</p>}
            {r.problems.length > 0 && (
              <p className="mt-2 flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-400">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                {r.problems.join(" ")}
              </p>
            )}
            {r.freeUnits.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Fully booked for these dates.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {r.freeUnits.map((u) => {
                  const on = chosen.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onSelect(r.unitTypeId, on ? chosen.filter((id) => id !== u.id) : [...chosen, u.id])}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted",
                        on && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                      )}
                    >
                      {u.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PriceSummary({ state }: { state: PreviewState }) {
  if (!state.preview) return null;
  const p = state.preview;
  return (
    <div className="grid gap-1 rounded-lg border bg-muted/30 p-3 text-sm">
      {p.lines.map((l, i) => (
        <div key={i} className="flex justify-between gap-4">
          <span>{l.label}</span>
          <span className="tabular-nums">{l.amount}</span>
        </div>
      ))}
      {p.discount && (
        <div className="flex justify-between gap-4 text-emerald-700 dark:text-emerald-400">
          <span>Discount</span>
          <span className="tabular-nums">−{p.discount}</span>
        </div>
      )}
      {p.fees.map((f, i) => (
        <div key={i} className={cn("flex justify-between gap-4", f.inclusive && "text-muted-foreground")}>
          <span>{f.label}</span>
          <span className="tabular-nums">{f.inclusive ? f.amount : `+${f.amount}`}</span>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t pt-2 text-base font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{p.total}</span>
      </div>
      {p.deposit && <div className="text-muted-foreground">Deposit needed to confirm: {p.deposit}</div>}
      {p.problems.length > 0 && (
        <p className="mt-1 flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
          {p.problems.join(" ")}
        </p>
      )}
    </div>
  );
}

function DetailsForm({
  query,
  result,
  unitIds,
  currency,
  defaultHoldDate,
}: {
  query: Record<string, string>;
  result: SearchResultView;
  unitIds: string[];
  currency: string;
  defaultHoldDate: string;
}) {
  const [createState, createAction] = useActionState(createBookingAction, initialFormState);
  const [previewState, previewAction] = useActionState(previewBookingAction, initialFormState as PreviewState);
  const [customer, setCustomer] = useState<CustomerMatch | null>(null);
  const [status, setStatus] = useState<"CONFIRMED" | "PENDING">("CONFIRMED");
  const state = createState.status === "error" ? createState : previewState;
  const isEvent = query.mode === "HOUR";
  const chosenNames = result.freeUnits.filter((u) => unitIds.includes(u.id)).map((u) => u.name);

  return (
    <form className="grid gap-5 rounded-xl border bg-card p-4 sm:p-6">
      <Hidden values={{ ...query, propertyIdForBooking: result.propertyId }} />
      {unitIds.map((id) => (
        <input key={id} type="hidden" name="unitIds" value={id} />
      ))}

      <div>
        <h2 className="font-semibold">
          {result.unitTypeName}: {chosenNames.join(", ")}
        </h2>
        <p className="text-sm text-muted-foreground">{result.propertyName}</p>
      </div>

      <div className="grid gap-2">
        <span className="text-sm font-medium">Guest</span>
        <CustomerPicker picked={customer} onPick={setCustomer} />
        {!customer && (
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label="Name" name="customerName" state={state} required={!customer} maxLength={120} />
            <TextField label="Phone" name="customerPhone" type="tel" state={state} required={!customer} />
            <TextField label="Email (optional)" name="customerEmail" type="email" state={state} />
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <span className="text-sm font-medium">Came in by</span>
          <div className="flex gap-2">
            {(["PHONE", "WALK_IN"] as const).map((s) => (
              <label key={s} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
                <input type="radio" name="source" value={s} defaultChecked={(state.values?.source ?? "PHONE") === s} className="accent-primary" />
                {s === "PHONE" ? "Phone call" : "Walk-in"}
              </label>
            ))}
          </div>
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium">Status</span>
          <div className="flex flex-wrap gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
              <input type="radio" name="status" value="CONFIRMED" checked={status === "CONFIRMED"} onChange={() => setStatus("CONFIRMED")} className="accent-primary" />
              Confirmed
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
              <input type="radio" name="status" value="PENDING" checked={status === "PENDING"} onChange={() => setStatus("PENDING")} className="accent-primary" />
              Pencil booking (hold the dates)
            </label>
          </div>
        </div>
      </div>

      {status === "PENDING" && (
        <div className="grid gap-3 rounded-lg border border-dashed p-3 sm:grid-cols-3">
          <TextField label="Hold until (date)" name="holdDate" type="date" state={state} defaultValue={defaultHoldDate} />
          <TextField label="Time" name="holdTime" type="time" state={state} defaultValue="18:00" />
          <p className="text-sm text-muted-foreground sm:pt-6">If not confirmed by then, the dates open up again.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {isEvent && <TextField label="Event type" name="eventType" state={state} placeholder="Wedding, birthday, seminar…" />}
        <TextAreaField label="Notes" name="notes" state={state} rows={2} placeholder="Special requests, arrival time…" className={isEvent ? "" : "sm:col-span-2"} />
      </div>

      {result.addOns.length > 0 && (
        <div className="grid gap-2">
          <span className="text-sm font-medium">Extras</span>
          <div className="grid gap-2 sm:grid-cols-2">
            {result.addOns.map((a) => (
              <label key={a.id} className="flex items-center gap-3 rounded-lg border p-2 text-sm">
                <Input name={`addon_${a.id}`} type="number" min={0} max={100} defaultValue={state.values?.[`addon_${a.id}`] ?? "0"} className="w-16" aria-label={`Quantity of ${a.name}`} />
                <span className="flex-1">
                  {a.name}
                  <span className="block text-muted-foreground">
                    {a.price} {a.pricing}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={`Discount (${currency})`} name="discount" state={state} inputMode="decimal" placeholder="0.00" />
        <TextField label="Reason for discount" name="discountReason" state={state} className="sm:col-span-2" placeholder="e.g. Returning guest" />
      </div>

      {result.problems.length > 0 && (
        <label className="flex items-start gap-3 rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <input type="checkbox" name="ignoreRules" defaultChecked={state.values?.ignoreRules === "on"} className="mt-0.5 size-4 accent-primary" />
          <span>
            <span className="font-medium">Book anyway, outside the rules</span>
            <span className="block">{result.problems.join(" ")} This is noted in the change log.</span>
          </span>
        </label>
      )}

      <PriceSummary state={previewState} />
      <FormFeedback state={state} />

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" formAction={previewAction}>
          <CalculatorIcon />
          Show price
        </Button>
        <Button type="submit" formAction={createAction}>
          Save booking
        </Button>
      </div>
    </form>
  );
}

export function BookingWizard({
  properties,
  currency,
  defaultHoldDate,
  initialValues = {},
}: {
  properties: { id: string; name: string }[];
  currency: string;
  defaultHoldDate: string;
  initialValues?: Record<string, string>;
}) {
  const [searchState, search] = useActionState(searchAction, initialFormState as SearchState);
  // A selection only belongs to the search it was made in; a new search clears it.
  const [selection, setSelection] = useState<{ search: SearchState; unitTypeId: string; unitIds: string[] } | null>(null);
  const selected = selection?.search === searchState ? selection : null;
  const setSelected = (value: { unitTypeId: string; unitIds: string[] }) => setSelection({ search: searchState, ...value });

  const selectedResult = useMemo(
    () => searchState.results?.find((r) => r.unitTypeId === selected?.unitTypeId) ?? null,
    [searchState, selected],
  );

  return (
    <div className="grid gap-6">
      <SearchForm state={searchState} action={search} properties={properties} initialValues={initialValues} />
      {searchState.results && (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr] lg:items-start">
          <div className="grid gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">1. Choose what to book</h2>
            <Results results={searchState.results} selected={selected} onSelect={(unitTypeId, unitIds) => setSelected({ unitTypeId, unitIds })} />
          </div>
          <div className="grid gap-2 lg:sticky lg:top-20">
            <h2 className="text-sm font-semibold text-muted-foreground">2. Guest and details</h2>
            {selectedResult && selected && selected.unitIds.length > 0 && searchState.query ? (
              <DetailsForm
                key={`${selected.unitTypeId}:${selected.unitIds.join(",")}`}
                query={searchState.query}
                result={selectedResult}
                unitIds={selected.unitIds}
                currency={currency}
                defaultHoldDate={defaultHoldDate}
              />
            ) : (
              <EmptyState title="Pick a room or space">Tap one or more of the free units on the left.</EmptyState>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
