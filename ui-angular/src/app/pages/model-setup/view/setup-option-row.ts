import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ModelSetupPrepareOption } from "@ui/pages/model-setup/prepare-options.ts";
import { CdsButton } from "../../../shared/carbon/elements/button";
import type { ModelSetupModel, ModelSetupSignIn } from "../state/model-setup-owner";
import { choicesDisabled } from "./setup-access";
import { SetupRow } from "./setup-row";

/** A way to sign in, or a local model that the gateway can prepare. */
@Component({
  selector: "app-setup-option-row",
  imports: [CdsButton, SetupRow],
  template: `
    <app-setup-row
      [entry]="option()"
      [view]="view()"
      [label]="title()"
      [description]="description()"
      [attr.data-auth-choice]="signIn()?.id"
      [attr.data-prepare-choice]="signIn() ? null : option().id"
    >
      <cds-button
        kind="tertiary"
        size="sm"
        [attr.data-setup-action]="(signIn() ? 'auth:' : 'prepare:') + option().id"
        [disabled]="disabled()"
        (click)="start()"
        >{{ action() }}</cds-button
      >
    </app-setup-row>
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupOptionRow {
  readonly option = input.required<ModelSetupSignIn | ModelSetupPrepareOption>();
  readonly view = input.required<ModelSetupModel>();

  protected readonly signIn = computed(() => {
    const option = this.option();
    return "kind" in option ? option : null;
  });
  /** "Sign in with …" names the button. The row then only names the provider. */
  private readonly namesButton = computed(() => {
    const signIn = this.signIn();
    return (
      (signIn?.kind === "oauth" || signIn?.kind === "device-code") &&
      signIn.actionLabel === undefined
    );
  });
  private readonly group = computed(() => this.signIn()?.groupLabel ?? "");
  protected readonly title = computed(() => {
    const { label } = this.option();
    return this.namesButton() ? this.group() || label : label;
  });
  protected readonly description = computed(() =>
    [this.namesButton() ? "" : this.group(), this.option().hint].filter(Boolean).join(" · "),
  );
  protected readonly action = computed(() => {
    const option = this.option();
    if (!("kind" in option)) {
      return option.actionLabel ?? t("modelSetup.prepare.ollamaButton");
    }
    if (this.namesButton()) {
      return option.label;
    }
    switch (option.kind) {
      case "install":
        return t("modelSetup.signIn.install");
      case "custom":
        return t("modelSetup.signIn.custom");
      default:
        return t("modelSetup.signIn.verify");
    }
  });
  protected readonly disabled = computed(
    () => choicesDisabled(this.view()) || (!this.signIn() && this.view().detecting),
  );

  protected start(): void {
    const option = this.option();
    if ("kind" in option) {
      this.view().onStartAuth(option);
    } else {
      this.view().onStartPrepare(option);
    }
  }
}
