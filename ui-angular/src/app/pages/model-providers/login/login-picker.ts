import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { DocsLink } from "../../../shared/settings-kit/links";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SearchField } from "../../../shared/ui/search-field";
import type { ModelProviderLogin } from "../state/login-controller";
import type { LoginProvider } from "../state/login-providers";
import { accountSummary } from "../state/provider-profiles";
import { AccountSummary } from "./account-summary";
import { LoginOption } from "./login-option";

/** Asks for the provider, and then for the way to sign in to it. */
@Component({
  selector: "app-login-picker",
  imports: [
    AccountSummary,
    CdsButton,
    DialogHeader,
    DocsLink,
    InlineAlert,
    LoginOption,
    ModalActions,
    ModalDialog,
    ProviderIcon,
    SearchField,
    TranslatePipe,
  ],
  templateUrl: "./login-picker.html",
  styleUrl: "./login-picker.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPicker {
  readonly login = input.required<ModelProviderLogin>();
  readonly picker = input.required<NonNullable<ReturnType<ModelProviderLogin["picker"]>>>();
  readonly opener = input<HTMLElement | null>(null);

  protected readonly settled = computed(() => !this.picker().loading && !this.picker().error);
  protected readonly summary = computed(() => {
    const { accounts, recovery, unavailable } = this.picker();
    const summary = accountSummary(accounts, recovery?.authProvider);
    return !unavailable && summary.accounts.length + summary.keySources.length > 0 ? summary : null;
  });

  /** `cds-search` passes the focus on to its field. */
  protected readonly focusTarget = () =>
    this.searchHost()?.nativeElement.querySelector<HTMLElement>("cds-search") ?? null;

  private readonly modal = viewChild.required(ModalDialog);
  private readonly search = viewChild(SearchField);
  private readonly searchHost = viewChild<unknown, ElementRef<HTMLElement>>(SearchField, {
    read: ElementRef,
  });
  private readonly methods = viewChild<unknown, ElementRef<HTMLElement>>("methods", {
    read: ElementRef,
  });
  private readonly apiKey = viewChild<unknown, ElementRef<HTMLElement>>("apiKey", {
    read: ElementRef,
  });

  constructor() {
    afterRenderEffect(() => {
      const login = this.login();
      const search = this.search();
      const methods = this.methods();
      const apiKey = this.apiKey();
      untracked(() => {
        if (search) login.setSearchInput(search);
        if (methods) login.setMethodChoices(methods.nativeElement);
        if (apiKey) login.setApiKeyChoice(apiKey.nativeElement);
      });
    });
    // The search arrives with the providers, after the dialog opened.
    afterRenderEffect(() => {
      if (this.search()) untracked(() => this.modal().focusContent());
    });
  }

  /** The list of providers names the ways to sign in. */
  protected ways(provider: LoginProvider): string | undefined {
    const labels = provider.choices.map((choice) => choice.label);
    if (labels.length === 0) {
      return undefined;
    }
    return [
      ...labels,
      ...(provider.apiKeyProviders.length > 0 ? [t("modelProviders.status.apiKey")] : []),
    ].join(" · ");
  }

  protected apiKeyLabel(provider: LoginProvider, apiKeyProvider: string): string {
    const ambiguous =
      provider.apiKeyProviders.length > 1 ||
      provider.choices.some(
        ({ kind, authProvider }) => kind === "secret" && authProvider !== apiKeyProvider,
      );
    return ambiguous
      ? t("modelProviders.login.apiKeyFor", { provider: providerDisplayLabel(apiKeyProvider) })
      : (provider.apiKeyLabel ?? t("modelProviders.status.apiKey"));
  }
}
