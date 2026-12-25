import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import type { NewSessionTerminalHost } from "@ui/pages/new-session/terminal-start.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { HeaderSearch, HeaderSearchField } from "../../../shared/ui/header-search";
import { injectPickerNavigation } from "../places/picker-navigation";
import { TerminalHostIcon } from "./picker-icons";
import { PickerScroll } from "./picker-scroll.directive";
import { PickerSearch } from "./picker-search.directive";
import { MenuItemIcon, SessionMenuItem, type SessionMenuItemData } from "./session-menu-item";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const fold = (value: string) => value.toLocaleLowerCase().normalize("NFC");

@Component({
  selector: "app-terminal-host-picker-content",
  imports: [
    HeaderSearch,
    HeaderSearchField,
    MenuItemIcon,
    PickerScroll,
    PickerSearch,
    SessionMenuItem,
    TerminalHostIcon,
    TranslatePipe,
  ],
  template: `
    <div class="new-session-page__picker-root new-session-page__environment-picker">
      <app-header-search
        initialFocus="popover"
        [label]="'newSession.environmentSearchPlaceholder' | t"
        [query]="params().place.browser.environmentQuery"
        [disabled]="params().submitting"
        (queryChange)="search($event)"
      >
        <input appHeaderSearchField appPickerSearch />
      </app-header-search>
      <div
        class="new-session-page__environment-list new-session-page__picker-scroll"
        [appPickerScroll]="params().place.browser.popoverOpen('where')"
        [appPickerScrollContent]="rows()"
      >
        @for (row of rows(); track row.host.hostId) {
          <app-session-menu-item [item]="row.item" [submitting]="params().submitting">
            <app-terminal-host-icon appMenuItemIcon [host]="row.host" />
          </app-session-menu-item>
        } @empty {
          <div class="new-session-page__environment-empty" role="status">
            {{ "newSession.environmentSearchEmpty" | t }}
          </div>
        }
      </div>
    </div>
  `,
  styleUrl: "./styles/environment-picker.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-page__environment-layout new-session-page__picker-navigation" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalHostPickerContent {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  readonly hosts = input.required<readonly NewSessionTerminalHost[]>();

  private readonly navigation = injectPickerNavigation();
  protected readonly rows = computed(() => {
    const { place } = this.params();
    const query = fold(place.browser.environmentQuery.trim());
    return this.hosts()
      .filter((host) => fold(host.label).includes(query))
      .map((host) => ({
        host,
        item: {
          value: host.hostId,
          label: host.label,
          compact: true,
          hideDetails: true,
          checked: host.hostId === place.terminalHostId,
          onSelect: () => place.selectTerminalHost(host.hostId),
        } satisfies SessionMenuItemData,
      }));
  });

  protected search(query: string): void {
    this.navigation?.clear();
    this.params().place.browser.changeEnvironmentQuery(query);
  }
}
