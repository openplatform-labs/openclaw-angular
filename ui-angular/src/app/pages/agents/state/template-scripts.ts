import { computed, linkedSignal } from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createGatewayResource } from "../../../core/adapters/gateway-resource";

registerEnglishCatalog(registerSettingsEnglish);

type ScriptProblem = { conflict: true; blockingPath?: string } | { unavailable: true };
type ScriptReview = { content: string; enabled: boolean; reviewToken?: string };

type ScriptState = { review?: ScriptReview; problem?: string; unavailable?: true; busy?: true };

/**
 * Optional scripts in the workspace of an agent. A script is enabled only with the token of the
 * review that showed its content. Call it in an injection context.
 */
export function createTemplateScripts(options: {
  gateway?: () => ApplicationGateway;
  /** Null without an agent or without permission to write its files. */
  agentId: () => string | null;
}) {
  const list = createGatewayResource<string[], string | null>({
    ...(options.gateway ? { gateway: options.gateway } : {}),
    owner: options.agentId,
    access: (snapshot) =>
      canCallGatewayMethod(snapshot, "templates.scripts.list", "operator.admin", {
        requireAdvertisement: false,
      }),
    read: async ({ client, owner, signal: abort }) =>
      (
        await client.request<{ paths: string[] }>(
          "templates.scripts.list",
          { agentId: owner },
          { signal: abort },
        )
      ).paths,
  });
  const client = computed(() => list.page.client());
  const agentId = computed(options.agentId);
  /** Forgotten with the agent or the connection it was read from. */
  const scripts = linkedSignal<unknown, ReadonlyMap<string, ScriptState>>({
    source: () => ({ agentId: agentId(), client: client() }),
    computation: () => new Map(),
  });

  async function request(path: string, reviewToken?: string): Promise<void> {
    const scope = list.capture();
    const state = scripts().get(path) ?? {};
    if (!scope || state.busy || state.unavailable) {
      return;
    }
    // Closing a panel during a request also ends its result.
    const running: ScriptState = {
      ...(state.review ? { review: state.review } : {}),
      busy: true,
    };
    const settle = (next: ScriptState) => {
      if (scope.isCurrent() && scripts().get(path) === running) {
        scripts.update((current) => new Map(current).set(path, next));
      }
    };
    scripts.update((current) => new Map(current).set(path, running));
    const target = { agentId: scope.owner, path };
    try {
      const result = reviewToken
        ? await scope.client.request<{ enabled: true } | ScriptProblem>(
            "templates.scripts.enable",
            { ...target, reviewToken },
          )
        : await scope.client.request<ScriptReview | ScriptProblem>(
            "templates.scripts.review",
            target,
          );
      if ("unavailable" in result) {
        settle({ unavailable: true, problem: t("agents.files.scriptUnavailable") });
      } else if ("conflict" in result) {
        settle({
          problem: result.blockingPath
            ? t("agents.files.scriptFolderBlocked", { path: result.blockingPath })
            : t("agents.files.scriptConflict"),
        });
      } else if ("content" in result) {
        settle({ review: result });
      } else {
        settle(state.review ? { review: { content: state.review.content, enabled: true } } : {});
      }
    } catch {
      settle({
        problem: t(reviewToken ? "agents.files.scriptEnableFailed" : "agents.files.scriptFailed"),
      });
    }
  }

  return {
    rows: computed(() =>
      (list.data() ?? []).map((path) => {
        const { busy, problem, review, unavailable } = scripts().get(path) ?? {};
        return {
          path,
          busy: busy === true,
          problem,
          content: review?.content,
          enabled: review?.enabled === true,
          canReview: !review && !unavailable,
          canEnable: Boolean(review?.reviewToken),
        };
      }),
    ),
    listError: computed(() =>
      list.status().error === null ? null : t("agents.files.scriptListFailed"),
    ),
    retryList: () => list.load(),
    review: (path: string) => request(path),
    async enable(path: string): Promise<void> {
      const token = scripts().get(path)?.review?.reviewToken;
      if (token) {
        await request(path, token);
      }
    },
    cancel(path: string): void {
      if (!scripts().get(path)?.busy) {
        scripts.update((current) => {
          const next = new Map(current);
          next.delete(path);
          return next;
        });
      }
    },
  };
}

export type TemplateScripts = ReturnType<typeof createTemplateScripts>;
