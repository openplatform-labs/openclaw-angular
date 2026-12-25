import { formatUiExternalText } from "@ui/lib/format-error.ts";
import type { ToastOptions } from "@ui/lib/toast.ts";

export type ToastCopy = {
  /** A Node is shown as it is; text is already redacted. */
  title: string | Node;
  description: string | undefined;
};

/** Without a description, the first sentence becomes the title and the rest the description. */
export function toastCopy({ message, description }: ToastOptions): ToastCopy {
  const formatted = description ? formatUiExternalText(description) : undefined;
  if (typeof message !== "string") {
    return { title: message, description: formatted };
  }
  const text = formatUiExternalText(message);
  const split = description ? null : /^(.+?[.!?])\s+(?=\p{Lu})(.+)$/su.exec(text);
  return split?.[1] && split[2]
    ? { title: split[1], description: formatUiExternalText(split[2]) }
    : { title: text, description: formatted };
}

export function toastLiveRegion({ severity }: ToastOptions) {
  return severity === "error"
    ? ({ role: "alert", live: "assertive" } as const)
    : ({ role: "status", live: "polite" } as const);
}

export function toastHasAction({ actionLabel, onAction }: ToastOptions): boolean {
  return Boolean(actionLabel && onAction);
}
