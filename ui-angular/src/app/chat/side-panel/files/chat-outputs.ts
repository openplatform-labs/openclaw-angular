import { computed, linkedSignal, type Signal } from "@angular/core";
import type { ArtifactSummary } from "@openclaw/gateway-protocol/schema/artifacts";
import { registerChatOutputsEnglish } from "@ui/i18n/locales/en-chat-outputs.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  hasChatDesktopOutputs,
  type ChatOutputsDesktopProps,
  type ChatOutputsProps,
} from "@ui/pages/chat/components/chat-outputs-data.ts";
import { splitWorkspaceFilename } from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { pendingSignal } from "./workspace-read";

registerEnglishCatalog(registerChatOutputsEnglish);

/** `ChatDetailsOutputs` of ui/src without its icons. */
export type ChatOutputsInput = Omit<ChatOutputsProps, "renderArtifactIcon"> &
  Partial<Pick<ChatOutputsDesktopProps, "onViewAll">>;

const segments = new Intl.Segmenter();

/** Splits a name so that a cut in the middle leaves the extension and the end of the stem. */
export function outputNameParts(name: string): { head: string; tail: string } {
  const { extension } = splitWorkspaceFilename(name);
  const start = Math.max(0, name.length - Math.min(24, extension.length + 8));
  const cut = segments.segment(name).containing(start)?.index ?? 0;
  return { head: name.slice(0, cut), tail: name.slice(cut) };
}

export type OutputRow = {
  readonly artifact: ArtifactSummary;
  readonly name: string;
  readonly parts: { readonly head: string; readonly tail: string };
  open(): void;
};

export type OutputStatus =
  | { readonly kind: "pending"; readonly message: string }
  | { readonly kind: "failed"; readonly message: string; readonly retry: (() => void) | null };

export type ChatOutputs = {
  /** The desktop shows nothing without an output or an error. */
  readonly visible: Signal<boolean>;
  readonly dashboard: Signal<{ readonly title: string; open(): void } | null>;
  readonly files: Signal<readonly OutputRow[]>;
  /** Below the files, which stay visible while they are read again or after a failure. */
  readonly filesStatus: Signal<OutputStatus | null>;
  readonly dashboardStatus: Signal<OutputStatus | null>;
  /** Set when the desktop leaves files out. */
  readonly viewAll: Signal<{ readonly label: string; open(): void } | null>;
  /** The phone says that there are no outputs. */
  readonly empty: Signal<{ readonly heading: string; readonly description: string } | null>;
  readonly labels: Signal<{ readonly dashboards: string; readonly files: string }>;
};

/** Files and the dashboard that the agent made in this session. */
export function createChatOutputs(
  source: () => ChatOutputsInput,
  options?: AdapterOptions & {
    /** The desktop shows at most four rows. */
    presentation?: () => "desktop" | "mobile";
  },
): ChatOutputs {
  const injector = adapterInjector(createChatOutputs, options);
  const isDesktop = computed(() => options?.presentation?.() !== "mobile");
  const artifactRead = pendingSignal(() => source().artifactRead?.readResult, { injector });
  const dashboardRead = pendingSignal(() => source().dashboardRead, { injector });

  // Another session starts with a placeholder. A read of the same one keeps its files.
  const firstRead = linkedSignal<{ owner: object | undefined; pending: boolean }, boolean>({
    source: computed(() => ({ owner: source().artifactRead, pending: artifactRead().pending }), {
      equal: sameScope,
    }),
    computation: (next, previous) =>
      next.pending && (!previous || previous.source.owner !== next.owner || previous.value),
  });
  const artifacts = computed(() => (firstRead() ? null : source().artifacts));
  const rowLimit = computed(() => (isDesktop() ? (source().dashboard ? 3 : 4) : Infinity));

  return {
    visible: computed(() => !isDesktop() || hasChatDesktopOutputs(source())),
    dashboard: computed(() => {
      const { dashboard } = source();
      return dashboard
        ? { title: dashboard.title, open: () => source().dashboard?.onOpen() }
        : null;
    }),
    files: computed(() => {
      const { getArtifactName, onOpenArtifact } = source();
      return (artifacts() ?? []).slice(0, rowLimit()).map((artifact) => {
        const name = getArtifactName?.(artifact) ?? artifact.title;
        return {
          artifact,
          name,
          parts: outputNameParts(name),
          open: () => onOpenArtifact(artifact.id),
        };
      });
    }),
    filesStatus: computed((): OutputStatus | null => {
      const { artifactRead: owner, artifactsError, artifacts: shown } = source();
      const { pending, failure } = artifactRead();
      if (!pending) {
        const message = owner?.error ?? artifactsError;
        const error = message ? new Error(message) : failure;
        if (error !== undefined) {
          return {
            kind: "failed",
            message: formatUiError(error),
            retry: () => source().onRetryArtifacts?.(),
          };
        }
      }
      const isUnread = firstRead() || (owner?.resolved ? owner.items : shown) === null;
      return isUnread || pending
        ? { kind: "pending", message: t(isUnread ? "outputs.loading" : "outputs.updating") }
        : null;
    }),
    dashboardStatus: computed((): OutputStatus | null => {
      const { dashboard, dashboardError, onRetryDashboard } = source();
      const { failure } = dashboardRead();
      const error = dashboardError ? new Error(dashboardError) : failure;
      if (error !== undefined) {
        return {
          kind: "failed",
          message: formatUiError(error),
          retry: onRetryDashboard ? () => source().onRetryDashboard?.() : null,
        };
      }
      return dashboard === undefined
        ? { kind: "pending", message: t("outputs.loadingDashboard") }
        : null;
    }),
    viewAll: computed(() => {
      const total = (artifacts()?.length ?? 0) + (source().dashboard ? 1 : 0);
      return isDesktop() && total > 4 && source().onViewAll
        ? { label: t("outputs.viewAll"), open: () => source().onViewAll?.() }
        : null;
    }),
    empty: computed(() => {
      const { dashboard, artifactsError, dashboardError } = source();
      return !isDesktop() &&
        !artifactRead().pending &&
        artifacts()?.length === 0 &&
        dashboard === null &&
        !artifactsError &&
        !dashboardError
        ? { heading: t("outputs.emptyTitle"), description: t("outputs.emptyDescription") }
        : null;
    }),
    labels: computed(() => ({ dashboards: t("tabs.dashboards"), files: t("outputs.files") })),
  };
}
