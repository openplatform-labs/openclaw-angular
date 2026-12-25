import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import { clawNameFromHostname } from "@ui/components/openclaw-id/claw-name.ts";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import {
  downloadRecoveryKit,
  printRecoveryKit,
  recoveryKitCopyText,
  type RecoveryKitDetails,
} from "@ui/lib/openclaw-id/kit-export.ts";
import { openClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { showToast } from "@ui/lib/toast.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Button } from "../../../../shared/ui/button";
import { Checkbox } from "../../../../shared/ui/checkbox";
import { OnePasswordKitSave } from "./onepassword-kit-save";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

/**
 * A new recovery kit, which is shown this once. The person saves it and says so; then a button with
 * `type="submit" form="openclaw-recovery-kit"` goes on:
 *
 *     <app-recovery-kit [details]="kit" [accountEmail]="email" [(saved)]="saved" (continued)="next()" />
 *
 * It is a form with a user name and a new password, so that password managers offer to save the
 * code. That needs native fields: they do not look into Carbon elements.
 */
@Component({
  selector: "app-recovery-kit",
  imports: [Button, Checkbox, IconDirective, OnePasswordKitSave, TranslatePipe],
  template: `
    @let kit = details();
    <app-onepassword-kit-save [details]="kit" [accountEmail]="accountEmail()" />
    <form
      id="openclaw-recovery-kit"
      name="openclaw-recovery-kit"
      [attr.aria-label]="'openclawId.kitTitle' | t"
      (submit)="submit($event)"
    >
      <div class="kit">
        <div class="code">
          <label for="openclaw-recovery-kit-password">{{ "openclawId.kitRecoveryCode" | t }}</label>
          <div class="field">
            <input
              id="openclaw-recovery-kit-password"
              name="password"
              autocomplete="new-password"
              readonly
              spellcheck="false"
              [type]="shown() ? 'text' : 'password'"
              [value]="kit.kit.text"
            />
            <button
              appButton
              type="button"
              kind="tertiary"
              aria-controls="openclaw-recovery-kit-password"
              (click)="shown.set(!shown())"
            >
              {{ (shown() ? "openclawId.kitHideCode" : "openclawId.kitShowCode") | t }}
            </button>
          </div>
          <p class="hint">{{ "openclawId.kitPasswordManagerHint" | t }}</p>
        </div>
        <div class="oc-dialog__rows">
          <label class="oc-dialog__row">
            <span class="oc-dialog__row-label">{{ "openclawId.kitAccount" | t }}</span>
            <input
              id="openclaw-recovery-kit-username"
              class="account"
              name="username"
              type="text"
              autocomplete="username"
              readonly
              [value]="username()"
            />
          </label>
          <div class="oc-dialog__row">
            <span class="oc-dialog__row-label">{{ "openclawId.kitOwnerFingerprint" | t }}</span>
            <span>{{ kit.kit.rootFingerprint }}</span>
          </div>
          <div class="oc-dialog__row">
            <span class="oc-dialog__row-label">{{ "openclawId.kitClaw" | t }}</span>
            <span>https://{{ kit.hostname }}</span>
          </div>
          <div class="oc-dialog__row">
            <span class="oc-dialog__row-label">{{ "openclawId.kitCreated" | t }}</span>
            <span>{{ kit.createdAt.toLocaleDateString() }}</span>
          </div>
        </div>
      </div>
      <p class="warning">{{ "openclawId.kitWarning" | t }}</p>
      <div class="actions">
        <button appButton type="button" kind="tertiary" (click)="download()">
          @if (downloaded()) {
            <svg class="exported" [appIcon]="checkmark"></svg>
          }
          {{ "openclawId.downloadKit" | t }}
        </button>
        <button appButton type="button" kind="tertiary" (click)="print()">
          @if (printed()) {
            <svg class="exported" [appIcon]="checkmark"></svg>
          }
          {{ "openclawId.printKit" | t }}
        </button>
        <button appButton type="button" kind="tertiary" (click)="copy($event, copyLabel)">
          <span #copyLabel role="status">{{ "common.copy" | t }}</span>
        </button>
      </div>
      <app-checkbox [label]="'openclawId.kitSaved' | t" [(checked)]="saved" />
    </form>
  `,
  // The card of ui/src/components/openclaw-id/recovery-kit.css.
  styles: `
    :host,
    form,
    .kit,
    .code {
      display: grid;
      min-width: 0;
    }

    :host,
    form {
      gap: 16px;
    }

    p {
      margin: 0;
    }

    .kit {
      gap: 12px;
      padding: 14px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--secondary);
    }

    .code {
      gap: 6px;
    }

    .code > label {
      color: var(--text-strong);
      font-size: var(--control-ui-text-sm);
      font-weight: 500;
    }

    .field {
      display: flex;
      gap: 8px;
      align-items: stretch;

      > input {
        flex: 1;
        min-width: 0;
        min-height: 40px;
        padding: 0 12px;
        border: 1px solid var(--cds-border-strong);
        border-radius: var(--field-radius);
        background: var(--cds-field);
        color: var(--cds-text-primary);
        font-family: var(--mono);
        font-size: var(--control-ui-text-sm);
        letter-spacing: 0.04em;
        text-overflow: ellipsis;

        &:focus-visible {
          outline: 2px solid var(--ring);
          outline-offset: -2px;
        }
      }

      > button {
        min-width: 72px;
      }
    }

    .hint {
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      line-height: 16px;
    }

    .oc-dialog__rows {
      gap: 0;
    }

    .oc-dialog__row {
      min-height: 26px;

      > :last-child {
        min-width: 0;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
    }

    .account {
      flex: 1;
      padding: 0;
      border: 0;
      border-radius: 2px;
      background: transparent;
      color: inherit;
      font: inherit;
      text-overflow: ellipsis;

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: 2px;
      }
    }

    .warning {
      font-size: var(--control-ui-text-sm);
      line-height: 1.5;
      text-wrap: pretty;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .exported {
      color: var(--ok);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecoveryKit {
  readonly details = input.required<RecoveryKitDetails>();
  readonly accountEmail = input<string | null>();
  readonly saved = model(false);
  /** The person saved the kit and submitted. It fires once. */
  readonly continued = output();

  protected readonly shown = signal(false);
  protected readonly downloaded = signal(false);
  protected readonly printed = signal(false);
  protected readonly checkmark = checkmark;
  protected readonly username = computed(
    () =>
      this.accountEmail() ||
      t("openclawId.kitAccountFallback", { name: clawNameFromHostname(this.details().hostname) }),
  );

  /** Lets password managers see the whole submit event before the fields go away. */
  readonly #afterSubmit = new MessageChannel();
  #over = false;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const stop = listen(this.#afterSubmit.port1, "message", () => this.continued.emit(), {
      once: true,
    });
    this.#afterSubmit.port1.start();
    inject(DestroyRef).onDestroy(() => {
      this.#over = true;
      stop();
      this.#afterSubmit.port1.close();
      this.#afterSubmit.port2.close();
      for (const field of host.querySelectorAll<HTMLInputElement>("input[name]")) {
        field.value = "";
        field.defaultValue = "";
        if (field.name === "password") {
          field.type = "password";
        }
      }
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.#over || !this.saved()) {
      return;
    }
    this.#over = true;
    this.#afterSubmit.port2.postMessage(null);
  }

  protected download(): Promise<void> {
    return this.#save(() => {
      downloadRecoveryKit(this.details());
      this.downloaded.set(true);
      return true;
    });
  }

  protected print(): Promise<void> {
    return this.#save(() => {
      const printed = printRecoveryKit(this.details());
      this.printed.update((before) => before || printed);
      return printed;
    });
  }

  protected copy(event: Event, label: HTMLElement): Promise<void> {
    return this.#save(() =>
      handleCopyButton(event, recoveryKitCopyText(this.details()), t("common.copy"), { label }),
    );
  }

  async #save(action: () => boolean | Promise<boolean>): Promise<void> {
    try {
      if (!(await action())) {
        showToast({ severity: "error", message: t("openclawId.kitActionUnavailable") });
      }
    } catch (error) {
      showToast({ severity: "error", message: openClawIdUiError(error, "saveKit").message });
    }
  }
}
