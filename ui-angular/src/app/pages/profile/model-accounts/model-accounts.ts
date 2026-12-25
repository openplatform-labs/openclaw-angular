import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  viewChild,
} from "@angular/core";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { NavigationService } from "../../../core/routing/navigation.service";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { injectProviderCatalog } from "../../../shared/model/provider-presentation";
import { SelectPicker } from "../../../shared/select/select-picker";
import { LearnMoreLink } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSectionHelp } from "../../../shared/settings-kit/settings-section-help";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { ProfileErrorRow } from "../identity/error-row";
import { ModelAccountsStore } from "../state/model-accounts.store";
import { ModelAccountContext } from "./model-account-context";
import { ModelAccountSignIn } from "./model-account-sign-in";

/**
 * The saved model accounts of one person and the default for new sessions:
 *
 *     <openclaw-model-accounts id="settings-profile-model-accounts" />
 *
 * Provide MODEL_ACCOUNTS_TARGET around it: whose accounts they are.
 */
@Component({
  selector: "openclaw-model-accounts",
  imports: [
    CdsButton,
    CdsTextInput,
    LearnMoreLink,
    ModelAccountContext,
    ModelAccountSignIn,
    ProfileErrorRow,
    SelectPicker,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsSectionHelp,
    SettingsSkeleton,
    TranslatePipe,
  ],
  providers: [ModelAccountsStore],
  templateUrl: "./model-accounts.html",
  host: {
    "[style.display]": "store.visible() ? 'block' : 'none'",
    "[attr.aria-busy]": "store.saving() ? 'true' : 'false'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelAccounts {
  protected readonly store = inject(ModelAccountsStore);
  protected readonly connected = inject(GatewayService).connected;
  protected readonly providers = injectProviderCatalog();
  protected readonly docs =
    "https://docs.openclaw.ai/concepts/multi-user#per-person-model-accounts";
  protected readonly canLink = computed(
    () => !this.store.busy() && !this.store.saving() && this.store.linkDraft().trim() !== "",
  );
  private readonly navigation = inject(NavigationService);
  private readonly injector = inject(Injector);
  private readonly addAccount = viewChild("addAccount", {
    read: ElementRef<HTMLElementTagNameMap["cds-button"]>,
  });
  private readonly signIn = viewChild(ModelAccountSignIn);

  protected settingId(provider: string): `profile.modelAccounts.${string}` {
    return `profile.modelAccounts.${provider}`;
  }

  protected openConnection(): void {
    void this.navigation.navigate("connection");
  }

  protected add(): void {
    this.store.openSignIn();
    this.afterRender(() => this.signIn()?.focus());
  }

  protected async cancel(): Promise<void> {
    const connecting = this.store.connecting();
    if (!(await this.store.cancelSignIn())) return;
    // Cancelling an attempt can take a while. The person may be somewhere else by then.
    if (connecting && document.activeElement !== document.body) return;
    this.afterRender(async () => {
      const button = this.addAccount()?.nativeElement;
      await button?.updateComplete;
      button?.focus();
    });
  }

  protected link(event?: Event): void {
    event?.preventDefault();
    if (this.canLink()) void this.store.submitLink();
  }

  /** Enter in a Carbon field does not submit the form. In an input method it picks a word. */
  protected linkOnEnter(event: Event): void {
    if (event instanceof KeyboardEvent && !event.isComposing && event.keyCode !== 229) {
      this.link(event);
    }
  }

  private afterRender(run: () => void): void {
    afterNextRender({ read: run }, { injector: this.injector });
  }
}
