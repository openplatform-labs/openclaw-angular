import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PluginIconOwner, pluginIconFetchContext } from "@ui/pages/plugins/plugin-icon-owner.ts";
import { storeSignal } from "../../../core/state/store-signal";
import { createSettledRead } from "../../agents/state/settled-read";
import type {
  TemplatePluginPresentation,
  TemplatePluginRelease,
} from "./template-plugin-presentation";
import type { TemplatesCatalog } from "./templates-catalog";

registerEnglishCatalog(registerTemplatesEnglish);

const CLAWHUB_ORIGIN = "https://clawhub.ai";

export type TemplatePluginListing = {
  readonly name: string;
  readonly presentation: TemplatePluginPresentation | undefined;
  /** Without "@". Undefined when neither the package name nor the listing names an owner. */
  readonly handle: string | undefined;
  /** ClawHub marks this publisher as official, and it owns the package's scope. */
  readonly official: boolean;
  /** Null while it loads. */
  readonly summary: string | null;
  /** Public page of the plugin, for a new tab with rel="noopener noreferrer". */
  readonly href: string | null;
};

/**
 * The open plugin of a template. The listing of an installed plugin is read only when it opens,
 * because its row shows local facts. Needs an injection context.
 */
export function createTemplatePluginView(
  catalog: Pick<TemplatesCatalog, "detail" | "pluginPresentation" | "readInstalledPluginPreview">,
) {
  const selected = signal<TemplatePluginRelease | null>(null);
  effect(() => {
    catalog.detail();
    untracked(() => selected.set(null));
  });
  const row = computed(() => {
    const item = selected();
    return item ? catalog.pluginPresentation(item) : undefined;
  });
  const installed = computed(() => row()?.installed === true);
  const remote = createSettledRead(() => {
    const item = selected();
    return item && installed()
      ? untracked(() => catalog.readInstalledPluginPreview(item.ref, item.version))
      : null;
  });
  const listing: Signal<TemplatePluginListing | null> = computed(() => {
    const item = selected();
    if (!item) {
      return null;
    }
    const local = row();
    const read = remote();
    const info = read.value ?? local;
    const [, scope, packageName] = /^@([^/]+)\/(.+)$/u.exec(item.ref) ?? [];
    const publisher = info?.publisher?.replace(/^@/u, "");
    const handle = scope ?? publisher;
    return {
      name: local?.name ?? packageName ?? item.ref,
      presentation: local ?? undefined,
      handle,
      official: info?.publisherOfficial === true && publisher === handle,
      summary:
        local === null || read.pending
          ? null
          : info?.summary?.trim() ||
            local?.summary?.trim() ||
            t("templatesCatalog.pluginSummaryUnavailable"),
      href: handle
        ? `${CLAWHUB_ORIGIN}/${encodeURIComponent(handle)}/plugins/${encodeURIComponent(packageName ?? item.ref)}`
        : null,
    };
  });
  return {
    listing,
    open: (item: TemplatePluginRelease) => selected.set(item),
    close: () => selected.set(null),
  };
}

/**
 * Icon of a plugin, fetched with the credentials of the gateway. Undefined: show the "plug" icon.
 * Needs an injection context, which should end with the icon.
 */
export function createTemplatePluginIcon(options: {
  context: ApplicationContext;
  plugin: () => TemplatePluginPresentation | undefined;
}): { url: Signal<string | undefined>; fail: (this: void) => void } {
  const { context } = options;
  const connection = storeSignal(context.gateway, () => context.gateway.connectionRevision, {
    equal: Object.is,
  });
  const source = computed(
    () => {
      const plugin = options.plugin();
      return {
        key: plugin?.pluginId ?? plugin?.imageUrl,
        kind: plugin?.pluginId ? ("plugin" as const) : ("catalog" as const),
        connection: connection(),
      };
    },
    {
      equal: (left, right) =>
        left.key === right.key && left.kind === right.kind && left.connection === right.connection,
    },
  );
  const url = signal<string | undefined>(undefined);
  let owner: PluginIconOwner | undefined;
  effect((onCleanup) => {
    const { key, kind } = source();
    untracked(() => {
      url.set(undefined);
      if (!key) {
        return;
      }
      let active = true;
      const current = new PluginIconOwner({
        kind,
        getFetchContext: () => pluginIconFetchContext(context),
        isConnected: () => active,
        onUrlsChange: (urls) => {
          if (active) {
            url.set(urls[key]);
          }
        },
      });
      owner = current;
      current.load(key);
      onCleanup(() => {
        active = false;
        owner = undefined;
        current.reset();
      });
    });
  });
  return {
    url: url.asReadonly(),
    fail: () => {
      const { key } = untracked(source);
      if (key) {
        owner?.handleError(key);
      }
    },
  };
}
