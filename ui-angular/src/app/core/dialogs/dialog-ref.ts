import {
  computed,
  InjectionToken,
  signal,
  untracked,
  type DestroyRef,
  type Signal,
  type TemplateRef,
  type Type,
} from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { I18nService } from "../i18n/i18n.service";

export type DialogContent = Type<unknown> | TemplateRef<unknown>;

export type DialogOwnerOptions = {
  /** Cancels the dialog when aborted, even during a submission. */
  signal?: AbortSignal;
  /** Cancels the dialog when the component or service that asked for it is destroyed. */
  destroyRef?: DestroyRef;
  /** Replaces the element that had focus on opening. Null leaves focus alone on closing. */
  returnFocus?: HTMLElement | null;
};

/** A second prompt of the same kind resolves as cancelled unless it asks to wait. */
export type DialogBusyOptions = { whenBusy?: "refuse" | "queue" };

export type ConfirmDialogSkipPreference = {
  label?: string;
  skipped: boolean;
  remember: () => void;
};

/** A view of the details, for what text cannot show. */
export type ConfirmDialogView = {
  readonly component: Type<unknown>;
  readonly inputs?: Record<string, unknown>;
};

export type ConfirmDialogDetails = string | TemplateRef<unknown> | ConfirmDialogView;

export type ConfirmDialogOptions = DialogOwnerOptions &
  DialogBusyOptions & {
    title: string;
    message: string;
    details?: ConfirmDialogDetails;
    confirmLabel: string;
    cancelLabel?: string;
    danger?: boolean;
    compact?: boolean;
    skipPreference?: ConfirmDialogSkipPreference;
    requiredAcknowledgement?: string;
    canConfirm?: () => boolean;
  };

export type ConfirmDialogChoiceOptions = ConfirmDialogOptions & {
  alternativeLabel: string;
  groupChoicesOnMobile?: boolean;
};

export type ConfirmDialogChoice = "confirm" | "alternative" | null;

/** The part of ApplicationGateway an input dialog follows. */
export type DialogGateway = {
  readonly snapshot: Pick<ApplicationGatewaySnapshot, "phase">;
  subscribe(listener: () => void): () => unknown;
};

export type InputDialogOptions = DialogOwnerOptions &
  DialogBusyOptions & {
    title: string;
    label?: string;
    defaultValue?: string;
    draftValue?: string;
    submitLabel?: string;
    cancelLabel?: string;
    /** Blocks submission while disconnected, unless canSubmit returns true. */
    gateway?: DialogGateway;
    requireValue?: boolean;
    requireChange?: boolean;
    canSubmit?: () => boolean;
    /** Resolves to null when saved, or to a message that keeps the dialog open. */
    submit?: (value: string) => Promise<string | null>;
  };

export type CustomDialogOptions<T, D = unknown> = DialogOwnerOptions & {
  /** The name of the dialog. A function when it changes with the content, from the signals it reads. */
  label: string | (() => string);
  description?: string;
  content: DialogContent | { load: () => Promise<DialogContent> };
  data?: D;
  /** The result when the dialog is dismissed, aborted or its owner is destroyed. */
  cancelValue: T;
  /** Return false to refuse a dismissal by the user. */
  canCancel?: () => boolean;
};

export type AnyDialogRef = ConfirmDialogRef | InputDialogRef | CustomDialogRef<unknown>;

/** The dialog a custom dialog's content belongs to. The rendering host provides it. */
export const DIALOG_REF = new InjectionToken<CustomDialogRef<unknown>>("DialogRef");

let nextDialogId = 1;

type DialogOutcome<T> = { resolve(value: T): void; reject(error: Error): void };

export abstract class DialogRef<T> {
  readonly id = nextDialogId++;
  readonly result: Promise<T>;
  /** Focused element on opening; focus returns there unless returnFocusOverride is set. */
  returnFocus: HTMLElement | null = null;
  returnFocusOverride: HTMLElement | null | undefined;

  readonly #settled = signal(false);
  readonly settled = this.#settled.asReadonly();
  readonly #cleanups: (() => void)[] = [];
  readonly #outcome: DialogOutcome<T>;

  protected constructor(
    readonly cancelValue: T,
    owner: DialogOwnerOptions,
  ) {
    let outcome!: DialogOutcome<T>;
    this.result = new Promise((resolve, reject) => {
      outcome = { resolve, reject };
    });
    this.#outcome = outcome;
    this.returnFocusOverride = owner.returnFocus;
  }

  /** Dismissal by the user. Returns false when the dialog refuses it. */
  cancel(): boolean {
    this.finish(this.cancelValue);
    return true;
  }

  /** Withdraws the dialog on behalf of its owner; cannot be refused. */
  abort(): void {
    this.finish(this.cancelValue);
  }

  finish(value: T): void {
    if (this.#settle()) {
      this.#outcome.resolve(value);
    }
  }

  /** Closes the dialog because its content could not be shown. */
  fail(error: unknown): void {
    if (this.#settle()) {
      this.#outcome.reject(
        error instanceof Error
          ? error
          : new Error("Couldn’t open this dialog. Try opening it again.", { cause: error }),
      );
    }
  }

  /** Runs once, before the result is delivered. */
  onSettled(cleanup: () => void): void {
    this.#cleanups.push(cleanup);
  }

  #settle(): boolean {
    return untracked(() => {
      if (this.#settled()) {
        return false;
      }
      this.#settled.set(true);
      for (const cleanup of this.#cleanups.splice(0)) {
        cleanup();
      }
      return true;
    });
  }
}

export class ConfirmDialogRef extends DialogRef<ConfirmDialogChoice> {
  readonly kind = "confirm";
  readonly title: string;
  readonly message: string;
  readonly details: ConfirmDialogDetails | undefined;
  readonly confirmLabel: string;
  readonly cancelLabel: Signal<string>;
  readonly alternativeLabel: string | undefined;
  readonly danger: boolean;
  /** Compact dialogs have no close button in the header. */
  readonly compact: boolean;
  readonly groupChoicesOnMobile: boolean;
  readonly requiredAcknowledgement: string | undefined;
  /** Undefined when the dialog does not offer to skip later confirmations. */
  readonly skipLabel: Signal<string> | undefined;

  readonly #options: ConfirmDialogOptions;
  readonly #acknowledged: ReturnType<typeof signal<boolean>>;
  readonly acknowledged: Signal<boolean>;
  readonly #skipRequested = signal(false);
  readonly skipRequested = this.#skipRequested.asReadonly();
  /** Enabled state of the confirm and alternative actions. */
  readonly canConfirm: Signal<boolean>;

  constructor(
    options: ConfirmDialogOptions & Partial<ConfirmDialogChoiceOptions>,
    i18n: I18nService,
  ) {
    super(null, options);
    this.#options = options;
    this.title = options.title;
    this.message = options.message;
    this.details = options.details || undefined;
    this.confirmLabel = options.confirmLabel;
    this.cancelLabel = computed(() => options.cancelLabel ?? i18n.t("common.cancel"));
    this.alternativeLabel = options.alternativeLabel || undefined;
    this.danger = options.danger ?? false;
    this.compact = options.compact ?? false;
    this.groupChoicesOnMobile = options.groupChoicesOnMobile ?? false;
    this.requiredAcknowledgement = options.requiredAcknowledgement || undefined;
    const skip = options.skipPreference;
    this.skipLabel =
      skip && !this.requiredAcknowledgement
        ? computed(() => skip.label ?? i18n.t("common.dontAskAgain"))
        : undefined;
    this.#acknowledged = signal(!this.requiredAcknowledgement);
    this.acknowledged = this.#acknowledged.asReadonly();
    this.canConfirm = computed(() => this.#allowed());
  }

  setAcknowledged(acknowledged: boolean): void {
    if (this.requiredAcknowledgement) {
      this.#acknowledged.set(acknowledged);
    }
  }

  setSkipRequested(requested: boolean): void {
    if (this.skipLabel) {
      this.#skipRequested.set(requested);
    }
  }

  confirm(): void {
    if (!this.#actionable()) {
      return;
    }
    if (untracked(this.#skipRequested)) {
      this.#options.skipPreference?.remember();
    }
    this.finish("confirm");
  }

  chooseAlternative(): void {
    if (this.alternativeLabel && this.#actionable()) {
      this.finish("alternative");
    }
  }

  #allowed(): boolean {
    return this.#acknowledged() && this.#options.canConfirm?.() !== false;
  }

  /** Asks canConfirm again: it may depend on state that no signal reports. */
  #actionable(): boolean {
    return untracked(() => !this.settled() && this.#allowed());
  }
}

type SubmissionFailure = { message: string; invalid: boolean };

export class InputDialogRef extends DialogRef<string | null> {
  readonly kind = "input";
  readonly title: string;
  /** Accessible name of the field and description of the dialog. */
  readonly label: string;
  /** False when the label would only repeat the title. */
  readonly labelVisible: boolean;
  readonly submitLabel: Signal<string>;
  readonly cancelLabel: Signal<string>;

  readonly #options: InputDialogOptions;
  readonly #value: ReturnType<typeof signal<string>>;
  readonly value: Signal<string>;
  readonly #saving = signal(false);
  readonly saving = this.#saving.asReadonly();
  readonly #failure = signal<SubmissionFailure | null>(null);
  readonly error = computed(() => this.#failure()?.message || null);
  readonly invalid = computed(() => this.#failure()?.invalid ?? false);
  readonly #focusRequests = signal(0);
  /** Rises after a failed submission, when focus belongs back in the field. */
  readonly focusRequests = this.#focusRequests.asReadonly();
  readonly #connected: () => boolean | undefined;
  readonly canSubmit: Signal<boolean>;

  constructor(options: InputDialogOptions, i18n: I18nService) {
    super(null, options);
    this.#options = options;
    this.title = options.title;
    this.label = options.label ?? options.title;
    this.labelVisible = Boolean(options.label) && options.label !== options.title;
    this.submitLabel = computed(() => options.submitLabel ?? i18n.t("common.save"));
    this.cancelLabel = computed(() => options.cancelLabel ?? i18n.t("common.cancel"));
    this.#value = signal(options.draftValue ?? options.defaultValue ?? "");
    this.value = this.#value.asReadonly();
    const { gateway } = options;
    if (gateway) {
      const snapshot = signal(gateway.snapshot);
      const stop = gateway.subscribe(() => untracked(() => snapshot.set(gateway.snapshot)));
      snapshot.set(gateway.snapshot);
      this.onSettled(() => void stop());
      this.#connected = () => snapshot().phase === "connected";
    } else {
      this.#connected = () => undefined;
    }
    this.canSubmit = computed(() => !this.#saving() && !this.#blocked(this.#value()));
  }

  setValue(value: string): void {
    if (!untracked(this.#saving)) {
      this.#value.set(value);
    }
  }

  /** An attempt in flight cannot be dismissed, because its outcome would be lost. */
  override cancel(): boolean {
    return untracked(this.#saving) ? false : super.cancel();
  }

  async submit(): Promise<void> {
    const raw = untracked(this.#value);
    if (untracked(() => this.settled() || this.#saving() || this.#blocked(raw))) {
      return;
    }
    const value = this.#entry(raw);
    const { submit } = this.#options;
    if (!submit) {
      this.finish(value);
      return;
    }
    this.#saving.set(true);
    this.#failure.set(null);
    let failure: SubmissionFailure;
    try {
      const message = await untracked(() => submit(value));
      if (message === null) {
        this.finish(value);
        return;
      }
      failure = { message, invalid: Boolean(message) };
    } catch (error) {
      if (untracked(this.settled)) {
        return;
      }
      failure = { message: formatUiError(error), invalid: true };
    } finally {
      this.#saving.set(false);
    }
    if (!untracked(this.settled)) {
      this.#failure.set(failure);
      this.#focusRequests.update((count) => count + 1);
    }
  }

  #entry(raw: string): string {
    return this.#options.requireValue ? raw.trim() : raw;
  }

  #blocked(raw: string): boolean {
    const value = this.#entry(raw);
    const connected = this.#connected();
    const admitted = this.#options.canSubmit?.();
    return (
      admitted === false ||
      (connected === false && admitted !== true) ||
      (this.#options.requireValue === true && !value.length) ||
      (this.#options.requireChange === true && value === (this.#options.defaultValue ?? ""))
    );
  }
}

export class CustomDialogRef<T, D = unknown> extends DialogRef<T> {
  readonly kind = "custom";
  readonly description: string;
  readonly data: D | undefined;
  readonly #content = signal<DialogContent | null>(null);
  /** Null while lazy content loads. */
  readonly content = this.#content.asReadonly();
  readonly #canCancel: (() => boolean) | undefined;
  readonly #label: CustomDialogOptions<T, D>["label"];

  constructor(options: CustomDialogOptions<T, D>) {
    super(options.cancelValue, options);
    this.#label = options.label;
    this.description = options.description ?? "";
    this.data = options.data;
    this.#canCancel = options.canCancel;
  }

  get label(): string {
    return typeof this.#label === "function" ? this.#label() : this.#label;
  }

  override cancel(): boolean {
    return untracked(() => this.#canCancel?.()) === false ? false : super.cancel();
  }

  async show(content: CustomDialogOptions<T, D>["content"]): Promise<void> {
    if (typeof content === "function" || !("load" in content)) {
      this.#content.set(content);
      return;
    }
    try {
      const loaded = await content.load();
      if (!untracked(this.settled)) {
        this.#content.set(loaded);
      }
    } catch (error) {
      this.fail(error);
    }
  }
}
