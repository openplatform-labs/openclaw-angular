import { signal } from "@angular/core";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { showToast } from "@ui/lib/toast.ts";

/** Skills that belong to the agent or the project, so an agent may change their files. */
const EDITABLE_SOURCES: ReadonlySet<string> = new Set([
  "openclaw-workspace",
  "agents-skills-project",
]);

/** Asks the agent, in a new chat, to repair a skill whose files are missing. */
export function createFixInChat(options: {
  context: ApplicationContext;
  /** Tracked. */
  snapshot: () => ApplicationGatewaySnapshot | null;
  agentId: () => string | null;
  active: () => boolean;
}) {
  const { context } = options;
  const opening = signal(false);

  const available = (skill: SkillStatusEntry): boolean => {
    const snapshot = options.snapshot();
    return (
      EDITABLE_SOURCES.has(skill.source) &&
      !skill.clawhub &&
      Boolean(options.agentId()) &&
      readSessionMethodAccess(snapshot ?? undefined, {
        method: "sessions.create",
        sessionScope: true,
      }).allowed &&
      canCallGatewayMethod(snapshot, "chat.send", "operator.sessions.write")
    );
  };

  async function run(skill: SkillStatusEntry): Promise<void> {
    const agentId = options.agentId();
    if (!agentId || opening() || !available(skill)) {
      return;
    }
    const { location } = context.router.getState();
    const isCurrent = () =>
      options.active() &&
      context.router.getState().location === location &&
      options.agentId() === agentId;
    const draft = t("skillsPage.fixMissingFilesRequest", {
      name: skill.name,
      path: skill.filePath,
    });
    opening.set(true);
    try {
      const created = await context.sessions.createResult(
        { agentId },
        { reconciliation: "background" },
      );
      if (created && isCurrent()) {
        const target = sessionNavigationTarget({
          context,
          face: "chat",
          sessionKey: created.key,
          agentId,
          exactKey: true,
          focusComposer: true,
          draft,
        });
        context.navigate("chat", target.options);
      }
    } catch (error) {
      if (isCurrent()) {
        showToast({ severity: "error", message: formatUiError(error) });
      }
    } finally {
      opening.set(false);
    }
  }

  return { available, opening: opening.asReadonly(), run };
}
