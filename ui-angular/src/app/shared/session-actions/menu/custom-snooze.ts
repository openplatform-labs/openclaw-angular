import { computed, signal } from "@angular/core";
import type { SessionMenuActions } from "@ui/components/session-menu-actions.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  localSnoozeInputValue,
  parseCustomSnooze,
  readCustomSnooze,
} from "@ui/lib/sessions/custom-snooze.ts";

type SnoozeActions = Pick<
  SessionMenuActions,
  "actionDisabled" | "actionExtraDisabled" | "customSnoozeKey" | "runAction"
>;

/** The small form for a date and time until which a session sleeps. */
export class CustomSnooze {
  readonly #open = signal(false);
  readonly #value = signal("");
  readonly #min = signal("");
  readonly #error = signal(false);

  readonly open = this.#open.asReadonly();
  /** For `<input type="datetime-local">`. */
  readonly value = this.#value.asReadonly();
  readonly min = this.#min.asReadonly();
  readonly error = computed(() =>
    this.#error() ? t("sessionsView.snoozeFutureRequired") : undefined,
  );
  readonly zone = computed(() =>
    t("sessionsView.snoozeLocalTime", {
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  );
  readonly disabled = computed(() =>
    this.actions.actionDisabled("snooze", this.actions.actionExtraDisabled("snooze")),
  );

  constructor(private readonly actions: SnoozeActions) {}

  /** Starts with the time chosen last, or in an hour. */
  show(): void {
    const now = Date.now();
    this.#error.set(false);
    this.#value.set(
      localSnoozeInputValue(
        new Date(readCustomSnooze(this.actions.customSnoozeKey) ?? now + 3_600_000),
      ),
    );
    this.#min.set(localSnoozeInputValue(new Date(now + 60_000)));
    this.#open.set(true);
  }

  close(): void {
    this.#open.set(false);
  }

  setValue(value: string): void {
    this.#value.set(value);
    this.#error.set(false);
  }

  /** False when the time is not in the future: focus the field. */
  submit(): boolean {
    const snoozedUntil = parseCustomSnooze(this.#value());
    if (snoozedUntil === null) {
      this.#error.set(true);
      return false;
    }
    if (!this.disabled()) {
      this.close();
      this.actions.runAction({ kind: "snooze", snoozedUntil, rememberCustom: true });
    }
    return true;
  }

  /** While the form is open its keys are not shortcuts of the menu. True for a key it used. */
  keydown(event: KeyboardEvent): boolean {
    if (!this.#open()) {
      return false;
    }
    if (event.key === "Tab") {
      event.stopPropagation();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
    return true;
  }
}
