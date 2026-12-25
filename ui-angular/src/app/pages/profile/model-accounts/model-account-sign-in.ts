import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { PickerLeading, SelectPicker } from "../../../shared/select/select-picker";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { StepControls } from "../../../shared/step-dialog/step-controls";
import { ModelAccountsStore } from "../state/model-accounts.store";
import { ModelAccountContext } from "./model-account-context";

/** Adds an account: first the provider and the method, then the steps that the gateway asks for. */
@Component({
  selector: "app-model-account-sign-in",
  imports: [
    CdsButton,
    ModelAccountContext,
    NgTemplateOutlet,
    PickerLeading,
    ProviderIcon,
    SelectPicker,
    SettingsRow,
    StepControls,
    TranslatePipe,
  ],
  templateUrl: "./model-account-sign-in.html",
  host: {
    class: "model-account-sign-in",
    role: "group",
    tabindex: "-1",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelAccountSignIn {
  readonly cancelled = output();

  protected readonly store = inject(ModelAccountsStore);
  protected readonly label = computed(() => t("profilePage.modelAccounts.addAccount"));
  protected readonly providers = computed(
    () => this.store.signIn()?.providers.map(({ id, label }) => ({ value: id, label })) ?? [],
  );
  protected readonly methods = computed(
    () =>
      this.store
        .signInProvider()
        ?.methods.map(({ id, label, hint }) => ({ value: id, label, description: hint })) ?? [],
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  focus(): void {
    this.host.focus();
  }
}
