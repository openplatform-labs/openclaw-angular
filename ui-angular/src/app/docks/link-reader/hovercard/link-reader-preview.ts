/**
 * Substitute for ui/src/components/link-reader-preview.tsx: what is known about a linked item, and
 * its card. Answers of a reader are untrusted: only checked fields go on.
 */
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { readNonBlankString } from "@openclaw/normalization-core/string-coerce";
import {
  LINK_READER_BADGE_TONES,
  type ControlUiLinkReaderPreview,
} from "@openclaw-src/shared/control-ui-link-reader.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import {
  linkReaderResponseMatchesTarget,
  safePreviewImage,
} from "@ui/components/link-reader-response.ts";
import { linkReaderTargetKey, type LinkReaderTarget } from "@ui/components/link-reader-target.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createPreviewRenderer } from "./link-reader-preview-root";
import { type ItemCardView, type LinkPreview, ItemCard } from "./item-card";

export type { LinkPreview };

function parsePreviewResponse(
  target: LinkReaderTarget,
  value: unknown,
): ControlUiLinkReaderPreview {
  const title = isRecord(value) ? readNonBlankString(value.title) : undefined;
  if (
    !isRecord(value) ||
    !title ||
    typeof value.url !== "string" ||
    !linkReaderResponseMatchesTarget(target, value.url)
  ) {
    throw new Error("Invalid link preview response");
  }
  const badgeValue = isRecord(value.badge) ? value.badge : undefined;
  const tone = LINK_READER_BADGE_TONES.find((item) => item === badgeValue?.tone);
  const badge =
    badgeValue && typeof badgeValue.label === "string" && tone
      ? { label: badgeValue.label, tone, timestamp: readNonBlankString(badgeValue.timestamp) }
      : undefined;
  return {
    url: value.url,
    title,
    stale: value.stale === true,
    subtitle: readNonBlankString(value.subtitle),
    badge,
    author: readNonBlankString(value.author),
    authorUrl: readNonBlankString(value.authorUrl),
    coAuthors: Array.isArray(value.coAuthors)
      ? value.coAuthors.flatMap((author) => {
          const name = isRecord(author) ? readNonBlankString(author.name) : undefined;
          return name && isRecord(author)
            ? [{ name, imageUrl: safePreviewImage(readNonBlankString(author.imageUrl)) }]
            : [];
        })
      : undefined,
    coAuthorCount:
      typeof value.coAuthorCount === "number" &&
      Number.isSafeInteger(value.coAuthorCount) &&
      value.coAuthorCount >= 0
        ? value.coAuthorCount
        : undefined,
    createdAt: readNonBlankString(value.createdAt),
    imageUrl: safePreviewImage(readNonBlankString(value.imageUrl)),
    metadata: Array.isArray(value.metadata)
      ? value.metadata.flatMap((entry) =>
          isRecord(entry) && typeof entry.label === "string" && typeof entry.value === "string"
            ? [
                {
                  label: entry.label,
                  value: entry.value,
                  tone:
                    entry.tone === "positive" || entry.tone === "negative" ? entry.tone : undefined,
                },
              ]
            : [],
        )
      : undefined,
  };
}

export function cachedReaderPreview(
  cache: ReadonlyMap<string, CacheEntry>,
  target: LinkReaderTarget,
): CacheEntry | undefined {
  const cached = cache.get(linkReaderTargetKey(target));
  return cached && !cached.controller.signal.aborted && cached.expiresAt > Date.now()
    ? cached
    : undefined;
}

export function cacheEntryFromDocument(
  target: LinkReaderTarget,
  detail: ControlUiLinkReaderPreview,
  previous: CacheEntry | undefined,
  expiresAt: number,
): CacheEntry & { preview: ControlUiLinkReaderPreview } {
  const preview = parsePreviewResponse(target, {
    ...detail,
    metadata: previous?.preview?.metadata ?? detail.metadata,
    coAuthors: detail.coAuthors ?? previous?.preview?.coAuthors,
    coAuthorCount: detail.coAuthorCount ?? previous?.preview?.coAuthorCount,
  });
  return {
    preview,
    generation: previous?.generation,
    enrichment: previous?.preview && !previous.enrichment ? undefined : "needed",
    promise: Promise.resolve(preview),
    expiresAt,
    controller: new AbortController(),
    subscribers: new Set(),
  };
}

export async function requestReaderPreview(
  scope: {
    client: GatewayBrowserClient | null;
    agentId: string | undefined;
    sessionKey: string | undefined;
  },
  target: LinkReaderTarget,
  signal: AbortSignal,
  isCurrent: () => boolean,
  cached?: CacheEntry,
): Promise<ControlUiLinkReaderPreview> {
  const { client, agentId, sessionKey } = scope;
  const method = target.reader.linkReader.previewMethod;
  if (!client || !method || !isCurrent()) {
    throw new Error("Link preview requires an available reader");
  }
  if (target.reader.linkReader.sessionScoped && !sessionKey) {
    throw new Error(t("linkReader.sessionRequired"));
  }
  const params = {
    ...(agentId ? { agentId } : {}),
    ...(target.reader.linkReader.sessionScoped ? { sessionKey } : {}),
    url: target.href,
  };
  let preview: ControlUiLinkReaderPreview;
  try {
    preview = parsePreviewResponse(target, await client.request(method, params, { signal }));
  } catch (error) {
    if (signal.aborted || !cached?.preview) {
      throw error;
    }
    return { ...cached.preview, stale: true };
  }
  const header = cached?.enrichment ? cached.preview : undefined;
  return header
    ? {
        ...preview,
        ...header,
        metadata: preview.metadata,
        stale: preview.stale,
        coAuthors: preview.coAuthors ?? header.coAuthors,
        coAuthorCount: preview.coAuthorCount ?? header.coAuthorCount,
      }
    : preview;
}

const renderItem = createPreviewRenderer<ItemCardView>(ItemCard, (view) =>
  view.kind === "loading"
    ? t("linkReader.loadingPreview")
    : view.kind === "error"
      ? t("linkReader.previewUnavailable")
      : t("linkReader.previewAriaLabel", { title: view.preview.title }),
);

export function renderLoading(card: HTMLDivElement, afterCommit: () => void): void {
  card.dataset["loading"] = "true";
  card.removeAttribute("data-state");
  card.removeAttribute("data-cached");
  renderItem(card, { kind: "loading" }, afterCommit);
}

export function renderPreviewError(
  card: HTMLDivElement,
  target: LinkReaderTarget,
  message: () => string,
  afterCommit: () => void,
): void {
  card.dataset["loading"] = "false";
  card.removeAttribute("data-cached");
  card.removeAttribute("data-state");
  renderItem(card, { kind: "error", target, message }, afterCommit);
}

export function renderPreview(
  card: HTMLDivElement,
  preview: LinkPreview,
  seeded: boolean,
  error: (() => string) | undefined,
  afterCommit: () => void,
): void {
  const cached = seeded || preview.stale === true;
  card.dataset["loading"] = "false";
  card.dataset["cached"] = String(cached);
  card.dataset["state"] = preview.badge?.tone ?? "neutral";
  renderItem(card, { kind: "preview", preview, cached, error }, afterCommit);
}

export type CacheEntry = {
  generation: number | undefined;
  enrichment?: "needed" | "pending";
  preview?: ControlUiLinkReaderPreview;
  expiresAt: number;
  promise: Promise<ControlUiLinkReaderPreview>;
  controller: AbortController;
  subscribers: Set<object>;
};

export type PreviewContext = {
  recoveryScope: string;
  succeeded: boolean;
};

const previewContexts = new WeakMap<GatewayBrowserClient, Map<string, PreviewContext>>();

export function previewContextFor(
  client: GatewayBrowserClient,
  agentId: string | undefined,
): PreviewContext {
  let contexts = previewContexts.get(client);
  if (!contexts) {
    contexts = new Map();
    previewContexts.set(client, contexts);
  }
  const key = agentId ?? "";
  let context = contexts.get(key);
  if (!context || context.recoveryScope !== client.recoveryScope) {
    context = {
      recoveryScope: client.recoveryScope,
      succeeded: false,
    };
    contexts.set(key, context);
  }
  return context;
}
