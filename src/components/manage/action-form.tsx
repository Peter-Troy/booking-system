"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { initialFormState, type FormState } from "@/lib/form";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * A small form for one-click actions (show/hide, remove, turn on/off).
 * Results appear as toasts so the layout doesn't jump.
 */
export function ActionForm({
  action,
  hidden,
  children,
  className,
}: {
  action: Action;
  hidden: Record<string, string>;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const lastShown = useRef<FormState | null>(null);

  useEffect(() => {
    if (lastShown.current === state || !state.message) return;
    lastShown.current = state;
    if (state.status === "success") toast.success(state.message);
    if (state.status === "error") toast.error(state.message);
  }, [state]);

  return (
    <form action={formAction} className={className}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
    </form>
  );
}
