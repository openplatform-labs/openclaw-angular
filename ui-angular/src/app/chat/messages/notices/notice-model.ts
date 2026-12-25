import { parseProviderModelRef } from "@openclaw/model-catalog-core/model-catalog-refs";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import {
  formatRawProviderLabel,
  modelMakerIconHint,
  providerDisplayLabel,
} from "@ui/components/provider-icon-data.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import {
  buildQualifiedChatModelValue,
  normalizeChatModelProviderId,
} from "@ui/lib/chat/model-ref.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { NoticeItem } from "./notice-types";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

export type NoticeModel = {
  value: string;
  provider: string;
  model: string | undefined;
  entry: ModelCatalogEntry | undefined;
  family: string | undefined;
  name: string;
};

export type NoticeChange = {
  from: NoticeModel;
  to: NoticeModel;
  label: string | undefined;
  handoff: boolean;
};

function noticeModel(value: string, catalog?: ModelCatalogEntry[]): NoticeModel {
  const ref = parseProviderModelRef(value);
  const provider = normalizeChatModelProviderId(ref?.provider ?? "");
  const entry = catalog?.find((candidate) => {
    const route = parseProviderModelRef(
      buildQualifiedChatModelValue(candidate.id, candidate.provider),
    );
    return (
      route?.model === ref?.model &&
      normalizeChatModelProviderId(route?.provider ?? "") === provider
    );
  });
  return {
    value,
    provider,
    model: ref?.model,
    entry,
    family: modelMakerIconHint(entry ?? { id: ref?.model }) ?? undefined,
    name: entry?.name.trim() || entry?.alias?.trim() || ref?.model || value,
  };
}

function handoffProvider(provider: string): string {
  const name = providerDisplayLabel(provider);
  return name === provider ? formatRawProviderLabel(provider) : name;
}

// A recorded handoff carries its inline sizes, or its hover detail when no sizes are known.
export function isHandoff(item: NoticeItem): boolean {
  return Boolean(item.handoffMetric || item.handoffDetail);
}

/** The two models of a notice about another model, and the plain text of its line. */
export function noticeChange(
  item: NoticeItem,
  catalog?: ModelCatalogEntry[],
): NoticeChange | undefined {
  const change = item.modelChange;
  if (!change) {
    return undefined;
  }
  const from = noticeModel(change.from, catalog);
  const to = noticeModel(change.to, catalog);
  const handoff = isHandoff(item);
  let label = item.label;
  if (
    handoff &&
    from.provider &&
    to.provider &&
    from.provider !== to.provider &&
    (from.model === to.model || from.model === to.value || to.model === from.value)
  ) {
    from.name = handoffProvider(from.provider);
    to.name = handoffProvider(to.provider);
    label = t("chat.systemNotice.contextHandoff", { from: from.name, to: to.name });
  }
  return { from, to, label, handoff };
}

export type NoticeChangePart = { model: NoticeModel; prefix?: string; suffix?: string };

/** The translated sentence, cut at its two models. */
export function noticeChangeParts(change: NoticeChange): {
  start: string;
  models: NoticeChangePart[];
} {
  const parts = t(
    change.handoff ? "chat.systemNotice.contextHandoff" : "chat.systemNotice.modelChanged",
  ).split(/(\{from\}|\{to\})/u);
  const models: NoticeChangePart[] = [];
  parts.forEach((part, index) => {
    if (part === "{from}" || part === "{to}") {
      models.push({
        model: part === "{from}" ? change.from : change.to,
        prefix: index > 1 ? parts[index - 1] : undefined,
        suffix: index === parts.length - 2 ? parts[index + 1] : undefined,
      });
    }
  });
  return { start: parts[0] ?? "", models };
}
