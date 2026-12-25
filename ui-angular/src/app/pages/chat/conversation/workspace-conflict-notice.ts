import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Button } from "../../../shared/ui/button";
import { CopyButton } from "../../../shared/ui/copy-button";
import { iconFor } from "../../../shared/ui/icons";
import type { WorkspaceConflictNotice } from "../view/notice-content";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

/**
 * Files that the cloud and this computer both changed, with git commands to copy: one to look at
 * the version of the cloud, and one to take it.
 */
@Component({
  selector: "app-workspace-conflict-notice",
  imports: [Button, CopyButton, IconDirective, TranslatePipe],
  templateUrl: "./workspace-conflict-notice.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceConflictNoticeCard {
  readonly notice = input.required<WorkspaceConflictNotice>();

  protected readonly icons = {
    warning: iconFor("alertTriangle"),
    chevron: iconFor("chevronUp"),
    close: iconFor("x"),
  };
  protected readonly commands = computed(() => {
    const { commands } = this.notice();
    return (
      commands && [
        {
          text: commands.inspect,
          title: "chat.workspaceConflict.inspectCloud",
          copy: "chat.workspaceConflict.copyInspectCommand",
        },
        {
          text: commands.takeCloud,
          title: "chat.workspaceConflict.takeCloud",
          copy: "chat.workspaceConflict.copyTakeCommand",
        },
      ]
    );
  });

  protected copy(event: MouseEvent, text: string, idleLabel: string, label: HTMLElement): void {
    void handleCopyButton(event, text, idleLabel, { label });
  }

  /** The button is inside the summary, which would open or close the card. */
  protected dismiss(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.notice().onDismiss?.();
  }
}
