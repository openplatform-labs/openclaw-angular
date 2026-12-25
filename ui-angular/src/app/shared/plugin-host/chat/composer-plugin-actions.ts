import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ComposerTasks } from "@ui/lib/chat/composer-tasks.runtime.ts";
import { currentAttachments } from "@ui/pages/chat/components/chat-attachment-draft.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { BindPluginActions, ControlUiComposerDraft } from "@ui/plugins/control-ui-actions.ts";
import { PluginContributions } from "../contributions/plugin-contributions";

/** What the actions of plugins need from a composer. */
export type PluginComposerProps = Pick<
  ChatComposerProps,
  | "draft"
  | "getDraft"
  | "onDraftChange"
  | "attachments"
  | "getAttachments"
  | "pendingAttachmentReads"
  | "getPendingAttachmentReads"
  | "sessionKey"
  | "currentAgentId"
>;

/**
 * The actions of plugins for a draft: those with an icon in the toolbar of the composer, the others
 * above it. Port of ui/src/pages/chat/components/chat-composer-plugin-contributions.tsx.
 */
@Component({
  selector: "app-composer-plugin-actions",
  imports: [PluginContributions],
  template: `
    <openclaw-plugin-contributions
      [kind]="kind()"
      [sessionKey]="chat().sessionKey"
      [agentId]="chat().currentAgentId ?? undefined"
      [presented]="presented()"
      [composer]="draft()"
      [composerToolbar]="toolbar()"
      [bindActionMenu]="bindActionMenu()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerPluginActions {
  readonly kind = input.required<"composer" | "composer-toolbar">();
  readonly chat = input.required<PluginComposerProps>();
  readonly tasks = input.required<ComposerTasks>();
  readonly presented = input(true);
  /** False where the composer has no toolbar: all actions stand above it then. */
  readonly toolbar = input(true);
  /** Hands the actions to a menu in place of drawing buttons. */
  readonly bindActionMenu = input<BindPluginActions>();

  private readonly text = computed(() => this.chat().draft);
  /** Reads everything but the text when a plugin asks. */
  protected readonly draft = computed((): ControlUiComposerDraft => {
    const draft = this.text();
    const { chat, tasks } = this;
    return {
      draft,
      getDraft: () => chat().getDraft?.() ?? chat().draft,
      hasAttachments: () => {
        const now = chat();
        const pending = now.getPendingAttachmentReads?.() ?? now.pendingAttachmentReads ?? 0;
        return currentAttachments(now).length > 0 || pending > 0;
      },
      onDraftChange: (next) => chat().onDraftChange(next),
      tasks: () => tasks(),
      loadTasks: async () => tasks(),
    };
  });
}
