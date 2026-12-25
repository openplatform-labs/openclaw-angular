import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { InlineAlert } from "../../../shared/ui/inline-alert";

const KEYS: Readonly<Record<string, string>> = {
  auth: "auth",
  rate_limit: "rateLimit",
  billing: "billing",
  timeout: "timeout",
  format: "format",
  unavailable: "unavailable",
};

/** Why a model did not reply, and what helps. */
@Component({
  selector: "app-setup-failure",
  imports: [InlineAlert],
  template: `
    <app-inline-alert tone="danger" role="alert" [compact]="compact()"
      ><strong>{{ heading() }}</strong> {{ error() }} {{ guidance() }}</app-inline-alert
    >
  `,
  host: { class: "model-setup__failure", "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupFailure {
  readonly status = input.required<string>();
  readonly error = input.required<string>();
  readonly compact = input(false, { transform: flag });

  private readonly key = computed(() => KEYS[this.status()] ?? "unknown");
  protected readonly heading = computed(() => `${t(`modelSetup.failure.${this.key()}`)}.`);
  protected readonly guidance = computed(() =>
    this.key() === "unavailable" ? "" : t(`modelSetup.failureGuidance.${this.key()}`),
  );
}
