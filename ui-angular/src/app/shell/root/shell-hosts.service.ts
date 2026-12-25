import { computed, inject, Injectable, linkedSignal, untracked, type Signal } from "@angular/core";
import type { BrowserSignInDialog } from "../../core/bootstrap/browser-sign-in";
import type { AnyDialogRef } from "../../core/dialogs/dialog-ref";
import { DialogService } from "../../core/dialogs/dialog.service";
import { SecretRevealService, type SecretReveal } from "../../core/dialogs/secret-reveal.service";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { injectGatewayConfirmation, type GatewayConfirmation } from "./gateway-confirmation";

/** One modal surface on top of the page. `key` stays the same while it is open. */
export type ShellModal =
  | { readonly kind: "dialog"; readonly key: string; readonly dialog: AnyDialogRef }
  | { readonly kind: "secret"; readonly key: string; readonly secret: SecretReveal }
  | { readonly kind: "gateway"; readonly key: string; readonly confirmation: GatewayConfirmation }
  | {
      readonly kind: "browser-sign-in";
      readonly key: string;
      readonly signIn: BrowserSignInDialog;
    };

/**
 * The modal surfaces that the root component draws. Their `openclaw-modal-dialog` pauses shortcuts
 * and swipes, and returns the focus. Toasts are not among them: their host uses ToastService and
 * moves into an open modal by itself.
 */
@Injectable({ providedIn: "root" })
export class ShellHostsService {
  readonly #dialogs = inject(DialogService);
  readonly #secrets = inject(SecretRevealService);
  readonly #browserSignIn = inject(APPLICATION_RUNTIME).browserSignIn;
  readonly #confirmation = injectGatewayConfirmation();
  readonly #secretKeys = new WeakMap<SecretReveal, string>();
  #lastSecretKey = 0;

  readonly #surfaces = computed<readonly ShellModal[]>(() => {
    const modals: ShellModal[] = this.#dialogs
      .dialogs()
      .map((dialog) => ({ kind: "dialog", key: `dialog-${dialog.id}`, dialog }));
    const secret = this.#secrets.current();
    if (secret) {
      modals.push({ kind: "secret", key: this.#secretKey(secret), secret });
    }
    const confirmation = this.#confirmation();
    if (confirmation) {
      modals.push({ kind: "gateway", key: "gateway", confirmation });
    }
    const signIn = this.#browserSignIn.dialog();
    if (signIn) {
      modals.push({ kind: "browser-sign-in", key: "browser-sign-in", signIn });
    }
    return modals;
  });
  /** Open surfaces, bottom to top: the one that opened last lies on top. */
  readonly modals: Signal<readonly ShellModal[]> = linkedSignal<
    readonly ShellModal[],
    readonly ShellModal[]
  >({
    source: this.#surfaces,
    computation: (surfaces, previous) => {
      const opened = new Map(surfaces.map((modal) => [modal.key, modal]));
      const kept = (previous?.value ?? []).flatMap(({ key }) => {
        const modal = opened.get(key);
        opened.delete(key);
        return modal ? [modal] : [];
      });
      return [...kept, ...opened.values()];
    },
  }).asReadonly();
  readonly active = computed(() => this.modals().at(-1) ?? null);
  /** Shows `dismissHint` of the secret: a dismissal would have lost it. */
  readonly secretDismissRefused = this.#secrets.dismissRefused;

  /** Escape, a click beside the surface or its close button. False when it has to stay open. */
  dismiss(modal: ShellModal): boolean {
    switch (modal.kind) {
      case "dialog":
        return modal.dialog.cancel();
      case "secret":
        return untracked(this.#secrets.current) !== modal.secret || this.#secrets.dismiss();
      case "gateway":
        modal.confirmation.cancel();
        return true;
      case "browser-sign-in":
        this.#browserSignIn.dismiss();
        return true;
    }
  }

  /** The button that says the person stored the secret. */
  acknowledgeSecret(modal: ShellModal & { readonly kind: "secret" }): void {
    if (untracked(this.#secrets.current) === modal.secret) {
      this.#secrets.acknowledge();
    }
  }

  signIn(): Promise<void> {
    return this.#browserSignIn.signIn();
  }

  checkSignIn(): Promise<void> {
    return this.#browserSignIn.check();
  }

  #secretKey(secret: SecretReveal): string {
    let key = this.#secretKeys.get(secret);
    if (!key) {
      this.#lastSecretKey += 1;
      key = `secret-${this.#lastSecretKey}`;
      this.#secretKeys.set(secret, key);
    }
    return key;
  }
}
