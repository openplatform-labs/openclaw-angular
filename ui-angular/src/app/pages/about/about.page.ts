import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import arrowUpRight from "@carbon/icons/es/arrow--up-right/16.js";
import book from "@carbon/icons/es/book/16.js";
import chat from "@carbon/icons/es/chat/16.js";
import globe from "@carbon/icons/es/globe/16.js";
import discord from "@carbon/icons/es/logo--discord/16.js";
import github from "@carbon/icons/es/logo--github/16.js";
import logoX from "@carbon/icons/es/logo--x/16.js";
import catalog from "@carbon/icons/es/catalog/16.js";
import { expectDefined } from "@openclaw/normalization-core";
import { CONTROL_UI_BUILD_INFO } from "@ui/build-info.ts";
import { canonicalLobsterLook, lobsterLookStyle } from "@ui/components/lobster-pet-identity.ts";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import { registerAboutEnglish } from "@ui/i18n/locales/en-about.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { COMMUNITY_DISCORD_URL, OFFICIAL_SUPPORT_URL } from "@ui/lib/product-links.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { createTimeout } from "../../core/adapters/timers";
import { GatewayService } from "../../core/gateway/gateway.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { LobsterDirective } from "../../shared/brand/lobster.directive";
import { ThemeBrandIcon } from "../../shared/brand/theme-brand-icon";
import { themeBranding } from "../../shared/brand/theme-branding";
import { IconDirective, type CarbonIcon } from "../../shared/carbon/icon.directive";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsGroup } from "../../shared/settings-kit/settings-section";
import { AboutBuildRow, type AboutBuild } from "./build-row";

registerEnglishCatalog(registerAboutEnglish);

const CLAWD_WAVE_MS = 1400;

type AboutLink = { readonly href: string; readonly labelKey: string; readonly icon: CarbonIcon };

const ABOUT_LINKS: readonly AboutLink[] = [
  { href: OFFICIAL_SUPPORT_URL, icon: chat, labelKey: "aboutPage.linkSupport" },
  { href: "https://docs.openclaw.ai", icon: book, labelKey: "aboutPage.linkDocs" },
  { href: "https://docs.openclaw.ai/releases", icon: catalog, labelKey: "aboutPage.linkChangelog" },
  { href: "https://openclaw.ai", icon: globe, labelKey: "aboutPage.linkWebsite" },
  { href: "https://github.com/openclaw/openclaw", icon: github, labelKey: "aboutPage.linkGitHub" },
  { href: COMMUNITY_DISCORD_URL, icon: discord, labelKey: "aboutPage.linkDiscord" },
  { href: "https://x.com/openclaw", icon: logoX, labelKey: "aboutPage.linkX" },
];

/** What this app and its gateway are, and where to find help. */
@Component({
  selector: "openclaw-about-page",
  imports: [
    AboutBuildRow,
    IconDirective,
    LobsterDirective,
    SettingsGroup,
    SettingsPage,
    SettingsPageHeader,
    SettingsWorkspace,
    ThemeBrandIcon,
    TranslatePipe,
  ],
  templateUrl: "./about.page.html",
  styleUrl: "./about.css",
  encapsulation: ViewEncapsulation.None,
  styles: "openclaw-about-page { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutPage {
  readonly routeId = input.required<string>();

  private readonly gateway = inject(GatewayService);

  protected readonly links = ABOUT_LINKS;
  protected readonly linkTarget = EXTERNAL_LINK_TARGET;
  protected readonly linkRel = buildExternalLinkRel();
  protected readonly external = arrowUpRight;
  protected readonly branding = themeBranding();
  protected readonly look = canonicalLobsterLook(
    LOBSTER_PET_PALETTES.find((entry) => entry.id === "crimson") ??
      expectDefined(LOBSTER_PET_PALETTES[0], "about lobster palette"),
  );
  protected readonly lookStyle = lobsterLookStyle(this.look);

  protected readonly webApp: AboutBuild = CONTROL_UI_BUILD_INFO;
  protected readonly gatewayBuild = computed((): AboutBuild => {
    const server = this.gateway.hello()?.server;
    return {
      version: server?.version?.trim() || null,
      commit: server?.commit ?? null,
      builtAt: server?.builtAt ?? null,
    };
  });

  protected readonly waving = signal(false);
  private readonly waveReset = createTimeout(() => this.waving.set(false), CLAWD_WAVE_MS);

  protected poke(): void {
    if (this.waving()) return;
    this.waving.set(true);
    this.waveReset.schedule();
  }
}
