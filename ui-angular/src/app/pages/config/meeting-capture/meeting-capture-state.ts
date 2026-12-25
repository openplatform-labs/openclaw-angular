import { computed, effect, signal, untracked } from "@angular/core";
import type { TranscriptsStatusResult } from "@openclaw/gateway-protocol";
import { jsonSchemaValuesEqual } from "@openclaw/normalization-core/json-schema";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { registerTranscriptsEnglish } from "@ui/i18n/locales/en-transcripts.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createSettingsStatus } from "../../../core/adapters/settings-status";
import { createConfigFormAccess } from "../storage/config-form-access";
import { type CaptureProvider, createSourceDraft, type SourceDraft } from "./source-draft";

registerEnglishCatalog(registerTranscriptsEnglish);

const SOURCES_PATH = ["transcripts", "autoStart"];

function canSetUp(provider: CaptureProvider | undefined): boolean {
  return (
    provider?.availability === "enabled" &&
    provider.canStart !== false &&
    Boolean(provider.autoStart)
  );
}

/** Meeting capture: its switch, its sources and what the gateway reports about them. */
export function createMeetingCapture(
  { gateway, runtimeConfig }: Pick<ApplicationContext, "gateway" | "runtimeConfig">,
  mutationDisabled: () => boolean,
) {
  const read = createSettingsStatus<TranscriptsStatusResult>({
    method: "transcripts.status",
    access: hasOperatorReadAccess,
    configHash: "hash",
  });
  const form = createConfigFormAccess({ gateway, runtimeConfig });
  const transcripts = form.section("transcripts");
  const sources = computed((): readonly unknown[] => {
    const value = transcripts()?.["autoStart"];
    return Array.isArray(value) ? value : [];
  });
  const disabled = computed(() => mutationDisabled() || form.locked());

  const pending = computed(() => read.status().pending);
  const available = computed(() => read.page.connected() && read.status().phase !== "denied");
  /** Null as soon as it may describe another configuration, connection or an earlier attempt. */
  const status = computed(() =>
    read.current() && read.status().failure === null ? (read.data() ?? null) : null,
  );
  const settled = computed(() => (pending() ? null : status()));

  const draft = signal<SourceDraft | null>(null);
  effect(() => {
    const providers = status()?.providers;
    const editing = draft();
    if (providers && editing) untracked(() => editing.learn(providers));
  });
  const providerOf = (id: string | undefined) =>
    status()?.providers.find((provider) => provider.providerId === id);

  return {
    disabled,
    admin: form.admin,
    rawDraft: form.rawDraft,
    enabled: computed(() => transcripts()?.["enabled"] !== false),
    setEnabled(enabled: boolean): void {
      if (!disabled()) runtimeConfig.patchForm(["transcripts", "enabled"], enabled);
    },

    status,
    available,
    pending,
    refresh: () => void read.refresh(),
    error: computed(() => {
      const { failure, awaitingGateway } = read.status();
      return available() && failure !== null && !pending() && !awaitingGateway
        ? `${t("meetingCapture.healthError")} ${formatUiError(failure)}`
        : null;
    }),

    sources,
    providerOf,
    canAdd: computed(() => !disabled() && Boolean(settled()?.providers.some(canSetUp))),
    hasSetup: computed(() => Boolean(status()?.providers.some(canSetUp))),
    remove(index: number): void {
      if (disabled()) return;
      runtimeConfig.patchForm(
        SOURCES_PATH,
        sources().filter((_, position) => position !== index),
      );
      draft.set(null);
    },

    draft: draft.asReadonly(),
    /** Goes on with the present draft when it is the same source. */
    edit(index: number | null): void {
      if (draft()?.index === index) return;
      const next = createSourceDraft(index, index === null ? undefined : sources()[index]);
      next.learn(status()?.providers ?? []);
      draft.set(next);
    },
    closeDraft: () => draft.set(null),
    /** Providers that can be set up, and the ones that the draft has already. */
    providerOptions: computed(() => {
      const editing = draft();
      const options = (settled()?.providers ?? [])
        .filter(canSetUp)
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map(({ providerId, name, availability }) => ({
          value: providerId,
          label: `${name} · ${t(`meetingCapture.availability.${availability}`)}`,
        }));
      for (const id of [editing?.configuredProvider, editing?.providerId()]) {
        if (id && !options.some(({ value }) => value === id))
          options.push({ value: id, label: id });
      }
      return [{ value: "", label: t("meetingCapture.chooseProvider") }, ...options];
    }),
    setupUnavailable: computed(() => {
      const id = draft()?.providerId();
      return Boolean(id && status() && !canSetUp(providerOf(id)));
    }),
    /** Returns whether the draft was saved. `valid` lets the browser check the fields. */
    save(valid: () => boolean): boolean {
      const editing = draft();
      if (disabled() || !editing) return false;
      const { index } = editing;
      const next = [...sources()];
      if (index !== null && !jsonSchemaValuesEqual(next[index], editing.original)) {
        editing.error.set(t("meetingCapture.sourceChanged"));
        return false;
      }
      if (!valid()) return false;
      const provider = settled()?.providers.find(
        ({ providerId }) => providerId === normalizeOptionalString(editing.providerId()),
      );
      if (editing.changesProvider() && !canSetUp(provider)) {
        editing.error.set(t("meetingCapture.autoStartUnavailable"));
        return false;
      }
      const source = editing.merged();
      const missing = editing.missingIn(source);
      if (missing) {
        const field = t(`meetingCapture.fields.${missing}`);
        editing.error.set(t("meetingCapture.requiredLocator", { field }));
        return false;
      }
      next[index ?? next.length] = source;
      runtimeConfig.patchForm(SOURCES_PATH, next);
      return true;
    },
  };
}

export type MeetingCapture = ReturnType<typeof createMeetingCapture>;
