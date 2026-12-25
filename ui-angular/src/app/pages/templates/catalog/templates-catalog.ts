import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { pathForTemplateCatalogEntry } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { formatUiError, UserFacingError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  addTemplateAgent,
  dismissTemplateAddConsent,
  receiveTemplateAddConsent,
  type TemplateAddConsent,
} from "@ui/pages/agents-home/templates-add-agent.ts";
import {
  readTemplateDetail,
  readTemplatePreview,
  type TemplateCatalogDetail,
  type TemplateCatalogEntry,
  type TemplateCatalogIntegration,
  type TemplateCatalogSource,
} from "@ui/pages/agents-home/templates-catalog-client.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { storeSignal } from "../../../core/state/store-signal";
import {
  isPluginRelease,
  loadPluginPresentations,
  pluginReleaseKey,
  readCatalogPlugin,
  type TemplatePluginPresentation,
  type TemplatePluginPresentations,
} from "./template-plugin-presentation";

registerEnglishCatalog(registerTemplatesEnglish);

export type TemplateTarget = { packageName: string; version?: string };

/** "idle": nothing was asked for, or the connection ended before the answer. */
export type TemplateReadState =
  { status: "idle" | "loading" | "ready" } | { status: "error"; message: string };

export type TemplateFilePreview = {
  readonly kind: "instruction" | "skill";
  readonly name: string;
  readonly document:
    | { readonly status: "loading" }
    | { readonly status: "ready"; readonly content: string }
    | { readonly status: "error"; readonly message: string };
};

export type TemplatesCatalog = {
  readonly basePath: string;
  /** The template on show, or the one a card is adding. */
  readonly selected: Signal<TemplateCatalogEntry | null>;
  /** Contents of the exact release that Add would install. */
  readonly detail: Signal<TemplateCatalogDetail | null>;
  readonly detailRead: Signal<TemplateReadState>;
  readonly preview: Signal<TemplateFilePreview | null>;
  readonly applying: Signal<boolean>;
  /** Connected, permitted, and no other agent is being created. */
  readonly canAdd: Signal<boolean>;
  /** Add on a detail or preview: also needs loaded contents and no open warning. */
  readonly addEnabled: Signal<boolean>;
  /** Package whose card shows progress. */
  readonly addingPackageName: Signal<string | null>;
  /** ClawHub's warning about the release. It waits for confirmConsent() or cancelConsent(). */
  readonly consentWarning: Signal<string | null>;
  /** The details or the warning cover the catalog. */
  readonly detailShown: Signal<boolean>;
  /** Null while loading, undefined when nothing is known: show the package name then. */
  pluginPresentation(
    this: void,
    item: TemplateCatalogIntegration,
  ): TemplatePluginPresentation | null | undefined;
  /** Listing of a plugin that is installed, whose row shows local facts only. */
  readInstalledPluginPreview(
    this: void,
    ref: string,
    version: string,
  ): Promise<TemplatePluginPresentation | undefined>;
  readInstruction(this: void, name: string): Promise<string>;
  openPreview(this: void, kind: "instruction" | "skill", name: string): Promise<void>;
  closePreview(this: void): void;
  openDetails(this: void, entry: TemplateCatalogEntry): void;
  retryDetail(this: void): void;
  addEntry(this: void, entry: TemplateCatalogEntry): Promise<void>;
  add(this: void): Promise<void>;
  confirmConsent(this: void): Promise<void>;
  cancelConsent(this: void): void;
  /** Leaves the details. Ignored while an agent is being added. */
  back(this: void): void;
};

/**
 * One template, or the catalog of them when `target` is null: details of a pinned release, file
 * previews, and Add with ClawHub's trust warning. Needs an injection context.
 */
export function createTemplatesCatalog(options: {
  context: ApplicationContext;
  target?: () => TemplateTarget | null;
  onClose?: () => void;
}): TemplatesCatalog {
  const { context } = options;
  const target = computed(() => options.target?.() ?? null, {
    equal: (left, right) =>
      left?.packageName === right?.packageName && left?.version === right?.version,
  });
  const selected = signal<TemplateCatalogEntry | null>(null);
  const detail = signal<TemplateCatalogDetail | null>(null);
  const detailRead = signal<TemplateReadState>({ status: "idle" });
  const preview = signal<TemplateFilePreview | null>(null);
  const presentations = signal<TemplatePluginPresentations>(new Map());
  const applying = signal(false);
  const consent = signal<TemplateAddConsent | null>(null);
  let disposed = false;
  let detailRevision = 0;
  let previewRevision = 0;

  const page = createGatewayPage({
    gateway: () => context.gateway,
    onIdentityChange: () => resetSelection(),
    invalidateRequests: () => {
      retireDetailRead();
      closePreview();
      presentations.update(
        (current) => new Map([...current].filter(([, presentation]) => presentation !== null)),
      );
      applying.set(false);
      consent.set(null);
    },
    ensureInitialData: () => loadDetail(),
  });
  const pendingAgent = storeSignal(context.agents, () => context.agents.state.pendingAgent);
  const canAdd = computed(
    () =>
      !pendingAgent() &&
      canCallGatewayMethod(page.snapshot(), "templates.add.apply", "operator.admin"),
  );

  let presented: { target: TemplateTarget | null } | undefined;
  effect((onCleanup) => {
    const current = target();
    untracked(() => {
      if (presented) {
        resetSelection();
        loadDetail();
      }
      presented = { target: current };
      onCleanup(receiveTemplateAddConsent(context, showConsent));
    });
  });
  inject(DestroyRef).onDestroy(() => {
    disposed = true;
  });

  function retireDetailRead(): void {
    detailRevision += 1;
    if (detailRead().status === "loading") {
      detailRead.set({ status: "idle" });
    }
  }

  function resetSelection(entry: TemplateCatalogEntry | null = null): void {
    detailRevision += 1;
    applying.set(false);
    closePreview();
    selected.set(entry);
    detail.set(null);
    detailRead.set({ status: "idle" });
    presentations.set(new Map());
    consent.set(null);
  }

  function source(): TemplateCatalogSource | null {
    const packageName = selected()?.packageName;
    const version = detail()?.version ?? selected()?.latestVersion;
    return packageName && version ? { packageName, version } : null;
  }

  function loadDetail(): void {
    const scope = page.capture();
    const pinned = target();
    const packageName = pinned?.packageName ?? selected()?.packageName;
    const version = pinned ? pinned.version : selected()?.latestVersion;
    if (!packageName || !scope) {
      return;
    }
    const revision = ++detailRevision;
    const isCurrent = () => page.isCurrent(scope) && revision === detailRevision;
    detail.set(null);
    presentations.set(new Map());
    detailRead.set({ status: "loading" });
    void readTemplateDetail(scope.client, { packageName, ...(version ? { version } : {}) }).then(
      (result) => {
        if (!isCurrent()) {
          return;
        }
        selected.set(result);
        detail.set(result);
        detailRead.set({ status: "ready" });
        void loadPluginPresentations(result, scope, {
          isCurrent: () => !disposed && isCurrent(),
          read: presentations,
          publish: (next) => presentations.set(next),
        });
      },
      (error: unknown) => {
        if (isCurrent()) {
          detailRead.set({ status: "error", message: formatUiError(error) });
        }
      },
    );
  }

  function mayAdd(): boolean {
    return (
      !disposed &&
      !context.agents.state.pendingAgent &&
      canCallGatewayMethod(page.snapshot(), "templates.add.apply", "operator.admin")
    );
  }

  async function add(acknowledgeClawHubRisk: boolean): Promise<void> {
    const entry = selected();
    const scope = page.capture();
    const release = source();
    if (!entry || !scope || !release || applying() || !mayAdd()) {
      return;
    }
    const revision = detailRevision;
    const isCurrent = () => !disposed && page.isCurrent(scope) && revision === detailRevision;
    applying.set(true);
    try {
      const contents = detail();
      await addTemplateAgent(
        context,
        {
          entry,
          source: release,
          agentId: contents?.agentId ?? entry.packageName.split("/").at(-1) ?? "template",
          ...(contents?.agentName ? { agentName: contents.agentName } : {}),
          ...(!contents ? { resolveAgent: () => readTemplateDetail(scope.client, release) } : {}),
        },
        acknowledgeClawHubRisk,
      );
    } catch (error) {
      if (isCurrent()) {
        showToast({ severity: "error", message: formatUiError(error) });
      }
    } finally {
      if (isCurrent()) {
        applying.set(false);
      }
    }
  }

  function showConsent(next: TemplateAddConsent): boolean {
    const pinned = target();
    if (disposed || (pinned && pinned.packageName !== next.entry.packageName)) {
      return false;
    }
    if (!pinned) {
      resetSelection(next.entry);
      loadDetail();
    }
    consent.set(next);
    return true;
  }

  function dismissConsent(): void {
    const current = consent();
    if (current) {
      dismissTemplateAddConsent(context, current);
      consent.set(null);
    }
  }

  function closePreview(): void {
    previewRevision += 1;
    preview.set(null);
  }

  async function openPreview(kind: "instruction" | "skill", name: string): Promise<void> {
    const release = source();
    const scope = page.capture();
    const revision = ++previewRevision;
    if (!release || !scope) {
      preview.set({
        kind,
        name,
        document: { status: "error", message: t("templatesCatalog.unavailable") },
      });
      return;
    }
    const isCurrent = () => page.isCurrent(scope) && revision === previewRevision;
    preview.set({ kind, name, document: { status: "loading" } });
    try {
      const result = await readTemplatePreview(scope.client, release, { kind, name });
      if (isCurrent()) {
        preview.set({ kind, name, document: { status: "ready", content: result.content ?? "" } });
      }
    } catch (error) {
      if (isCurrent()) {
        preview.set({ kind, name, document: { status: "error", message: formatUiError(error) } });
      }
    }
  }

  return {
    basePath: context.basePath,
    selected: selected.asReadonly(),
    detail: detail.asReadonly(),
    detailRead: detailRead.asReadonly(),
    preview: preview.asReadonly(),
    applying: applying.asReadonly(),
    canAdd,
    addEnabled: computed(() => canAdd() && detail() !== null && !applying() && !consent()),
    addingPackageName: computed(() => (applying() ? (selected()?.packageName ?? null) : null)),
    consentWarning: computed(() => consent()?.trustWarning ?? null),
    detailShown: computed(() => target() !== null || consent() !== null),
    pluginPresentation: (item) =>
      isPluginRelease(item)
        ? presentations().get(pluginReleaseKey(item.ref, item.version))
        : undefined,
    readInstalledPluginPreview: async (ref, version) => {
      const scope = page.capture();
      if (!scope) {
        return undefined;
      }
      const revision = detailRevision;
      const listing = await readCatalogPlugin(scope.client, ref, version);
      return !disposed && page.isCurrent(scope) && revision === detailRevision
        ? listing
        : undefined;
    },
    readInstruction: async (name) => {
      const release = source();
      const scope = page.capture();
      const revision = detailRevision;
      if (!release || !scope) {
        throw new UserFacingError(t("templatesCatalog.unavailable"));
      }
      const result = await readTemplatePreview(scope.client, release, {
        kind: "instruction",
        name,
      });
      if (!page.isCurrent(scope) || revision !== detailRevision) {
        throw new UserFacingError(t("templatesCatalog.unavailable"));
      }
      return result.content ?? "";
    },
    openPreview,
    closePreview,
    openDetails: (entry) => {
      resetSelection();
      context.navigate("templates", {
        pathname: pathForTemplateCatalogEntry(entry.packageName, context.basePath),
        search: entry.latestVersion
          ? `?${new URLSearchParams({ version: entry.latestVersion })}`
          : "",
      });
    },
    retryDetail: loadDetail,
    addEntry: async (entry) => {
      if (applying() || !entry.latestVersion || !mayAdd()) {
        return;
      }
      resetSelection(entry);
      await add(false);
    },
    add: () => add(false),
    confirmConsent: async () => {
      if (consent()) {
        dismissConsent();
        await add(true);
      }
    },
    cancelConsent: dismissConsent,
    back: () => {
      if (applying()) {
        return;
      }
      if (target()) {
        options.onClose?.();
      } else {
        resetSelection();
      }
    },
  };
}
