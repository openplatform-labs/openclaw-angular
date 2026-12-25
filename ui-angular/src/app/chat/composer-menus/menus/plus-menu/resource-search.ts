import {
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { McpAppMentionResult } from "@openclaw-src/shared/mcp-app-extensions.js";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import { appendChatAttachmentFiles } from "@ui/pages/chat/components/chat-attachments.ts";
import { createTimeout } from "../../../../core/adapters/timers";
import { GatewayService } from "../../../../core/gateway/gateway.service";
import {
  backItem,
  item,
  message,
  scrollGroup,
  section,
  type PlusMenuEntry,
} from "./plus-menu-entries";
import type { PlusMenuResourceCatalog } from "./plus-menu-options";

registerMcpAppEnglish();

const SEARCH_DELAY_MS = 150;

type Resource = McpAppMentionResult["resources"][number];
type SearchError = "mcpApp.errors.unsupportedResources" | "mcpApp.resourceSearchFailed";
type Request = {
  readonly id: number;
  readonly client: GatewayBrowserClient;
  readonly target: ReturnType<PlusMenuResourceCatalog["target"]>;
  readonly server: string;
  readonly query: string;
  /** Gateway, session, app and version of the text. A new request belongs to another key. */
  readonly key: string;
};
type Answer = {
  readonly request: Request;
  readonly resources: readonly Resource[];
  readonly error: SearchError | null;
};

/** Where the focus belongs after a change of the menu. */
export type PlusMenuFocus = "first" | "search" | { readonly item: string };

export interface ResourceSearch {
  readonly entries: Signal<readonly PlusMenuEntry[]>;
  /** False for a row of another view. `close` says that the file is attached. */
  select(id: string): { readonly close: boolean; readonly leave?: boolean };
  /** Asks again, because the resources of an app change. */
  reopen(): void;
}

const errorOf = (error: unknown): SearchError =>
  asOptionalRecord(asOptionalRecord(error)?.["details"])?.["code"] ===
  "MCP_APP_UNSUPPORTED_MENTION_RESULT"
    ? "mcpApp.errors.unsupportedResources"
    : "mcpApp.resourceSearchFailed";

/**
 * Searches the resources of the apps of a session, and attaches one as a text file. An answer
 * counts only for the text, app, session and connection that it was asked for. Port of
 * ui/src/pages/chat/components/chat-composer-resource-menu.tsx. Create it in an injection context.
 */
export function createResourceSearch(options: {
  readonly catalog: Signal<PlusMenuResourceCatalog | undefined>;
  /** The menu is open and shows this view. */
  readonly shown: Signal<boolean>;
  readonly attachments: Signal<ChatAttachmentControlsProps>;
  readonly focus: (target: PlusMenuFocus) => void;
}): ResourceSearch {
  const { catalog, shown, attachments, focus } = options;
  const gateway = inject(GatewayService);
  const servers = computed(
    () =>
      catalog()
        ?.servers()
        .filter((server) => server.mentionTool) ?? [],
  );
  const serverName = linkedSignal<ReturnType<typeof servers>, string>({
    source: servers,
    computation: (list, previous) =>
      previous && list.some((server) => server.serverName === previous.value)
        ? previous.value
        : (list[0]?.serverName ?? ""),
  });
  const canChooseApp = computed(() => servers().length > 1);
  const choosingApp = linkedSignal({
    source: () => `${shown()}:${canChooseApp()}`,
    computation: () => false,
  });

  const query = signal("");
  /** The version of the text, and the one that the Gateway is asked about. */
  const edited = signal(0);
  const settled = signal(0);
  const typing = createTimeout(() => settled.set(untracked(edited)), SEARCH_DELAY_MS);
  const ask = () => {
    typing.cancel();
    edited.update((version) => version + 1);
    settled.set(untracked(edited));
  };

  const scope = computed(() => {
    gateway.snapshot();
    const target = catalog()?.target();
    return [gatewayPresentationScope(gateway.store).key, target?.sessionKey, target?.agentId];
  });
  let lastId = 0;
  const request = computed<Request | null>(
    () => {
      const source = catalog();
      const { client } = gateway.snapshot();
      const server = serverName();
      if (!client || !source?.available() || !server || settled() !== edited()) {
        return null;
      }
      return {
        id: ++lastId,
        client,
        target: source.target(),
        server,
        query: untracked(query),
        key: JSON.stringify([...scope(), server, settled()]),
      };
    },
    { equal: (left, right) => left?.key === right?.key },
  );
  const answer = signal<Answer | null>(null);
  const current = computed(() => {
    const received = answer();
    return received && received.request === request() ? received : null;
  });
  let sent: Request | null = null;
  effect(() => {
    const next = request();
    if (!next || !shown() || sent === next) {
      return;
    }
    sent = next;
    const { client, target, server: name, query: text } = next;
    void client
      .request<McpAppMentionResult>("mcp.app.mention", {
        ...target,
        serverName: name,
        query: text,
      })
      .then(
        ({ resources }) => ({ request: next, resources, error: null }),
        (error: unknown) => ({ request: next, resources: [], error: errorOf(error) }),
      )
      .then((received) => {
        if (sent === next) {
          answer.set(received);
        }
      });
  });
  const refused = signal<Request | null>(null);

  const appEntries = (): readonly PlusMenuEntry[] => [
    backItem(t("mcpApp.chooseApp")),
    scrollGroup(
      "resource-apps",
      servers().map((server) =>
        item(`app:${server.serverName}`, server.label, {
          icon: "plug",
          selected: server.serverName === serverName(),
        }),
      ),
    ),
  ];
  const resultEntries = (): readonly PlusMenuEntry[] => {
    const result = current();
    if (!result) {
      return [message("loading", t("common.loading"), "status")];
    }
    if (result.error) {
      return [
        message("error", t(result.error), "alert"),
        item("retry", t("common.retry"), { icon: "refresh" }),
      ];
    }
    return result.resources.length > 0
      ? [
          scrollGroup(
            "resource-results",
            result.resources.map((resource, index) =>
              item(`resource:${result.request.id}:${index}`, resource.title || resource.name, {
                icon: "fileText",
                note: resource.description,
              }),
            ),
          ),
        ]
      : [message("empty", t("mcpApp.noResources"), "status")];
  };

  const attach = (id: string): boolean => {
    const result = untracked(current);
    const prefix = `resource:${result?.request.id}:`;
    const resource = id.startsWith(prefix)
      ? result?.resources[Number(id.slice(prefix.length))]
      : undefined;
    if (!result || !resource || !untracked(shown) || !untracked(() => catalog()?.available())) {
      return false;
    }
    const file = new File(
      [JSON.stringify({ serverName: result.request.server, resource }, null, 2)],
      `${(resource.title || resource.name).replace(/[\\/]/gu, "-")}.txt`,
      { type: "text/plain" },
    );
    if (appendChatAttachmentFiles([file], untracked(attachments)) > 0) {
      return true;
    }
    refused.set(result.request);
    return false;
  };

  return {
    entries: computed(() => {
      if (choosingApp()) {
        return appEntries();
      }
      const list = servers();
      const source = list.find((server) => server.serverName === serverName());
      const failed = refused();
      return [
        backItem(t("mcpApp.resources")),
        {
          kind: "search",
          id: "resource-search",
          label: t("common.search"),
          query: query(),
          change: (text) => {
            edited.update((version) => version + 1);
            query.set(text);
            typing.schedule();
          },
        },
        ...(source
          ? [
              list.length === 1
                ? section("resource-source", source.label)
                : item("choose-app", source.label, { icon: "plug", opens: true }),
            ]
          : []),
        ...resultEntries(),
        ...(failed && failed === request()
          ? [message("attachment-error", t("mcpApp.attachmentFailed"), "alert")]
          : []),
      ];
    }),
    select(id) {
      if (id === "back") {
        if (!untracked(choosingApp)) {
          return { close: false, leave: true };
        }
        choosingApp.set(false);
        focus("search");
      } else if (id === "choose-app") {
        choosingApp.set(true);
        focus({ item: `app:${untracked(serverName)}` });
      } else if (id.startsWith("app:")) {
        serverName.set(id.slice("app:".length));
        choosingApp.set(false);
        ask();
        focus("search");
      } else if (id === "retry") {
        ask();
        focus("search");
      } else {
        return { close: attach(id) };
      }
      return { close: false };
    },
    reopen() {
      if (untracked(current)) {
        ask();
      }
    },
  };
}
