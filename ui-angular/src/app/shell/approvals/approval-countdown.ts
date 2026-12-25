import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
  type Signal,
} from "@angular/core";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { formatCountdown } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../core/adapters/visible-clock";

registerEnglishCatalog(registerApprovalsEnglish);

const URGENT_MS = 60_000;

export function approvalRemainingLabel(expiresAtMs: number, nowMs: number): string {
  return expiresAtMs > nowMs
    ? t("execApproval.expiresIn", { time: formatCountdown(expiresAtMs, nowMs) })
    : t("execApproval.expired");
}

/** The time now, read again every second until the approval ends. Needs an injection context. */
export function createApprovalTime(expiresAtMs: () => number | undefined): Signal<number> {
  const ended = signal<number | undefined>(undefined);
  const now = createVisibleTime(1_000, {
    active: () => {
      const end = expiresAtMs();
      return end !== undefined && end !== ended() && end > Date.now();
    },
  });
  effect(() => {
    const end = expiresAtMs();
    if (end !== undefined && end <= now()) {
      ended.set(end);
    }
  });
  return now;
}

/** How long an approval still waits. With `role="timer"` it also gets the time as its name. */
@Component({
  selector: "openclaw-approval-countdown",
  template: "{{ text() }}",
  host: {
    "[attr.data-urgent]": 'urgent() ? "true" : null',
    "[attr.role]": "role()",
    "[attr.aria-label]": 'role() === "timer" ? label() : null',
    "[attr.title]": "titled() ? label() : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalCountdown {
  readonly expiresAtMs = input.required<number>();
  /** Only the time, without "expires in". */
  readonly compact = input(false, { transform: booleanAttribute });
  readonly role = input<string>();
  /** Shows the whole sentence as a tooltip. */
  readonly titled = input(false, { transform: booleanAttribute });

  private readonly now = createApprovalTime(() => this.expiresAtMs());
  protected readonly urgent = computed(() => this.expiresAtMs() - this.now() < URGENT_MS);
  protected readonly label = computed(() => approvalRemainingLabel(this.expiresAtMs(), this.now()));
  protected readonly text = computed(() =>
    this.compact() ? formatCountdown(this.expiresAtMs(), this.now()) : this.label(),
  );
}
