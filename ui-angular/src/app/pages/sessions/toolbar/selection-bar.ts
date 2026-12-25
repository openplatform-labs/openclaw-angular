import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { SessionsPageStore } from "../state";

/** Takes the place of the toolbar while sessions are selected. */
@Component({
  selector: "app-session-selection-bar",
  imports: [CdsButton, IconButton, IconDirective, TranslatePipe],
  template: `
    @let count = store.selectedKeys().size;
    <span class="sessions-selection__count" role="status">{{
      "sessionsView.selected" | t: { count: "" + count }
    }}</span>
    <cds-button
      kind="ghost"
      size="sm"
      class="sessions-selection__all"
      [disabled]="store.list().rootKeys.length === 0"
      (click)="store.toggleSelectAllVisible()"
      >{{ "sessionsView.selectAll" | t }}</cds-button
    >
    <span class="sessions-controls__fill"></span>
    <cds-button
      kind="ghost"
      size="sm"
      class="sessions-selection__archive"
      [disabled]="count === 0 || store.loading() || !!store.archiveDisabledReason()"
      [attr.title]="store.archiveDisabledReason()"
      (click)="archive()"
      ><span>{{ "sessionsView.archive" | t }}</span
      ><svg slot="icon" [appIcon]="icons.archive"></svg
    ></cds-button>
    <cds-button
      kind="danger-ghost"
      size="sm"
      class="sessions-selection__delete"
      [disabled]="count === 0 || store.loading() || !!store.deleteSelectedDisabledReason()"
      [attr.title]="store.deleteSelectedDisabledReason()"
      (click)="remove()"
      ><span>{{ "sessionsView.deleteSelectedEllipsis" | t }}</span
      ><svg slot="icon" [appIcon]="icons.trash"></svg
    ></cds-button>
    <button
      appIconButton
      class="sessions-selection__exit"
      [icon]="icons.close"
      [label]="'sessionsView.stopSelecting' | t"
      [tooltip]="false"
      (click)="store.stopSelecting()"
    ></button>
  `,
  // From ui/src/styles/sessions.css.
  styles: `
    .sessions-selection__count {
      margin-inline-end: 4px;
      color: var(--text-strong);
      font-weight: 600;
      white-space: nowrap;
    }

    .sessions-selection__exit {
      margin-inline-end: -6px;
    }

    @media (max-width: 640px) {
      .sessions-controls--selecting {
        .sessions-selection__count {
          font-size: 16px;
          line-height: 40px;
        }

        .sessions-selection__exit {
          order: 1;
          margin-inline-start: auto;
        }

        .sessions-controls__fill {
          order: 2;
          flex: 0 0 100%;
          height: 0;
          margin: 0;
        }

        .sessions-selection__archive,
        .sessions-selection__delete {
          order: 3;
        }
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sessions-controls sessions-controls--selecting",
    role: "toolbar",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSelectionBar {
  protected readonly store = inject(SessionsPageStore);
  protected readonly icons = {
    archive: iconFor("archive"),
    trash: iconFor("trash"),
    close: iconFor("x"),
  };
  protected readonly label = () => t("sessionsView.filterControls");

  protected archive(): void {
    if (this.store.selectedKeys().size > 0 && !this.store.archiveDisabledReason()) {
      void this.store.archiveSelected();
    }
  }

  protected remove(): void {
    if (this.store.selectedKeys().size > 0 && !this.store.deleteSelectedDisabledReason()) {
      void this.store.deleteSelected();
    }
  }
}
