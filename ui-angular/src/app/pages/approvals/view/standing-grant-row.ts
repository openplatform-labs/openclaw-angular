import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import type { ExecApprovalStandingGrant } from "@openclaw/gateway-protocol";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";

const DAY_MS = 86_400_000;

function describe({ revokedAtMs, expiresAtMs }: ExecApprovalStandingGrant): {
  readonly label: string;
  readonly active: boolean;
} {
  const now = Date.now();
  if (revokedAtMs !== null) {
    return { label: t("standingGrants.stateRevoked"), active: false };
  }
  if (expiresAtMs === null) {
    return { label: t("standingGrants.stateUntilRevoked"), active: true };
  }
  if (expiresAtMs <= now) {
    return { label: t("standingGrants.stateExpired"), active: false };
  }
  const days = Math.max(1, Math.ceil((expiresAtMs - now) / DAY_MS));
  return { label: t("standingGrants.stateExpiresIn", { count: String(days) }), active: true };
}

/** A command that an automation may run without asking, until somebody revokes it here. */
@Component({
  selector: "li[app-standing-grant-row]",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    <span class="standing-grants__automation">{{ automation() }}</span>
    <code class="standing-grants__command">{{ grant().command }}</code>
    <span class="standing-grants__meta">
      <span>{{ "standingGrants.columns.uses" | t }} {{ grant().useCount }}</span>
      <span #status class="standing-grants__state" aria-live="polite" tabindex="-1">{{
        state().label
      }}</span>
    </span>
    @if (state().active) {
      <button
        #button
        appButton
        type="button"
        kind="tertiary"
        class="standing-grants__revoke"
        [attr.aria-label]="revokeName()"
        [busy]="revoking()"
        [disabled]="disabled()"
        (click)="revoke.emit()"
      >
        {{ "standingGrants.revoke" | t }}
      </button>
    }
    @if (error(); as error) {
      <app-inline-alert class="standing-grants__error" tone="danger">{{ error }}</app-inline-alert>
    }
  `,
  host: { class: "standing-grants__row" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StandingGrantRow {
  readonly grant = input.required<ExecApprovalStandingGrant>();
  readonly revoking = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly error = input<string | null>(null);
  readonly revoke = output();

  protected readonly automation = computed(() => {
    const { cronJobName, cronJobId } = this.grant();
    return cronJobName ?? cronJobId;
  });
  protected readonly state = computed(() => describe(this.grant()));
  protected readonly revokeName = computed(() => {
    const action = t(this.revoking() ? "standingGrants.revoking" : "standingGrants.revoke");
    return `${action}: ${this.automation()} — ${this.grant().command}`;
  });

  private readonly button = viewChild("button", { read: ElementRef<HTMLButtonElement> });
  private readonly status = viewChild.required<ElementRef<HTMLElement>>("status");

  constructor() {
    const injector = inject(Injector);
    // The button goes with the grant. The focus moves to the state, which then says "Revoked".
    effect(() => {
      if (this.state().active) return;
      const button = untracked(this.button)?.nativeElement;
      if (button?.matches(":focus")) {
        afterNextRender(() => this.status().nativeElement.focus({ preventScroll: true }), {
          injector,
        });
      }
    });
  }
}
