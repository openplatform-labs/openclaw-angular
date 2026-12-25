import {
  afterRenderEffect,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { PluginsListResult } from "@openclaw/gateway-protocol";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { PluginIconOwner, pluginIconFetchContext } from "@ui/pages/plugins/plugin-icon-owner.ts";
import { observeResize } from "../../../core/adapters/observers";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

type InstalledPlugin = Pick<
  PluginsListResult["plugins"][number],
  "id" | "name" | "installed" | "hasIcon"
>;

/** The plugin that the draft is written for: the text starts with its id. */
export type PluginPrompt = {
  readonly id: string;
  readonly name: string;
  readonly iconUrl: string | undefined;
  /** The start of the draft that the name covers. */
  readonly reference: string;
  /** What follows the reference. */
  readonly rest: string;
};

export interface PluginPromptState {
  readonly prompt: Signal<PluginPrompt | null>;
  /** The icon could not be shown. */
  iconFailed(): void;
}

/** A person at the start of the text wins over a plugin with the same name. */
export function readPluginPrefix(
  text: string,
  mentions: readonly HumanMention[],
): string | undefined {
  return mentions.some((mention) => mention.start === 0)
    ? undefined
    : /^@([A-Za-z0-9][A-Za-z0-9._/-]*)(?=\s)/u.exec(text)?.[1];
}

/**
 * Names the plugin of a draft such as "@github open the last issue". It asks the Gateway for the
 * installed plugins once the text has that form, and again when the plugins change. A failed
 * request leaves the text as it is. Port of chat-composer-plugin-prompt.tsx and its slot in
 * ui/src/pages/chat/components. Create it in an injection context.
 */
export function createPluginPrompt(options: {
  readonly text: Signal<string>;
  readonly mentions: Signal<readonly HumanMention[]>;
  readonly disabled: Signal<boolean>;
}): PluginPromptState {
  const gateway = inject(GatewayService);
  const context = inject(APPLICATION_CONTEXT);
  const icons = signal<Readonly<Record<string, string>>>({});
  const prefix = computed(() =>
    options.disabled() ? undefined : readPluginPrefix(options.text(), options.mentions()),
  );
  const wanted = computed(() => prefix() !== undefined);
  const client = computed(() => {
    const snapshot = gateway.snapshot();
    return canCallGatewayMethod(snapshot, "plugins.list", "operator.read") ? snapshot.client : null;
  });
  const generation = computed(() => gateway.snapshot().pluginCapabilities?.generation);
  const connection = computed(
    () => ({ client: gateway.snapshot().client, revision: gateway.store.connectionRevision }),
    { equal: (a, b) => a.client === b.client && a.revision === b.revision },
  );
  // Another connection may have other plugins, so the old list ends with it.
  const plugins = linkedSignal<unknown, readonly InstalledPlugin[]>({
    source: connection,
    computation: () => [],
  });
  const iconOwner = new PluginIconOwner({
    getFetchContext: () => pluginIconFetchContext(context),
    isConnected: () => untracked(gateway.connected),
    onUrlsChange: (urls) => icons.set(urls),
  });
  inject(DestroyRef).onDestroy(() => iconOwner.reset());

  effect((onCleanup) => {
    connection();
    generation();
    const source = client();
    if (!wanted() || !source) {
      plugins.set([]);
      return;
    }
    let current = true;
    onCleanup(() => {
      current = false;
    });
    void source.request<PluginsListResult>("plugins.list", {}).then(
      (result) => {
        if (current) {
          plugins.set(result.plugins);
        }
      },
      () => {
        if (current) {
          plugins.set([]);
        }
      },
    );
  });

  const plugin = computed(() => {
    const id = prefix();
    return id === undefined
      ? undefined
      : plugins().find((entry) => entry.installed && entry.id === id);
  });
  effect((onCleanup) => {
    const current = plugin();
    client();
    if (current?.hasIcon) {
      untracked(() => iconOwner.load(current.id));
      onCleanup(() => iconOwner.reset());
    }
  });

  return {
    prompt: computed(() => {
      const current = plugin();
      if (!current) {
        return null;
      }
      const reference = `@${current.id}`;
      return {
        id: current.id,
        name: current.name?.trim() || current.id,
        iconUrl: icons()[current.id],
        reference,
        rest: options.text().slice(reference.length),
      };
    }),
    iconFailed() {
      const current = untracked(plugin);
      if (current) {
        iconOwner.handleError(current.id);
      }
    },
  };
}

/** The elements that show the name of a plugin over the text field. */
export interface PluginPromptElements {
  readonly input: HTMLTextAreaElement;
  /** Shows the name. */
  readonly label: HTMLElement;
  /** Shows the id as the text field does. */
  readonly reference: HTMLElement;
}

/**
 * Keeps the caret of the text field in place while the name of a plugin covers its id. The text
 * field gets the attribute `data-native-plugin-draft` where the id itself must show: the name does
 * not fit, or the caret is inside the id. Create it in an injection context.
 */
export function createPluginPromptOverlay(options: {
  readonly prompt: Signal<Pick<PluginPrompt, "reference"> | null>;
  readonly elements: Signal<PluginPromptElements | undefined>;
}): void {
  const reference = computed(() => options.prompt()?.reference);
  afterRenderEffect({
    read: (onCleanup) => {
      const prefix = reference();
      const elements = options.elements();
      if (prefix === undefined || !elements) {
        return;
      }
      const { input, label, reference: id } = elements;
      let fits = false;
      const syncSelection = () => {
        const editingId =
          input.ownerDocument.activeElement === input && input.selectionStart < prefix.length;
        input.toggleAttribute("data-native-plugin-draft", !fits || editingId);
      };
      const stop = observeResize([label, id, input], () => {
        const idWidth = id.getBoundingClientRect().width;
        const nameWidth = label.getBoundingClientRect().width;
        fits = label.scrollWidth <= label.clientWidth && idWidth <= input.clientWidth;
        input.style.setProperty("--plugin-mention-offset", `${nameWidth - idWidth}px`);
        syncSelection();
      });
      const events = ["selectionchange", "focus", "blur"];
      for (const event of events) {
        input.addEventListener(event, syncSelection);
      }
      onCleanup(() => {
        stop();
        for (const event of events) {
          input.removeEventListener(event, syncSelection);
        }
        input.removeAttribute("data-native-plugin-draft");
        input.style.removeProperty("--plugin-mention-offset");
      });
    },
  });
}
