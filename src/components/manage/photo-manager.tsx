"use client";

import { useActionState, useEffect, useRef } from "react";
import { Trash2Icon, UploadIcon } from "lucide-react";
import { initialFormState, type FormState } from "@/lib/form";
import { Input } from "@/components/ui/input";
import { ActionForm } from "./action-form";
import { ConfirmSubmit } from "./confirm-submit";
import { FormFeedback, SubmitButton } from "./form-parts";
import { EmptyState } from "./page-header";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export type PhotoItem = { id: string; url: string; caption: string | null; width: number; height: number };

export function PhotoManager({
  photos,
  canEdit,
  target,
  uploadAction,
  deleteAction,
}: {
  photos: PhotoItem[];
  canEdit: boolean;
  target: { propertyId: string } | { unitTypeId: string };
  uploadAction: Action;
  deleteAction: Action;
}) {
  const [state, formAction] = useActionState(uploadAction, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <div className="grid gap-4">
      {photos.length === 0 ? (
        <EmptyState title="No photos yet">Photos appear on your booking website. Add a few good ones.</EmptyState>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo) => (
            <li key={photo.id} className="group relative overflow-hidden rounded-lg border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- photos are already resized on upload */}
              <img
                src={photo.url}
                alt={photo.caption ?? ""}
                width={photo.width}
                height={photo.height}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
              {photo.caption && <p className="truncate px-2 py-1 text-xs text-muted-foreground">{photo.caption}</p>}
              {canEdit && (
                <ActionForm action={deleteAction} hidden={{ photoId: photo.id }} className="absolute right-2 top-2">
                  <ConfirmSubmit confirmText="Remove this photo?" size="xs">
                    <Trash2Icon />
                    <span className="sr-only">Remove photo</span>
                  </ConfirmSubmit>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <form ref={formRef} action={formAction} className="grid gap-3 rounded-lg border border-dashed p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          {"propertyId" in target ? (
            <input type="hidden" name="propertyId" value={target.propertyId} />
          ) : (
            <input type="hidden" name="unitTypeId" value={target.unitTypeId} />
          )}
          <label className="grid gap-1.5 text-sm font-medium">
            Photo (JPG, PNG or WebP, up to 8 MB)
            <Input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" required />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Caption (optional)
            <Input name="caption" maxLength={200} placeholder="e.g. View from the balcony" />
          </label>
          <SubmitButton pendingText="Uploading…">
            <UploadIcon />
            Upload
          </SubmitButton>
          <div className="sm:col-span-3">
            <FormFeedback state={state} />
          </div>
        </form>
      )}
    </div>
  );
}
