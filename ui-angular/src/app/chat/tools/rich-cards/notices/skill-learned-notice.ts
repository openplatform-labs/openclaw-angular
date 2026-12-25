import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { SkillsWorkshopUndoResult } from "@openclaw/gateway-protocol";
import type { SkillWorkshopChangeNotice } from "@openclaw-src/shared/skill-workshop-change-notice.js";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import { Spinner } from "../../../../shared/ui/spinner";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

type Undo = {
  readonly pending: boolean;
  readonly status?: SkillsWorkshopUndoResult["status"];
  readonly error?: string;
};

/** A run wrote or changed skills. Opens them in the workshop, and takes the change back. */
@Component({
  selector: "openclaw-chat-skill-learned-notice",
  imports: [IconDirective, Spinner, TranslatePipe],
  templateUrl: "./skill-learned-notice.html",
  styleUrl: "../styles/skill-learned-notice.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSkillLearnedNotice {
  readonly notice = input<SkillWorkshopChangeNotice>();

  private readonly context = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly snapshot = subscribableSignal(
    () => this.context?.gateway,
    (gateway) => gateway.snapshot,
  );
  /** Another notice starts without the result of the last one. */
  private readonly state = linkedSignal<SkillWorkshopChangeNotice | undefined, Undo>({
    source: this.notice,
    computation: () => ({ pending: false }),
  });
  private destroyed = false;

  protected readonly lightbulb = iconFor("lightbulb");
  protected readonly check = iconFor("check");
  protected readonly undoIcon = iconFor("rotateCcw");
  protected readonly pending = computed(() => this.state().pending);
  protected readonly undoStatus = computed(() => this.state().status);
  protected readonly error = computed(() => this.state().error);
  protected readonly canUndo = computed(() =>
    canCallGatewayMethod(this.snapshot(), "skills.workshop.undo", "operator.admin"),
  );
  protected readonly skills = computed(() =>
    (this.notice()?.skills ?? []).map(({ action, name, summary }) => {
      const verb = t(`chat.skillLearned.${action}`);
      const open = t("chat.skillLearned.open", { name });
      return {
        name,
        verb,
        title: summary ? `${summary}\n${open}` : open,
        label: `${verb} ${name}${summary ? `: ${summary}` : ""}. ${open}`,
      };
    }),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected openSkill(name: string): void {
    const notice = this.notice();
    if (notice) {
      this.context?.agentSelection.set(normalizeAgentId(notice.agentId));
      this.context?.navigate("skill-workshop", { search: `?skill=${encodeURIComponent(name)}` });
    }
  }

  protected async undo(): Promise<void> {
    const notice = this.notice();
    const { context } = this;
    const snapshot = context?.gateway.snapshot;
    const client = snapshot?.phase === "connected" ? snapshot.client : null;
    if (
      !notice ||
      !context ||
      !client ||
      this.pending() ||
      this.undoStatus() ||
      !canCallGatewayMethod(snapshot, "skills.workshop.undo", "operator.admin")
    ) {
      return;
    }
    // The answer of an earlier connection says nothing about this gateway.
    const settle = (state: Undo) => {
      if (!this.destroyed && untracked(this.notice) === notice) {
        this.state.set(
          context.gateway.snapshot.client === client ? state : { pending: false },
        );
      }
    };
    this.state.set({ pending: true });
    try {
      const { status } = await client.request<SkillsWorkshopUndoResult>("skills.workshop.undo", {
        agentId: notice.agentId,
        runId: notice.runId,
      });
      settle({ pending: false, status });
    } catch (error) {
      settle({ pending: false, error: formatUiError(error) });
    }
  }
}
