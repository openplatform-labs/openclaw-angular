import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { WorkspaceIcon } from "../../../shared/cards/workspace-icon";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { ComponentContent } from "../../../shared/floating/floating-content";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import type { ChatPaneHeaderProps } from "./pane-header.types";

registerEnglishCatalog(registerChatSessionEnglish);

@Component({
  selector: "app-copy-mark",
  imports: [IconDirective],
  template: `<svg aria-hidden="true" [appIcon]="icon"></svg>`,
  styles: `
    :host {
      display: inline-flex;
    }

    svg {
      width: var(--list-row-icon-size);
      height: var(--list-row-icon-size);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CopyMark {
  protected readonly icon = iconFor("copy");
}
const COPY_MARK: ComponentContent = { component: CopyMark };

const REVEAL_LABELS: Readonly<Record<string, string>> = {
  darwin: "chat.sessionHeader.revealFinder",
  win32: "chat.sessionHeader.revealFileExplorer",
};

export type ProjectCrumbProps = Pick<
  ChatPaneHeaderProps,
  | "workspaceLabel"
  | "workspaceIcon"
  | "workspaceRoot"
  | "branch"
  | "canReveal"
  | "platform"
  | "copiedAction"
  | "mergedChrome"
  | "onMenuOpenChange"
  | "onMenuAction"
>;

/** The project of the session, with a menu to copy its path and branch or to open its folder. */
@Component({
  selector: "app-project-crumb",
  imports: [IconDirective, Menu, MenuTrigger, TextOverflowDirective, TranslatePipe, WorkspaceIcon],
  template: `
    @let header = this.header();
    <div class="chat-pane__workspace-menu">
      <button
        type="button"
        class="chat-pane__workspace-chip"
        [class.chat-pane__workspace-chip--fallback-icon]="!copied() && !header.workspaceIcon"
        [attr.aria-label]="label()"
        [appMenuTrigger]="menu"
      >
        @if (!header.mergedChrome) {
          @if (copied()) {
            <svg [appIcon]="icons.check"></svg>
          } @else if (header.workspaceIcon) {
            <openclaw-workspace-icon [source]="header.workspaceIcon" />
          } @else {
            <svg [appIcon]="icons.folder"></svg>
          }
        }
        <span appTextOverflow>{{
          copied() ? ("chat.sessionHeader.copied" | t) : header.workspaceLabel
        }}</span>
      </button>
      <app-menu
        #menu
        panelClass="chat-pane__workspace-panel"
        placement="bottom-start"
        [label]="label()"
        [items]="items"
        (itemSelect)="select($event)"
        (openChange)="header.onMenuOpenChange($event)"
      />
    </div>
  `,
  styleUrl: "./styles/project-crumb.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectCrumb {
  readonly header = input.required<ProjectCrumbProps>();

  protected readonly icons = { check: iconFor("check"), folder: iconFor("folder") };
  protected readonly copied = computed(() => {
    const action = this.header().copiedAction;
    return action === "copy-path" || action === "copy-branch";
  });
  protected readonly label = computed(() =>
    t("chat.sessionHeader.workspaceAria", { workspace: this.header().workspaceLabel ?? "" }),
  );
  protected readonly items = computed((): readonly MenuEntry[] => {
    const { branch, canReveal, copiedAction, platform, workspaceRoot } = this.header();
    const copies = (
      [
        ["copy-path", "listTree", workspaceRoot, "chat.sessionHeader.copyPath"],
        ["copy-branch", "gitBranch", branch, "chat.sessionHeader.copyBranch"],
      ] as const
    ).flatMap(([id, icon, value, label]) =>
      value
        ? [
            {
              id,
              icon: iconFor(icon),
              label: t(copiedAction === id ? "chat.sessionHeader.copied" : label),
              details: COPY_MARK,
            },
          ]
        : [],
    );
    return canReveal && workspaceRoot
      ? [
          ...copies,
          { kind: "separator", id: "reveal-separator" },
          {
            id: "reveal",
            icon: iconFor("folder"),
            label: t(REVEAL_LABELS[platform ?? ""] ?? "chat.sessionHeader.revealFileManager"),
          },
        ]
      : copies;
  });

  protected select(event: MenuSelectEvent): void {
    const { id } = event.detail;
    if (id === "reveal" || id === "copy-path" || id === "copy-branch") {
      this.header().onMenuAction(id);
    }
  }
}
