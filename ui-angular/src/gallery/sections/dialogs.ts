import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  viewChild,
  type ElementRef,
  type TemplateRef,
} from "@angular/core";
import { DIALOG_REF } from "../../app/core/dialogs/dialog-ref";
import { DialogService } from "../../app/core/dialogs/dialog.service";
import { SecretRevealService } from "../../app/core/dialogs/secret-reveal.service";
import { ToastService, type ToastOptions } from "../../app/core/toasts/toast.service";
import { CdsButton } from "../../app/shared/carbon/elements/button";
import { CdsDropdown, CdsDropdownItem } from "../../app/shared/carbon/elements/dropdown";
import { DialogHeader } from "../../app/shared/dialogs/dialog-header";
import { DialogHost, SecretRevealHost } from "../../app/shared/dialogs/dialog-host";
import { LazyElementModal } from "../../app/shared/dialogs/lazy-element-modal";
import { ModalActions } from "../../app/shared/dialogs/modal-actions";
import { ModalDialog } from "../../app/shared/dialogs/modal-dialog";
import { ToastHost } from "../../app/shared/dialogs/toast-host";
import { ToastNotice } from "../../app/shared/dialogs/toast-notice";
import type { LazyElementState } from "../../app/shared/ui/lazy-view-error";
import { GalleryState } from "../gallery-state";

const LONG =
  "A long message shows how text wraps in a narrow window, and that a dialog keeps its buttons in view while the message above them grows.";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What a page passes to DialogService.custom(). */
@Component({
  selector: "gallery-custom-content",
  imports: [CdsButton, DialogHeader, ModalActions],
  template: `
    <div class="oc-dialog">
      <openclaw-dialog-header [title]="ref.label" (closeRequest)="ref.cancel()" />
      <div class="oc-dialog__body">
        <div class="oc-dialog__rows">
          <div class="oc-dialog__row">
            <span class="oc-dialog__row-label">Session</span><span>Weekly report</span>
          </div>
          <div class="oc-dialog__row">
            <span class="oc-dialog__row-label">Worker</span><span>build-machine-2</span>
          </div>
        </div>
      </div>
      <openclaw-modal-actions class="oc-dialog__footer">
        <cds-button kind="secondary" size="md" (click)="ref.cancel()">Cancel</cds-button>
        <cds-button data-modal-primary-focus size="md" (click)="ref.finish(true)">Move</cds-button>
      </openclaw-modal-actions>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CustomContent {
  protected readonly ref = inject(DIALOG_REF);

  constructor() {
    inject(ModalDialog).width.set("400px");
  }
}

@Component({
  selector: "gallery-dialogs",
  imports: [
    CdsButton,
    CdsDropdown,
    CdsDropdownItem,
    DialogHeader,
    DialogHost,
    GalleryState,
    LazyElementModal,
    ModalActions,
    ModalDialog,
    SecretRevealHost,
    ToastHost,
    ToastNotice,
  ],
  template: `
    <gallery-state label="Modal">
      <div class="row">
        @for (kind of variants; track kind) {
          <button type="button" [id]="'modal-' + (kind || 'default')" (click)="variant.set(kind)">
            {{ kind || "default" }}
          </button>
        }
      </div>
    </gallery-state>

    <gallery-state label="Confirm and choice">
      <div class="row">
        <button type="button" id="confirm" (click)="confirm()">Confirm</button>
        <button type="button" id="confirm-danger" (click)="confirmDanger()">Danger, details</button>
        <button type="button" id="confirm-required" (click)="confirmRequired()">
          Acknowledgement
        </button>
        <button type="button" id="confirm-skip" (click)="confirmSkip()">Skip preference</button>
        <button type="button" id="confirm-compact" (click)="confirmCompact()">Compact</button>
        <button type="button" id="confirm-template" (click)="confirmTemplate()">
          Details with markup
        </button>
        <button type="button" id="choice" (click)="choice(false)">Choice</button>
        <button type="button" id="choice-grouped" (click)="choice(true)">Choice, grouped</button>
      </div>
      <ng-template #details>
        <ul>
          <li>Two files change</li>
          <li><strong>One session</strong> stops</li>
        </ul>
      </ng-template>
    </gallery-state>

    <gallery-state label="Input">
      <div class="row">
        <button type="button" id="input" (click)="input(null)">Label shown</button>
        <button type="button" id="input-required" (click)="inputRequired()">Required value</button>
        <button type="button" id="input-error" (click)="input('This name is already in use.')">
          Fails after a second
        </button>
        <button type="button" id="input-busy" (click)="input(undefined)">Never finishes</button>
      </div>
    </gallery-state>

    <gallery-state label="One-time secret">
      <div class="row">
        <button type="button" id="secret" (click)="secret(true)">With a secret</button>
        <button type="button" id="secret-none" (click)="secret(false)">Without a secret</button>
      </div>
    </gallery-state>

    <gallery-state label="Content of a page">
      <div class="row">
        <button type="button" id="custom" (click)="custom(0)">Loaded</button>
        <button type="button" id="custom-slow" (click)="custom(3000)">
          Loads for three seconds
        </button>
        <button type="button" id="custom-fails" (click)="customFails()">Does not load</button>
      </div>
    </gallery-state>

    <gallery-state label="Code of a dialog">
      <div class="row">
        <button type="button" id="lazy-loading" (click)="lazy.set(loading)">Is loading</button>
        <button type="button" id="lazy-error" (click)="lazy.set(failed)">Did not load</button>
      </div>
    </gallery-state>

    <gallery-state label="Toasts">
      <div class="row">
        @for (toast of toasts; track toast.message) {
          <button type="button" [id]="'toast-' + toast.severity" (click)="service.show(toast)">
            {{ toast.severity }}
          </button>
        }
        <button type="button" id="toast-stack" (click)="stack()">Five at once</button>
        <button type="button" id="toast-right" (click)="toastRight()">Top right</button>
        <button type="button" id="toast-anchored" (click)="toastAnchored()">On an element</button>
        <button type="button" id="toast-avatar" (click)="toastAvatar()">With an avatar</button>
      </div>
      <div #anchor class="anchor">Toasts can belong to an element.</div>
    </gallery-state>

    <gallery-state label="Notices in a page">
      <div class="notices">
        @for (toast of toasts; track toast.message) {
          <openclaw-toast-notice [options]="toast" />
        }
        <openclaw-toast-notice
          [options]="{ severity: 'error', message: 'The reply stopped.', description: long }"
        >
          <button toastAction type="button" class="app-toast__action">Retry</button>
        </openclaw-toast-notice>
      </div>
    </gallery-state>

    @if (variant() !== null) {
      <openclaw-modal-dialog
        id="gallery-modal"
        [class]="variant()!"
        label="A modal dialog"
        description="It shows the parts that every dialog is made of."
        (openChange)="$event || variant.set(null)"
      >
        <div class="oc-dialog" [class.surface]="variant() === 'palette'">
          <openclaw-dialog-header
            title="A modal dialog"
            description="It shows the parts that every dialog is made of."
            (closeRequest)="variant.set(null)"
          />
          <div class="oc-dialog__body">
            <p>{{ long }}</p>
            <cds-dropdown
              id="dropdown"
              titleText="Escape closes the open list first"
              label="Choose one"
              size="md"
            >
              <cds-dropdown-item value="a">First</cds-dropdown-item>
              <cds-dropdown-item value="b">Second</cds-dropdown-item>
            </cds-dropdown>
            <button type="button" id="nested-toast" (click)="stack()">Show toasts</button>
          </div>
          <openclaw-modal-actions class="oc-dialog__footer">
            <cds-button id="nested-close" kind="secondary" size="md" (click)="variant.set(null)"
              >Close</cds-button
            >
            <cds-button id="nested-confirm" size="md" (click)="confirm()">Open another</cds-button>
          </openclaw-modal-actions>
        </div>
      </openclaw-modal-dialog>
    }

    <openclaw-lazy-element-modal
      [state]="lazy()"
      (retry)="lazy.set(loading)"
      (dismiss)="lazy.set(undefined)"
    />
    <p id="outcome" role="status">{{ outcome() }}</p>
    <openclaw-dialog-host />
    <openclaw-secret-reveal-host />
    <openclaw-toast-host />
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .anchor {
      margin-block-start: var(--space-4);
      padding: var(--space-6);
      border: 1px dashed var(--border);
    }

    /* The palette variant leaves the surface to its content. */
    .surface {
      border-radius: var(--radius-lg);
      background: var(--popover);
    }

    .notices {
      display: grid;
      gap: var(--space-4);
      justify-items: start;
      max-width: 420px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class DialogsSection {
  private readonly dialogs = inject(DialogService);
  private readonly secrets = inject(SecretRevealService);
  protected readonly service = inject(ToastService);
  private readonly details = viewChild.required<TemplateRef<unknown>>("details");
  private readonly anchor = viewChild.required<ElementRef<HTMLElement>>("anchor");

  protected readonly long = LONG;
  protected readonly outcome = signal("");
  protected readonly loading: LazyElementState = {
    status: "loading",
    element: { label: "Move the session" },
  };
  protected readonly failed: LazyElementState = {
    status: "error",
    element: { label: "Move the session" },
    error: new Error("The network connection was lost."),
    stale: false,
  };
  protected readonly lazy = signal<LazyElementState | undefined>(undefined);
  protected readonly variant = signal<string | null>(null);
  protected readonly variants = [
    "",
    "fullscreen",
    "mobile-edge-to-edge",
    "drawer",
    "drawer drawer--floating",
    "palette",
  ];
  protected readonly toasts: readonly ToastOptions[] = [
    { severity: "success", message: "Saved" },
    { severity: "info", message: "A new version is ready. Restart when it suits you." },
    {
      severity: "warning",
      message: "The disk is almost full",
      description: LONG,
      actionLabel: "Show files",
      actionPrimary: true,
      onAction: () => this.outcome.set("Files"),
    },
    { severity: "error", message: "The gateway did not answer", description: "Try again later." },
    { severity: "progress", message: "Downloading the model", durationMs: null },
  ];

  protected confirm(): void {
    this.report(
      this.dialogs.confirm({
        title: "Archive this session?",
        message: "You can bring it back from the archive.",
        confirmLabel: "Archive",
      }),
    );
  }

  protected confirmDanger(): void {
    this.report(
      this.dialogs.confirm({
        title: "Delete this agent?",
        message: "This cannot be undone.\nIts files stay on the disk.",
        details: "agents/gardener/agent.json\nagents/gardener/sessions/*",
        confirmLabel: "Delete agent",
        danger: true,
      }),
    );
  }

  protected confirmRequired(): void {
    this.report(
      this.dialogs.confirm({
        title: "Remove the worker?",
        message: LONG,
        confirmLabel: "Remove",
        danger: true,
        requiredAcknowledgement: "I have copied the results from this worker",
      }),
    );
  }

  protected confirmSkip(): void {
    this.report(
      this.dialogs.confirm({
        title: "Stop the running reply?",
        message: "The text so far is kept.",
        confirmLabel: "Stop",
        skipPreference: { skipped: false, remember: () => undefined },
      }),
    );
  }

  protected confirmCompact(): void {
    this.report(
      this.dialogs.confirm({
        title: "Close this tab?",
        message: "Its draft is not saved.",
        confirmLabel: "Close tab",
        compact: true,
      }),
    );
  }

  protected confirmTemplate(): void {
    this.report(
      this.dialogs.confirm({
        title: "Update now?",
        message: "This happens during the update.",
        details: this.details(),
        confirmLabel: "Update",
      }),
    );
  }

  protected choice(groupChoicesOnMobile: boolean): void {
    this.report(
      this.dialogs.choice({
        title: "Delete this group?",
        message: "Its sessions can stay without a group.",
        alternativeLabel: "Delete group only",
        confirmLabel: "Delete everything",
        danger: true,
        groupChoicesOnMobile,
      }),
    );
  }

  /** With undefined, saving never ends. */
  protected input(error: string | null | undefined): void {
    this.report(
      this.dialogs.input({
        title: "Rename group",
        label: "Name of the group",
        defaultValue: "Reports",
        submit: async () => {
          await wait(error === undefined ? 1e8 : 1000);
          return error ?? null;
        },
      }),
    );
  }

  protected inputRequired(): void {
    this.report(this.dialogs.input({ title: "New group", requireValue: true }));
  }

  protected secret(shown: boolean): void {
    void this.secrets.show({
      title: shown ? "Device token" : "Token rotated",
      message: shown
        ? "Copy the token now. It is not shown again."
        : "The device received its new token by itself.",
      ...(shown && {
        secret: "example-3f9a1c7e5b2d4860-example-9c1e7a3b5d2f4680-example",
        callout: "Anyone with this token can use the device.",
        dismissHint: "Copy the token first, then confirm below.",
      }),
      note: "You can rotate the token again at any time.",
      acknowledgeLabel: shown ? "I have copied it" : "Close",
    });
  }

  protected custom(delay: number): void {
    const load = () => wait(delay).then(() => CustomContent);
    this.report(
      this.dialogs.custom<boolean>({
        label: "Move the session",
        content: delay ? { load } : CustomContent,
        cancelValue: false,
      }),
    );
  }

  protected customFails(): void {
    const load = () => Promise.reject(new Error("The dialog could not be loaded."));
    this.report(
      this.dialogs.custom({ label: "Never shown", content: { load }, cancelValue: false }),
    );
  }

  protected stack(): void {
    this.toasts.forEach((toast) => this.service.show(toast));
  }

  protected toastRight(): void {
    this.service.show({
      severity: "success",
      message: "Research finished",
      description: LONG,
      placement: "top-right",
      actionLabel: "Open",
      actionHref: "?section=dialogs",
      onAction: () => this.outcome.set("Opened"),
    });
  }

  protected toastAnchored(): void {
    this.service.show({
      severity: "info",
      message: "Copied to this area",
      anchor: this.anchor().nativeElement,
      durationMs: null,
    });
  }

  protected toastAvatar(): void {
    this.service.show({
      severity: undefined,
      message: "Gardener replied",
      avatar: { id: "gardener", name: "Gardener" },
      durationMs: null,
    });
  }

  private report(result: Promise<unknown>): void {
    result.then(
      (value) => this.outcome.set(String(value)),
      (error: unknown) => this.outcome.set(String(error)),
    );
  }
}
