import {
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  Injectable,
  signal,
  untracked,
} from "@angular/core";
import { activeElement } from "@ui/components/focus-navigation.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { I18nService } from "../i18n/i18n.service";
import {
  ConfirmDialogRef,
  CustomDialogRef,
  InputDialogRef,
  type AnyDialogRef,
  type ConfirmDialogChoice,
  type ConfirmDialogChoiceOptions,
  type ConfirmDialogOptions,
  type CustomDialogOptions,
  type DialogBusyOptions,
  type DialogOwnerOptions,
  type DialogRef,
  type InputDialogOptions,
} from "./dialog-ref";

type PromptRef = ConfirmDialogRef | InputDialogRef;

/**
 * Owns which dialogs are open. A host component renders `dialogs` from bottom to top and calls
 * the methods of each entry; callers only await the promise.
 */
@Injectable({ providedIn: "root" })
export class DialogService {
  readonly #i18n = inject(I18nService);
  readonly #document = inject(DOCUMENT);
  readonly #dialogs = signal<readonly AnyDialogRef[]>([]);
  readonly #waiting = signal<readonly PromptRef[]>([]);
  #destroyed = false;

  /** Open dialogs, bottom to top. */
  readonly dialogs = this.#dialogs.asReadonly();
  readonly active = computed(() => this.#dialogs().at(-1) ?? null);
  readonly waitingCount = computed(() => this.#waiting().length);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.#destroyed = true;
      for (const dialog of [
        ...untracked(this.#waiting),
        ...untracked(this.#dialogs).toReversed(),
      ]) {
        dialog.abort();
      }
    });
  }

  confirm(options: ConfirmDialogOptions): Promise<boolean> {
    if (
      options.skipPreference?.skipped &&
      !options.requiredAcknowledgement &&
      untracked(() => options.canConfirm?.()) !== false
    ) {
      return Promise.resolve(true);
    }
    return this.#confirm(options).then((result) => result === "confirm");
  }

  choice(options: ConfirmDialogChoiceOptions): Promise<ConfirmDialogChoice> {
    return this.#confirm(options);
  }

  /** Resolves to the entered value, or to null when cancelled. */
  input(options: InputDialogOptions): Promise<string | null> {
    return this.#prompt("input", options, () => new InputDialogRef(options, this.#i18n));
  }

  /** Opens on top of any other dialog. Rejects when lazy content cannot be loaded. */
  custom<T, D = unknown>(options: CustomDialogOptions<T, D>): Promise<T> {
    return this.openCustom(options).result;
  }

  /** Like custom, for callers that finish the dialog themselves. */
  openCustom<T, D = unknown>(options: CustomDialogOptions<T, D>): CustomDialogRef<T, D> {
    return untracked(() => {
      const dialog = new CustomDialogRef(options);
      if (this.#retired(options)) {
        dialog.abort();
        return dialog;
      }
      this.#bindOwner(dialog, options);
      this.#present(dialog, this.#focusedElement());
      void dialog.show(options.content);
      return dialog;
    });
  }

  #confirm(
    options: ConfirmDialogOptions & Partial<ConfirmDialogChoiceOptions>,
  ): Promise<ConfirmDialogChoice> {
    return this.#prompt("confirm", options, () => new ConfirmDialogRef(options, this.#i18n));
  }

  #prompt<T>(
    kind: PromptRef["kind"],
    options: DialogOwnerOptions & DialogBusyOptions,
    create: () => PromptRef & DialogRef<T>,
  ): Promise<T | null> {
    return untracked((): Promise<T | null> => {
      const busy = this.#dialogs().some((dialog) => dialog.kind === kind);
      if (this.#retired(options) || (busy && options.whenBusy !== "queue")) {
        return Promise.resolve(null);
      }
      const dialog = create();
      this.#bindOwner(dialog, options);
      if (busy) {
        this.#waiting.update((waiting) => [...waiting, dialog]);
      } else {
        this.#present(dialog, this.#focusedElement());
      }
      return dialog.result;
    });
  }

  #present(dialog: AnyDialogRef, returnFocus: HTMLElement | null): void {
    dialog.returnFocus = returnFocus;
    this.#dialogs.update((dialogs) => [...dialogs, dialog]);
  }

  #bindOwner(dialog: AnyDialogRef, { signal: abort, destroyRef }: DialogOwnerOptions): void {
    const cancel = () => dialog.abort();
    if (abort) {
      dialog.onSettled(listen(abort, "abort", cancel, { once: true }));
    }
    if (destroyRef) {
      dialog.onSettled(destroyRef.onDestroy(cancel));
    }
    dialog.onSettled(() => this.#release(dialog));
  }

  #release(dialog: AnyDialogRef): void {
    if (untracked(this.#waiting).some((waiting) => waiting === dialog)) {
      this.#waiting.update((waiting) => waiting.filter((candidate) => candidate !== dialog));
      return;
    }
    this.#dialogs.update((dialogs) => dialogs.filter((candidate) => candidate !== dialog));
    const next = untracked(this.#waiting).find((waiting) => waiting.kind === dialog.kind);
    if (next && !this.#destroyed) {
      this.#waiting.update((waiting) => waiting.filter((candidate) => candidate !== next));
      // Focus is still inside the closing dialog, so the next one returns it where that one would.
      this.#present(
        next,
        dialog.returnFocusOverride === undefined ? dialog.returnFocus : dialog.returnFocusOverride,
      );
    }
  }

  #retired({ signal: abort, destroyRef }: DialogOwnerOptions): boolean {
    return this.#destroyed || Boolean(abort?.aborted) || Boolean(destroyRef?.destroyed);
  }

  #focusedElement(): HTMLElement | null {
    return activeElement(this.#document.body);
  }
}
