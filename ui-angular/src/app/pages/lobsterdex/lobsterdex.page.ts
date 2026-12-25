import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { subscribeLobsterdex, getLobsterdexEntries } from "@ui/components/lobster-dex.ts";
import { canonicalLobsterLook, lobsterLookStyle } from "@ui/components/lobster-pet-identity.ts";
import { LOBSTER_PALETTE_LORE, lobsterPaletteName } from "@ui/components/lobster-pet-lore.ts";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import { registerPreferencesEnglish } from "@ui/i18n/locales/en-preferences.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { NavigationService } from "../../core/routing/navigation.service";
import { storeSignal } from "../../core/state/store-signal";
import { LobsterDirective } from "../../shared/brand/lobster.directive";
import { themeBranding } from "../../shared/brand/theme-branding";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsGroup } from "../../shared/settings-kit/settings-section";
import { Button } from "../../shared/ui/button";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";

registerEnglishCatalog(registerPreferencesEnglish);
registerEnglishCatalog(registerRouteSubtitlesEnglish);

const HIGHLIGHT = "lobsterdex-page__card--highlight";
const TOTAL = LOBSTER_PET_PALETTES.length;

const LOBSTERS = LOBSTER_PET_PALETTES.map((palette) => {
  const look = canonicalLobsterLook(palette);
  return { id: palette.id, look, style: lobsterLookStyle(look) };
});

function countLabel(seen: number): string {
  return t("quickSettings.appearance.lobsterdexSeen", {
    seen: String(seen),
    total: String(TOTAL),
  });
}

function dateLabel(key: string, timestamp: number | null | undefined): string | null {
  return timestamp == null
    ? null
    : t(key, { date: new Date(timestamp).toLocaleDateString(getLocale()) });
}

/** Every lobster that can visit, and what is known about those that did. */
@Component({
  selector: "openclaw-lobsterdex-page",
  imports: [
    Button,
    LobsterDirective,
    SettingsGroup,
    SettingsPage,
    SettingsPageHeader,
    SettingsWorkspace,
    TranslatePipe,
  ],
  templateUrl: "./lobsterdex.page.html",
  styleUrl: "./lobsterdex.css",
  encapsulation: ViewEncapsulation.None,
  styles: "openclaw-lobsterdex-page { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LobsterdexPage {
  readonly routeId = input.required<string>();

  private readonly branding = themeBranding();
  private readonly entries = storeSignal({ subscribe: subscribeLobsterdex }, getLobsterdexEntries);
  protected readonly shown = computed(() => this.branding().lobsterdex);
  protected readonly appearanceHref = inject(NavigationService).href("appearance");

  protected readonly cards = computed(() => {
    const entries = this.entries();
    return LOBSTERS.map(({ id, look, style }) => {
      const entry = entries.get(id);
      const { flavor, hint } = LOBSTER_PALETTE_LORE[id];
      return {
        id,
        look,
        style,
        seen: entry !== undefined,
        shiny: entry?.shinySeenAt != null,
        name: entry ? (entry.name ?? lobsterPaletteName(id)) : "?",
        lore: entry ? flavor : hint,
        dates: [
          dateLabel("quickSettings.appearance.lobsterdexCardFirstVisited", entry?.firstSeenAt),
          dateLabel("quickSettings.appearance.lobsterdexCardShinySeen", entry?.shinySeenAt),
        ].filter((date) => date !== null),
      };
    });
  });
  private readonly seenCount = computed(() => this.cards().filter(({ seen }) => seen).length);
  protected readonly complete = computed(() => this.seenCount() === TOTAL);
  protected readonly count = computed(() => countLabel(this.seenCount()));
  /** Keeps the place of the longest count. */
  protected readonly fullCount = computed(() => countLabel(TOTAL));

  constructor() {
    const route = inject(ROUTE_PAGE);
    route.connect({
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
    });

    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    // Once: an address that changes later must not move the page under the person who reads it.
    afterNextRender(
      () => {
        const id = untracked(route.location).hash.slice(1);
        const card = [...host.querySelectorAll("article")].find((article) => article.id === id);
        if (card) destroyRef.onDestroy(presentCard(card));
      },
      { injector: inject(Injector) },
    );
  }
}

/** Brings the card that the address names into view, and lights it up. */
function presentCard(card: HTMLElement): () => void {
  const listening = new AbortController();
  card.addEventListener(
    "animationend",
    (event) => {
      if (event.target !== card || event.animationName !== "lobsterdex-card-highlight") return;
      card.classList.remove(HIGHLIGHT);
      listening.abort();
    },
    { signal: listening.signal },
  );
  card.classList.add(HIGHLIGHT);
  // The artwork and the shell take their places in the first frame.
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => card.scrollIntoView({ block: "center" }));
  });
  return () => {
    cancelAnimationFrame(frame);
    listening.abort();
  };
}
