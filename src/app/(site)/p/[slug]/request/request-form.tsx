"use client";

import Script from "next/script";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Loader2Icon } from "lucide-react";
import { initialFormState, type FormState } from "@/lib/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, options: { sitekey: string }) => string; reset: (id?: string) => void };
  }
}

function Send() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
      {pending && <Loader2Icon className="animate-spin" />}
      Send booking request
    </Button>
  );
}

function FieldError({ state, name }: { state: FormState; name: string }) {
  const message = state.fieldErrors?.[name]?.[0];
  return message ? (
    <p id={`${name}-error`} className="text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

/** The "I'm not a robot" box (only when Turnstile keys are set on the server). */
function RobotCheck({ siteKey, resetKey }: { siteKey: string; resetKey: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  useEffect(() => {
    const tryRender = () => {
      if (!box.current || !window.turnstile) return false;
      if (widget.current === null) widget.current = window.turnstile.render(box.current, { sitekey: siteKey });
      else window.turnstile.reset(widget.current);
      return true;
    };
    if (tryRender()) return;
    const timer = setInterval(() => {
      if (tryRender()) clearInterval(timer);
    }, 300);
    return () => clearInterval(timer);
  }, [siteKey, resetKey]);
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" />
      <div ref={box} />
    </>
  );
}

export function RequestForm({
  action,
  hidden,
  addOns,
  defaults,
  askEventType,
  siteKey,
}: {
  action: Action;
  hidden: Record<string, string>;
  addOns: { id: string; name: string; price: string }[];
  defaults: { name?: string; email?: string; phone?: string };
  askEventType: boolean;
  siteKey: string | null;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const v = state.values ?? {};
  const field = (name: string) => ({
    "aria-invalid": Boolean(state.fieldErrors?.[name]) || undefined,
    "aria-describedby": `${name}-error`,
  });
  const chosenAddOns = new Set(v.addOns ? [v.addOns] : []);

  return (
    <form action={formAction} className="grid gap-4">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="customerName">Your name</Label>
          <Input id="customerName" name="customerName" autoComplete="name" required defaultValue={v.customerName ?? defaults.name} {...field("customerName")} />
          <FieldError state={state} name="customerName" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="customerPhone">Phone number</Label>
          <Input id="customerPhone" name="customerPhone" type="tel" autoComplete="tel" required defaultValue={v.customerPhone ?? defaults.phone} {...field("customerPhone")} />
          <FieldError state={state} name="customerPhone" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="customerEmail">Email</Label>
          <Input id="customerEmail" name="customerEmail" type="email" autoComplete="email" required defaultValue={v.customerEmail ?? defaults.email} {...field("customerEmail")} />
          <FieldError state={state} name="customerEmail" />
        </div>
        {askEventType && (
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="eventType">Type of event (optional)</Label>
            <Input id="eventType" name="eventType" placeholder="e.g. Wedding, birthday, seminar" defaultValue={v.eventType} />
          </div>
        )}
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="notes">Message (optional)</Label>
          <Textarea id="notes" name="notes" rows={3} placeholder="Arrival time, special requests…" defaultValue={v.notes} {...field("notes")} />
          <FieldError state={state} name="notes" />
        </div>
      </div>

      {addOns.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Extras (optional)</legend>
          {addOns.map((a) => (
            <label key={a.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="addOns" value={a.id} defaultChecked={chosenAddOns.has(a.id)} className="size-4 accent-primary" />
              <span className="flex-1">{a.name}</span>
              <span className="text-muted-foreground">{a.price}</span>
            </label>
          ))}
        </fieldset>
      )}

      <div className="grid gap-1">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="agree" required defaultChecked={v.agree === "on"} className="mt-0.5 size-4 accent-primary" />
          <span>I&apos;ve read the house rules and cancellation policy.</span>
        </label>
        <FieldError state={state} name="agree" />
      </div>

      {siteKey && <RobotCheck siteKey={siteKey} resetKey={state} />}

      {state.status === "error" && state.message && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {state.message}
        </p>
      )}
      <div className="grid gap-2">
        <Send />
        <p className="text-xs text-muted-foreground">
          Nothing is charged now. We hold the dates while we confirm, and you pay at the property.
        </p>
      </div>
    </form>
  );
}
