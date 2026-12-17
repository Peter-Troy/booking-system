"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { AlertTriangleIcon, CheckCircle2Icon, Loader2Icon, XCircleIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { importAction, type ImportState } from "./actions";

function Submit({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending && <Loader2Icon className="animate-spin" />}
      {children}
    </Button>
  );
}

function StartOver({ action, label = "Start over" }: { action: (formData: FormData) => void; label?: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="intent" value="reset" />
      <Button type="submit" variant="ghost">
        {label}
      </Button>
    </form>
  );
}

export function ImportWizard() {
  const [state, action] = useActionState<ImportState, FormData>(importAction, { status: "idle" });

  if (state.status === "done") {
    return (
      <div className="grid gap-4">
        <Alert>
          <CheckCircle2Icon />
          <AlertTitle>
            Imported {state.imported.length} booking{state.imported.length === 1 ? "" : "s"}
          </AlertTitle>
          <AlertDescription>
            {state.skipped > 0 && <p>{state.skipped} row{state.skipped === 1 ? " was" : "s were"} skipped because of problems. Fix them and import the file again; rows already imported will be recognised and skipped.</p>}
            <p>They are on the calendar now. No emails were sent to guests.</p>
          </AlertDescription>
        </Alert>
        {state.failed.length > 0 && (
          <Alert variant="destructive">
            <XCircleIcon />
            <AlertTitle>Needs your attention</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {state.failed.map((f, i) => (
                  <li key={i}>
                    Row {f.line}: {f.error}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        {state.imported.length > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm">
            {state.imported.map((b) => (
              <li key={b.id}>
                <Link href={`/manage/bookings/${b.id}`} className="font-mono underline underline-offset-4">
                  {b.ref}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Link href="/manage/calendar" className="inline-flex h-9 items-center rounded-lg border px-3 text-sm font-medium hover:bg-muted">
            Open the calendar
          </Link>
          <StartOver action={action} label="Import another file" />
        </div>
      </div>
    );
  }

  if (state.status === "preview") {
    const problems = state.rows.length - state.ready;
    return (
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            <strong>{state.fileName}</strong>: {state.rows.length} row{state.rows.length === 1 ? "" : "s"} ·{" "}
            <span className="text-emerald-700 dark:text-emerald-400">{state.ready} ready</span>
            {problems > 0 && (
              <>
                {" "}· <span className="text-destructive">{problems} with problems</span>
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <StartOver action={action} />
            {state.ready > 0 && (
              <form action={action}>
                <input type="hidden" name="intent" value="import" />
                <input type="hidden" name="csv" value={state.text} />
                <Submit>
                  Import {state.ready} booking{state.ready === 1 ? "" : "s"}
                </Submit>
              </form>
            )}
          </div>
        </div>
        {problems > 0 && (
          <p className="text-sm text-muted-foreground">
            Rows with problems are left out. You can import the ready rows now, fix the rest in your spreadsheet, and import the file again later: rows already imported are recognised and skipped.
          </p>
        )}
        {state.unknownColumns.length > 0 && (
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>Some columns were not used</AlertTitle>
            <AlertDescription>{state.unknownColumns.join(", ")}. Rename them like the template if they should be imported.</AlertDescription>
          </Alert>
        )}
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">Row</TableHead>
                <TableHead>Booking</TableHead>
                <TableHead>Guest</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead>Check</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.rows.map((row) => (
                <TableRow key={row.line} className={row.ready ? undefined : "bg-destructive/5"}>
                  <TableCell className="tabular-nums text-muted-foreground">{row.line}</TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium">
                      {row.property} · {row.unit}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {row.when} · {row.status}
                    </div>
                  </TableCell>
                  <TableCell>{row.guest}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.total}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.paid}</TableCell>
                  <TableCell className="max-w-sm whitespace-normal text-sm">
                    {row.ready ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2Icon className="size-4" /> Ready
                      </span>
                    ) : (
                      <ul className="grid gap-0.5 text-destructive">
                        {row.errors.map((e) => (
                          <li key={e}>{e}</li>
                        ))}
                      </ul>
                    )}
                    {row.warnings.length > 0 && (
                      <ul className="mt-1 grid gap-0.5 text-xs text-muted-foreground">
                        {row.warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="intent" value="preview" />
      <div className="grid gap-1.5">
        <Label htmlFor="file">CSV file</Label>
        <Input id="file" name="file" type="file" accept=".csv,text/csv" required className="max-w-md" />
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      <div>
        <Submit>Check the file</Submit>
      </div>
      <p className="text-xs text-muted-foreground">Nothing is saved yet: you&apos;ll see every row first.</p>
    </form>
  );
}
