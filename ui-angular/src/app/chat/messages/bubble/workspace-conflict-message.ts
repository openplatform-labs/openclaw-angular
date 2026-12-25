import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  visibleWorkspaceConflictPaths,
  workspaceConflictCount,
  workspaceConflictPathForDisplay,
  type WorkspaceResultConflict,
} from "@ui/pages/chat/workspace-conflict.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { useMessageStyles } from "./message-styles";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * A worker's files that could not be put back into the workspace. The element itself is the bubble:
 * the caller sets the attributes that identify the message.
 */
@Component({
  selector: "app-workspace-conflict-message",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="chat-workspace-conflict-event" role="status">
      <div class="chat-workspace-conflict-event__header">
        <span aria-hidden="true"><svg [appIcon]="warning"></svg></span>
        <strong>{{
          (count() === 1
            ? "chat.workspaceConflict.eventTitleOne"
            : "chat.workspaceConflict.eventTitleMany"
          ) | t: { count: count().toString() }
        }}</strong>
      </div>
      <p>{{ "chat.workspaceConflict.eventDescription" | t }}</p>
      <ul class="chat-workspace-conflict-paths">
        @for (path of paths(); track $index) {
          <li>
            <code>{{ path }}</code>
          </li>
        }
      </ul>
      @if (visible().remaining > 0) {
        <div class="chat-workspace-conflict-more">
          {{ "chat.workspaceConflict.morePaths" | t: { count: visible().remaining.toString() } }}
        </div>
      }
      <div class="chat-workspace-conflict-ref">
        <span>{{ "chat.workspaceConflict.stagedResult" | t }}</span>
        <code>{{ conflict().stagedResultRef }}</code>
      </div>
    </div>
  `,
  host: { class: "chat-bubble chat-bubble--workspace-conflict" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceConflictTranscriptMessage {
  readonly conflict = input.required<WorkspaceResultConflict>();

  protected readonly warning = iconFor("alertTriangle");
  protected readonly count = computed(() => workspaceConflictCount(this.conflict()));
  protected readonly visible = computed(() => visibleWorkspaceConflictPaths(this.conflict()));
  protected readonly paths = computed(() =>
    this.visible().paths.map(workspaceConflictPathForDisplay),
  );

  constructor() {
    useMessageStyles();
  }
}
