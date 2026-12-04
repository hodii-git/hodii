import { cloneElement, useState, type ReactElement, type ReactNode } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

type Words = { title: string; body?: ReactNode; confirmLabel?: string; cancelLabel?: string };

/** The "are you sure?" pop-up for anything that is removed for good. Controlled: the caller decides when it is open. */
export function ConfirmDialog({ open, onOpenChange, onConfirm, title, body, confirmLabel = "Delete", cancelLabel = "Keep it" }: Words & { open: boolean; onOpenChange: (o: boolean) => void; onConfirm: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {body && <AlertDialogDescription>{body}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction data-tone="solid-danger" onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Wraps any button: pressing it asks first, and only a yes runs `onConfirm`. */
export function ConfirmDelete({ children, onConfirm, ...words }: Words & { children: ReactElement<{ onClick?: (e: unknown) => void }>; onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {cloneElement(children, { onClick: () => setOpen(true) })}
      <ConfirmDialog open={open} onOpenChange={setOpen} onConfirm={onConfirm} {...words} />
    </>
  );
}
