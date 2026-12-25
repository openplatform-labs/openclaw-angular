import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { RouteId } from "@ui/app-route-paths.ts";
import { inferControlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import { registerAppsEnglish } from "@ui/i18n/locales/en-apps.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Button } from "../../shared/ui/button";
import { APP_SECTIONS, COMMUNITY_LINKS, DOCS_LABEL } from "./app-catalog";

registerEnglishCatalog(registerAppsEnglish);

/** The companion apps, and where to get them. Its content belongs to the Chrome extension. */
@Component({
  selector: "app-apps-gallery",
  imports: [Button, IconDirective, TranslatePipe],
  templateUrl: "./apps-gallery.html",
  styleUrls: ["../../shared/settings-kit/styles/section.css", "./apps.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppsGallery {
  /** Opens this gateway in the app for macOS. */
  readonly macLaunchUrl = input<string | null>(null);
  readonly canPair = input(false, { transform: booleanAttribute });
  readonly pair = output();
  readonly openRoute = output<RouteId>();

  protected readonly community = COMMUNITY_LINKS;
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
  protected readonly sections = APP_SECTIONS.map((section) => ({
    ...section,
    cards: section.cards.map((card) => ({
      ...card,
      docsOnly: card.links.length === 1 && card.links[0]?.labelKey === DOCS_LABEL,
      pictures: [
        { theme: "light", src: inferControlUiPublicAssetPath(`app-art/${card.id}.webp`) },
        { theme: "dark", src: inferControlUiPublicAssetPath(`app-art/${card.id}-dark.webp`) },
      ],
    })),
  }));
}
