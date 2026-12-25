import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  viewChild,
} from "@angular/core";
import link from "@carbon/icons/es/link/16.js";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { DialogHeader } from "../../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { Button } from "../../../../shared/ui/button";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { OpenClawIdErrorMessage } from "../../account/dialogs/error-message";
import { showOpenClawIdDialog } from "../../account/dialogs/open-dialog";
import { SetupProfileNotice } from "../../account/setup-profile-notice";
import { keepDialogFocus } from "../../people/keep-dialog-focus";
import { RecoveryKit } from "../kit/recovery-kit";
import { ClawNameStep } from "./claw-name-step";
import { LinkProgress } from "./link-progress";
import {
  MakeReachableState,
  type MakeReachableOptions,
  type MakeReachableServices,
} from "./make-reachable.state";
import { SetupMotion } from "./setup-motion";

/** Names this Claw, hands over its recovery kit and links it to a public address. */
@Component({
  selector: "app-make-reachable-dialog",
  imports: [
    Button,
    ClawNameStep,
    DialogHeader,
    IconDirective,
    InlineAlert,
    LinkProgress,
    ModalActions,
    OpenClawIdErrorMessage,
    RecoveryKit,
    SetupProfileNotice,
    TranslatePipe,
  ],
  template: `
    @let step = setup.step();
    <div class="oc-dialog openclaw-id-setup" [attr.data-noclose]="held() ? '' : null">
      <openclaw-dialog-header
        [title]="'openclawId.dialogTitle' | t"
        [description]="account()"
        [closeDisabled]="held()"
        (closeRequest)="setup.leave()"
      />
      <div #body class="oc-dialog__body" [attr.data-step]="shown()">
        @switch (step.kind) {
          @case ("name") {
            <app-claw-name-step [setup]="setup" />
          }
          @case ("kit") {
            <div class="lead">
              <strong>{{ "openclawId.kitTitle" | t }}</strong>
              <p>{{ "openclawId.kitBody" | t }}</p>
            </div>
            <app-recovery-kit
              [details]="step.details"
              [accountEmail]="setup.options.signedIn?.email"
              [saved]="setup.saved()"
              (savedChange)="setup.setSaved($event)"
              (continued)="setup.link()"
            />
            @if (setup.cancelError(); as error) {
              <app-inline-alert tone="danger">
                <app-openclaw-id-error [error]="error" />
              </app-inline-alert>
            }
          }
          @default {
            <app-link-progress [setup]="setup" [hostname]="step.hostname" />
            @if (step.kind === "done" && setup.profile(); as notice) {
              <app-setup-profile-notice
                [notice]="notice"
                [client]="setup.options.client"
                [active]="setup.active"
                (noticeChange)="setup.setProfile($event)"
              />
            }
          }
        }
      </div>
      <openclaw-modal-actions class="oc-dialog__footer">
        @switch (step.kind) {
          @case ("name") {
            <button appButton type="button" size="md" kind="secondary" (click)="setup.leave()">
              {{ "common.cancel" | t }}
            </button>
            <button
              appButton
              type="button"
              size="md"
              kind="primary"
              [busy]="setup.preparing()"
              [disabled]="!setup.canPrepare()"
              (click)="setup.prepare()"
            >
              {{ "openclawId.continue" | t }}
            </button>
          }
          @case ("kit") {
            <button appButton type="button" size="md" kind="secondary" (click)="setup.leave()">
              {{ "common.cancel" | t }}
            </button>
            <button
              appButton
              type="submit"
              form="openclaw-recovery-kit"
              size="md"
              kind="primary"
              [disabled]="!setup.saved()"
            >
              {{ "openclawId.continue" | t }}
            </button>
          }
          @default {
            @if (step.kind === "done" && step.publication?.state === "published") {
              <button
                appButton
                type="button"
                size="md"
                kind="tertiary"
                (click)="copy($event, step.hostname, copyLabel)"
              >
                <svg [appIcon]="linkIcon"></svg>
                <span #copyLabel role="status">{{ "openclawId.copyRemoteLink" | t }}</span>
              </button>
            }
            <button
              appButton
              type="button"
              size="md"
              [kind]="setup.needsAttention() ? 'secondary' : 'primary'"
              [disabled]="step.kind === 'linking'"
              (click)="setup.leave()"
            >
              {{ (setup.needsAttention() ? "common.close" : "openclawId.done") | t }}
            </button>
          }
        }
      </openclaw-modal-actions>
    </div>
  `,
  styles: `
    .oc-dialog__body {
      gap: 16px;
    }

    .lead {
      display: grid;
      gap: 2px;
      line-height: 1.5;
      text-wrap: pretty;

      > strong {
        color: var(--text-strong);
        font-weight: 600;
      }

      > p {
        margin: 0;
      }
    }

    .openclaw-id-setup__enter {
      animation: step-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }

    @keyframes step-in {
      from {
        opacity: 0;
        translate: 0 4px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .openclaw-id-setup__enter {
        animation: none;
      }
    }
  `,
  providers: [SetupMotion],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MakeReachableDialog {
  protected readonly setup = injectDialogState(MakeReachableState);
  private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");
  protected readonly linkIcon = link;
  /** The header shows no way out where leaving takes a question or is not possible. */
  protected readonly held = computed(() => ["kit", "linking"].includes(this.setup.step().kind));
  protected readonly shown = computed(() => {
    const { kind } = this.setup.step();
    if (kind === "name") {
      return this.setup.codeFromAccount() ? "name" : "manual";
    }
    return kind === "kit" ? kind : "progress";
  });
  protected readonly account = computed(() =>
    this.shown() === "name"
      ? t("openclawId.signedInLinkCode", {
          account: this.setup.options.signedIn?.email ?? t("openclawId.accountFallback"),
        })
      : "",
  );

  constructor() {
    keepDialogFocus(() => [this.setup.step(), this.setup.preparing()]);
    const motion = inject(SetupMotion);
    afterNextRender(() => {
      const body = this.body().nativeElement;
      motion.start(body);
      // The top edge stays where it is while the steps change the height.
      const { style } = body.closest<HTMLElement>(".oc-modal-dialog") ?? body;
      style.marginBlock = "min(128px, 16dvh) auto";
      style.setProperty("--openclaw-modal-height-limit", "calc(100dvh - min(128px, 16dvh) - 24px)");
    });
  }

  protected copy(event: Event, hostname: string, label: HTMLElement): void {
    void handleCopyButton(event, `https://${hostname}`, t("openclawId.copyRemoteLink"), { label });
  }
}

/**
 * The dialog of ui/src/components/openclaw-id/make-reachable-dialog.tsx. Resolves to true when the
 * Claw got its address.
 */
export function showMakeReachableDialog(
  options: MakeReachableOptions,
  services?: MakeReachableServices,
): Promise<boolean> {
  let setup: MakeReachableState | undefined;
  return showOpenClawIdDialog<boolean>({
    label: () => t("openclawId.dialogTitle"),
    description: t("openclawId.dialogDescription"),
    cancelValue: false,
    canCancel: () => {
      void setup?.leave();
      return false;
    },
    content: MakeReachableDialog,
    createState: (finish) => (setup = new MakeReachableState(options, finish, services)),
  });
}
