import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, type MenuEntry } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { FloatingHeaderActions } from "../../../shared/settings-kit/floating-header-actions";
import type { SkillLibraryModel } from "./library-state";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Opens the import of files, unless this gateway takes no uploads. */
export function openLibraryImport(library: SkillLibraryModel): void {
  if (library.uploadsEnabled()) {
    library.edit((state) => {
      state.importSource = null;
    });
    library.setImportOpen(true);
  }
}

/** The actions of the library behind one button in the header, on a phone. */
@Component({
  selector: "app-skill-library-page-menu",
  imports: [FloatingHeaderActions, IconButton, Menu, MenuTrigger, TranslatePipe],
  template: `
    <app-floating-header-actions>
      <span class="menu">
        <button
          appIconButton
          [size]="36"
          [icon]="more"
          [label]="'browser.moreActions' | t"
          [appMenuTrigger]="menu"
          appMenuTriggerFocus="trigger"
        ></button>
        <app-menu
          #menu
          placement="bottom-end"
          [label]="'browser.moreActions' | t"
          [items]="items()"
          (itemSelect)="run($event.detail.id)"
        />
      </span>
    </app-floating-header-actions>
  `,
  styles: `
    :host {
      display: contents;
    }

    .menu {
      display: none;
    }

    @media (max-width: 640px) {
      .menu {
        display: inline-flex;
        flex: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibraryPageMenu {
  readonly library = input.required<SkillLibraryModel>();
  readonly search = output();
  readonly workshop = output();

  protected readonly more = iconFor("moreHorizontal");
  protected readonly items = computed((): MenuEntry[] => {
    const library = this.library();
    const disabled = library.saving() || library.state.busy || !library.canCreate();
    return [
      { id: "search", label: t("skillDiscovery.search") },
      { id: "workshop", label: t("pluginsPage.workshopTab") },
      { id: "create", label: t("skillLibrary.create"), disabled },
      ...(library.uploadsEnabled()
        ? [{ id: "import", label: t("skillLibrary.import"), disabled }]
        : []),
    ];
  });

  protected run(id: string): void {
    switch (id) {
      case "search":
        this.search.emit();
        break;
      case "workshop":
        this.workshop.emit();
        break;
      case "create":
        this.library().create();
        break;
      case "import":
        openLibraryImport(this.library());
        break;
    }
  }
}
