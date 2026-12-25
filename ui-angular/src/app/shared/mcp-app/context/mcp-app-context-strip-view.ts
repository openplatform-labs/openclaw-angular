import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import {
  type McpAppContextEntry,
  mcpAppContextItemTitle,
  type McpAppContextState,
  mcpAppContextThumbnail,
  publishMcpAppContext,
  readMcpAppContexts,
} from "@ui/lib/mcp-app-context.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { IconDirective } from "../../carbon/icon.directive";
import { IconButton } from "../../ui/icon-button";
import { iconFor } from "../../ui/icons";
import { McpAppOperationError } from "../operation-error";

registerEnglishCatalog(registerMcpAppEnglish);

type ContextContent = NonNullable<NonNullable<McpAppContextState>["content"]>[number];

type ContextItem = {
  readonly title: string;
  readonly thumbnail: string | null;
  /** The thumbnail is the small icon of a link. */
  readonly isIcon: boolean;
  /** Undefined removes all that the app has added. */
  readonly index: number | undefined;
  readonly whole: boolean;
};

const KINDS: Readonly<Record<string, string>> = {
  image: "mcpApp.imageContent",
  text: "mcpApp.textContent",
};

function contextItem(entry: McpAppContextEntry, content: ContextContent, index: number) {
  const kind = t(KINDS[content.type] ?? "mcpApp.resourceContent");
  const thumbnail = mcpAppContextThumbnail(content);
  const isIcon =
    content.type === "resource_link" &&
    content.icons?.some((icon: { src: string }) => icon.src === thumbnail) === true;
  const title = mcpAppContextItemTitle(content, `${entry.title} · ${kind}`);
  return { title, thumbnail, isIcon, index, whole: false } satisfies ContextItem;
}

type Removal = { readonly current: () => boolean; readonly result: Promise<void> };

/** The items of McpAppContextStrip. Port of mcp-app-context-strip-view.tsx in ui/src. */
@Component({
  selector: "app-mcp-app-context-strip-view",
  imports: [IconButton, IconDirective, McpAppOperationError, TranslatePipe],
  templateUrl: "./mcp-app-context-strip-view.html",
  styleUrl: "./mcp-app-context-strip-view.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppContextStripView {
  readonly sessionKey = input.required<string>();
  readonly agentId = input.required<string>();
  readonly entries = input.required<readonly McpAppContextEntry[]>();

  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private readonly snapshot = storeSignal(this.gateway, () => this.gateway.snapshot);
  private mounted = true;
  /** The last removal that was started, for its error. */
  private readonly removal = signal<Removal | undefined>(undefined);
  /** The views of which something is being removed. */
  private readonly pending = signal<ReadonlyMap<string, Removal>>(new Map());
  protected readonly currentRemoval = computed(() => {
    const removal = this.removal();
    return removal?.current() ? removal : undefined;
  });
  protected readonly rows = computed(() =>
    this.entries().map((entry) => {
      const items: ContextItem[] = (entry.state?.content ?? []).map(
        (content: ContextContent, index: number) => contextItem(entry, content, index),
      );
      if (entry.state?.structuredContent) {
        const { title } = entry;
        items.push({ title, thumbnail: null, isIcon: false, index: undefined, whole: true });
      }
      const pending = this.pending().get(entry.viewId)?.current() === true;
      return { entry, viewId: entry.viewId, items, pending };
    }),
  );
  protected readonly document = iconFor("fileText");
  protected readonly close = iconFor("x");

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.mounted = false));
  }

  protected async remove(entry: McpAppContextEntry, index: number | undefined): Promise<void> {
    const { client, phase } = this.gateway.snapshot;
    const { state } = entry;
    if (!client || !state || phase !== "connected") {
      return;
    }
    const scope = gatewayPresentationScope(this.gateway).key;
    const sessionKey = this.sessionKey();
    const agentId = this.agentId();
    const current = () => {
      this.snapshot();
      return (
        this.mounted &&
        this.gateway.snapshot.client === client &&
        gatewayPresentationScope(this.gateway).key === scope &&
        this.sessionKey() === sessionKey &&
        this.agentId() === agentId
      );
    };
    const result = (async () => {
      try {
        const response = await client.request<{ state: McpAppContextState }>(
          "mcp.app.removeModelContext",
          {
            sessionKey: entry.sessionKey,
            agentId: entry.agentId,
            viewId: entry.viewId,
            updateId: state.updateId,
            ...(index === undefined ? {} : { index }),
          },
        );
        const shown = readMcpAppContexts(client, sessionKey, agentId).find(
          ({ viewId }) => viewId === entry.viewId,
        );
        if (current() && shown?.state?.updateId === state.updateId) {
          publishMcpAppContext(client, { ...entry, state: response.state });
        }
      } catch (error) {
        if (current()) {
          throw error;
        }
      }
    })();
    const removal: Removal = { current, result };
    this.removal.set(removal);
    this.pending.update((pending) => new Map(pending).set(entry.viewId, removal));
    await result.catch(() => undefined);
    this.pending.update((pending) => {
      const next = new Map(pending);
      if (next.get(entry.viewId) === removal) {
        next.delete(entry.viewId);
      }
      return next;
    });
  }
}
