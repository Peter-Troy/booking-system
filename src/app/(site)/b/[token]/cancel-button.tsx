"use client";

import { useActionState, useState } from "react";
import { initialFormState, type FormState } from "@/lib/form";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/manage/form-parts";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function CancelBooking({ token, deadline, action }: { token: string; deadline: string; action: Action }) {
  const [asking, setAsking] = useState(false);
  const [state, formAction] = useActionState(action, initialFormState);
  if (state.status === "success") return <p className="text-sm font-medium">{state.message}</p>;
  return (
    <div className="grid gap-2 print:hidden">
      {!asking ? (
        <div>
          <Button type="button" variant="outline" onClick={() => setAsking(true)}>
            Cancel this booking
          </Button>
          <p className="mt-1 text-xs text-muted-foreground">You can cancel online until {deadline}.</p>
        </div>
      ) : (
        <form action={formAction} className="grid gap-2 rounded-lg border border-dashed p-3">
          <input type="hidden" name="token" value={token} />
          <p className="text-sm">Cancel this booking? The dates will be released and this can&apos;t be undone.</p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton variant="destructive" pendingText="Cancelling…">
              Yes, cancel it
            </SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
              Keep my booking
            </Button>
          </div>
        </form>
      )}
      {state.status === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
    </div>
  );
}
