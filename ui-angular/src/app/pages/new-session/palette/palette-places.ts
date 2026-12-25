import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { resolvePaletteSessionSettings } from "@ui/pages/new-session/palette-session-settings.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { HeaderSearch, HeaderSearchField } from "../../../shared/ui/header-search";
import { iconFor } from "../../../shared/ui/icons";
import { createReadState } from "../places/read-state";
import { PalettePlaceChoice } from "./palette-place-choice";
import type { PalettePlace, PalettePlaceGroup, PaletteSessionView } from "./palette-session-view";

/** The projects of each machine, for the time the project picker of the palette is open. */
@Component({
  selector: "app-palette-places",
  imports: [HeaderSearch, HeaderSearchField, IconDirective, PalettePlaceChoice, TranslatePipe],
  template: `
    <app-header-search
      class="palette-session-settings__heading"
      initialFocus="popover"
      [label]="'common.search' | t"
      [placeholder]="'newSession.searchProjects' | t"
      [(query)]="query"
    >
      <input appHeaderSearchField class="palette-session-settings__search" data-settings-control />
    </app-header-search>
    <div class="palette-session-settings__choices">
      @for (group of view().groups; track group.machine.id) {
        <section [attr.aria-label]="group.machine.label">
          <div class="palette-session-settings__machine">{{ group.machine.label }}</div>
          @for (row of group.rows; track row.choice.id) {
            <app-palette-place-choice
              [machine]="group.machine"
              [choice]="row.choice"
              [selected]="row.selected"
              [locked]="view().locked"
              (chosen)="chosen.emit({ machine: group.machine, projectId: row.choice.id })"
            />
          }
        </section>
      } @empty {
        <div class="palette-session-settings__unavailable">
          {{ "newSession.environmentSearchEmpty" | t }}
        </div>
      }
      @if (profilesRead().kind === "pending") {
        <div role="status" class="palette-session-settings__unavailable">
          {{ "common.loading" | t }}
        </div>
      }
    </div>
    @if (view().canConnect) {
      <button
        type="button"
        class="palette-session-settings__row"
        data-settings-control
        [disabled]="view().locked"
        (click)="session().options.onConnectMachine()"
      >
        <span class="palette-session-settings__icon" aria-hidden="true">
          <svg [appIcon]="plus"></svg>
        </span>
        <span>{{ "newSession.connectMachine" | t }}</span>
      </button>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PalettePlaces {
  readonly session = input.required<PaletteSessionView>();
  readonly query = model.required<string>();
  readonly chosen = output<PalettePlace>();

  protected readonly plus = iconFor("plus");
  protected readonly profilesRead = createReadState(
    () => this.session().options.draft.gateway.cloudProfilesRead,
  );
  protected readonly view = computed(() => {
    const { options } = this.session();
    const { browser, place } = options.draft;
    const { groups, locked } = resolvePaletteSessionSettings(options, this.query());
    const isSelected = ({ machine }: PalettePlaceGroup, projectId: string) =>
      machine.selected &&
      (machine.singleChoice !== undefined ||
        (projectId
          ? browser.projectId === projectId
          : !browser.projectId &&
            (machine.remote ? place.freshWorkspace : place.folder === place.workspacePath())));
    return {
      locked,
      canConnect: place.isAdmin(),
      groups: groups.map((group) => ({
        machine: group.machine,
        rows: group.choices.map((choice) => ({ choice, selected: isSelected(group, choice.id) })),
      })),
    };
  });
}
