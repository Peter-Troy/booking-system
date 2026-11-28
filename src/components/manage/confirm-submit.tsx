"use client";

import { useFormStatus } from "react-dom";
import { Loader2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** A submit button that asks "are you sure?" first. For removing or deactivating things. */
export function ConfirmSubmit({
  children,
  confirmText,
  variant = "destructive",
  size = "sm",
}: {
  children: ReactNode;
  confirmText: string;
  variant?: "destructive" | "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "xs";
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant={variant}
      size={size}
      disabled={pending}
      onClick={(event) => {
        if (!window.confirm(confirmText)) event.preventDefault();
      }}
    >
      {pending && <Loader2Icon className="animate-spin" />}
      {children}
    </Button>
  );
}
