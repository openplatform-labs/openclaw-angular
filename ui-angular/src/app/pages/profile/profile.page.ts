import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { subtitleForRoute, titleForRoute } from "@ui/app-navigation.ts";
import { registerGitHubConnectionsEnglish } from "@ui/i18n/locales/en-github-connections.ts";
import { registerModelAccountsEnglish } from "@ui/i18n/locales/en-model-accounts.ts";
import { registerPersonalInstructionsEnglish } from "@ui/i18n/locales/en-personal-instructions.ts";
import { registerProfileEnglish } from "@ui/i18n/locales/en-profile.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { NavigationService } from "../../core/routing/navigation.service";
import { GitHubConnectionsView } from "../../features/github-connections/views/github-connections-view";
import { provideOpenClawIdLinker } from "../../features/openclaw-id/account/linker";
import { LearnMoreLink, RetryAction } from "../../shared/settings-kit/links";
import { SettingsNavRow } from "../../shared/settings-kit/settings-nav-row";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsGroup } from "../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { RefreshButton } from "../../shared/ui/refresh-button";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { AccessSection } from "./identity/access-section";
import { AttributionSection } from "./identity/attribution-section";
import { IdentitySection } from "./identity/identity-section";
import { ProfileHero } from "./identity/profile-hero";
import { PersonalInstructions } from "./instructions/personal-instructions";
import { ModelAccounts } from "./model-accounts/model-accounts";
import { revealSection } from "./reveal-section";
import { ProfileIdentityStore, provideProfileIdentity } from "./state/identity.store";

registerRouteSubtitlesEnglish();
registerEnglishCatalog(registerProfileEnglish);
registerEnglishCatalog(registerPersonalInstructionsEnglish);
registerEnglishCatalog(registerModelAccountsEnglish);
registerEnglishCatalog(registerGitHubConnectionsEnglish);

/** The signed-in person: name, picture, linked accounts, instructions, credit and access. */
@Component({
  selector: "openclaw-profile-page",
  imports: [
    AccessSection,
    AttributionSection,
    GitHubConnectionsView,
    IdentitySection,
    InlineAlert,
    LearnMoreLink,
    ModelAccounts,
    PersonalInstructions,
    ProfileHero,
    RefreshButton,
    RetryAction,
    SettingsEmpty,
    SettingsGroup,
    SettingsNavRow,
    SettingsPage,
    SettingsPageHeader,
    SettingsWorkspace,
    TranslatePipe,
  ],
  providers: [provideProfileIdentity(), provideOpenClawIdLinker()],
  templateUrl: "./profile.page.html",
  styleUrl: "./profile.page.css",
  // The sections share the rows that these rules are about.
  encapsulation: ViewEncapsulation.None,
  styles: "openclaw-profile-page { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  readonly routeId = input.required<string>();

  protected readonly docs = "https://docs.openclaw.ai/concepts/user-model";
  protected readonly store = inject(ProfileIdentityStore);
  protected readonly connected = inject(GatewayService).connected;
  protected readonly navigation = inject(NavigationService);
  protected readonly heading = computed(() => titleForRoute("profile"));
  protected readonly subtitle = computed(() => subtitleForRoute("profile"));

  constructor() {
    revealSection(
      inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
      this.store.revealTargetId,
    );
    const route = inject(ROUTE_PAGE, { optional: true });
    route?.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => this.store.refresh(),
    });
  }
}
