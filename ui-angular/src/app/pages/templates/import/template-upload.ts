import { computed, inject, signal, untracked, type Signal } from "@angular/core";
import type { TemplateDraftReviewItem } from "@openclaw/gateway-protocol";
import { MAX_TEMPLATE_UPLOAD_ARCHIVE_BYTES } from "@openclaw/gateway-protocol/template-source-limits";
import { selectApplicationSession } from "@ui/app/agent-selection.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { readBlobAsDataUrl } from "@ui/lib/blob-data-url.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { templateImportFacts } from "@ui/pages/agents-home/template-import-facts.ts";
import {
  applyTemplateUpload,
  readTemplateAddReviewPlan,
  type TemplateAddReviewPlan,
  type TemplateUploadSource,
} from "@ui/pages/agents-home/templates-catalog-client.ts";
import type { TemplatePackagePreview } from "@ui/pages/templates/creator-publication.ts";
import { readTemplatePackagePreview } from "@ui/pages/templates/template-package-preview.ts";
import {
  createGatewayPage,
  type GatewayConnectionScope,
} from "../../../core/adapters/gateway-page";
import { showConfirmDialog } from "../../../core/dialogs/ui-dialogs";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { templatePackageConsents } from "./template-package-consent";

registerEnglishCatalog(registerTemplatesEnglish);

/** For the `accept` attribute of the file input. */
export const TEMPLATE_ARCHIVE_ACCEPT = ".tgz";

type ImportedChat = { agentId: string; sessionKey: string; greetingPending?: true };

export type TemplateUpload = {
  /** Without it the import button is not shown at all. */
  readonly canUpload: Signal<boolean>;
  /** The dialog is open while this has a name. */
  readonly filename: Signal<string | null>;
  /** The gateway is still reading the archive. */
  readonly reviewing: Signal<boolean>;
  /** The reviewed archive, ready to import. */
  readonly plan: Signal<TemplateAddReviewPlan | null>;
  readonly message: Signal<{ readonly tone: "info" | "danger"; readonly text: string } | null>;
  readonly importing: Signal<boolean>;
  /** Importing, confirming or opening the chat: nothing can be closed or chosen. */
  readonly locked: Signal<boolean>;
  /** Offers another file. Never after an import was sent, because its outcome is unknown. */
  readonly canChooseAgain: Signal<boolean>;
  /** Set when the agent exists, but its chat did not open by itself. */
  readonly chat: Signal<{ readonly label: string; open(this: void): void } | null>;
  /** Cancel while an archive is read or reviewed, otherwise Close. */
  readonly closeLabel: Signal<string>;
  /** Reads a chosen file. Clear the input first, so that the same file can be chosen again. */
  select(this: void, file: File): Promise<void>;
  install(this: void): Promise<void>;
  /** For Cancel, Close and Escape. Ignored while locked. */
  close(this: void): void;
  readPackagePreview(
    this: void,
    item: TemplateDraftReviewItem,
  ): Promise<TemplatePackagePreview | null>;
};

type UploadState = {
  readonly filename: string | null;
  readonly plan: TemplateAddReviewPlan | null;
  readonly busy: boolean;
  readonly confirming: boolean;
  readonly opening: boolean;
  readonly message: string | null;
  readonly chat: ImportedChat | null;
  readonly canChooseAgain: boolean;
};

const CLOSED: UploadState = {
  filename: null,
  plan: null,
  busy: false,
  confirming: false,
  opening: false,
  message: null,
  chat: null,
  canChooseAgain: false,
};

/** Import of a template archive from this computer. Needs an injection context. */
export function createTemplateUpload(): TemplateUpload {
  const context = inject(APPLICATION_CONTEXT);
  const state = signal<UploadState>(CLOSED);
  const update = (patch: Partial<UploadState>) =>
    state.update((current) => ({ ...current, ...patch }));
  /** The archive itself. Kept only until it was sent or dropped. */
  let source: TemplateUploadSource | undefined;
  let confirmation: AbortController | undefined;
  let generation = 0;

  function reset(): void {
    generation += 1;
    confirmation?.abort();
    confirmation = undefined;
    source = undefined;
    state.set(CLOSED);
  }

  const gateway = createGatewayPage({
    gateway: () => context.gateway,
    onIdentityChange: reset,
    invalidateRequests: reset,
    ensureInitialData: () => {},
  });
  const canUpload = computed(() =>
    canCallGatewayMethod(gateway.snapshot(), "templates.add.apply", "operator.admin"),
  );
  const locked = computed(() => {
    const { busy, plan, opening, confirming } = state();
    return (busy && plan !== null) || opening || confirming;
  });
  const reviewing = computed(() => state().busy && !state().plan);

  /** Whether a result still belongs to the connection and file it was requested for. */
  const guard = (scope: GatewayConnectionScope) => {
    const current = generation;
    return () => gateway.isCurrent(scope) && current === generation;
  };

  async function select(file: File): Promise<void> {
    if (untracked(locked)) {
      return;
    }
    reset();
    const scope = gateway.capture();
    if (!scope || !untracked(canUpload)) {
      return;
    }
    const isCurrent = guard(scope);
    update({ filename: file.name, busy: true });
    try {
      if (
        !file.name.toLowerCase().endsWith(TEMPLATE_ARCHIVE_ACCEPT) ||
        file.size === 0 ||
        file.size > MAX_TEMPLATE_UPLOAD_ARCHIVE_BYTES
      ) {
        throw new Error(t("templatesCatalog.invalidArchive"));
      }
      const dataUrl = await readBlobAsDataUrl(file);
      if (!isCurrent()) {
        return;
      }
      const upload: TemplateUploadSource = {
        kind: "upload",
        archiveBase64: dataUrl.slice(dataUrl.indexOf(",") + 1),
      };
      const plan = await readTemplateAddReviewPlan(scope.client, upload);
      if (!isCurrent()) {
        return;
      }
      if (plan.blockers.length) {
        update({
          message: plan.blockers.map((blocker) => blocker.message).join("\n"),
          canChooseAgain: true,
        });
      } else {
        source = upload;
        update({ plan });
      }
    } catch (error) {
      if (isCurrent()) {
        update({ message: formatUiError(error), canChooseAgain: true });
      }
    } finally {
      if (isCurrent()) {
        update({ busy: false });
      }
    }
  }

  async function openChat({ agentId, sessionKey }: ImportedChat): Promise<void> {
    const scope = gateway.capture();
    if (!scope || untracked(state).opening) {
      return;
    }
    const isCurrent = guard(scope);
    update({ opening: true });
    try {
      const roster = await context.agents.refreshList();
      if (!isCurrent()) {
        return;
      }
      if (!roster?.agents.some((agent) => agent.id === agentId)) {
        throw new Error(t("templatesCatalog.openChatFailed"));
      }
      const target = sessionNavigationTarget({
        context,
        face: "chat",
        sessionKey,
        agentId,
        exactKey: true,
      });
      selectApplicationSession({
        selection: context.agentSelection,
        gateway: context.gateway,
        sessionKey,
        agentId,
      });
      context.navigate("chat", target.options);
      reset();
    } catch {
      if (isCurrent()) {
        update({
          plan: null,
          chat: { agentId, sessionKey },
          message: t("templatesCatalog.openChatFailed"),
          opening: false,
        });
      }
    }
  }

  /** True once the reader accepted everything the plan asks for, and still sees this plan. */
  async function confirm(
    plan: TemplateAddReviewPlan,
    isCurrentPlan: () => boolean,
  ): Promise<boolean> {
    const consents = templatePackageConsents(plan);
    if (!consents.length && !plan.riskAcknowledgementRequired) {
      return true;
    }
    const controller = new AbortController();
    confirmation = controller;
    update({ confirming: true });
    try {
      return await showConfirmDialog({
        title: t("templatesCatalog.importConfirmTitle", { name: templateImportFacts(plan).name }),
        message:
          plan.riskAcknowledgementRequired && plan.trustWarning
            ? plan.trustWarning
            : t("templatesCatalog.importConfirmMessage"),
        details: consents
          .map((item) => [item.label, ...item.grants, item.warning].filter(Boolean).join("\n"))
          .join("\n\n"),
        confirmLabel: t("templatesCatalog.importButton"),
        requiredAcknowledgement: t("templatesCatalog.importConfirmAcknowledgement"),
        signal: controller.signal,
        canConfirm: isCurrentPlan,
      });
    } finally {
      if (confirmation === controller) {
        confirmation = undefined;
        update({ confirming: false });
      }
    }
  }

  async function install(): Promise<void> {
    const scope = gateway.capture();
    const { plan, busy } = untracked(state);
    const upload = source;
    if (
      !scope ||
      !plan ||
      !upload ||
      busy ||
      confirmation ||
      !untracked(canUpload) ||
      plan.blockers.length
    ) {
      return;
    }
    const isCurrent = guard(scope);
    const isCurrentPlan = () =>
      isCurrent() && untracked(state).plan === plan && untracked(canUpload);
    update({ message: null });
    let submitted = false;
    try {
      if (!(await confirm(plan, isCurrentPlan)) || !isCurrentPlan()) {
        return;
      }
      update({ busy: true });
      submitted = true;
      const result = await applyTemplateUpload(scope.client, upload, plan);
      if (!isCurrent()) {
        return;
      }
      source = undefined;
      if (result.status !== "complete" || !result.sessionKey) {
        update({
          plan: null,
          message: result.error?.message ?? t("templatesCatalog.incompleteImport"),
        });
        return;
      }
      const chat = { agentId: result.agentId, sessionKey: result.sessionKey };
      if (result.greetingPending) {
        update({
          plan: null,
          chat: { ...chat, greetingPending: true },
          message: t("templatesCatalog.greetingPending"),
        });
      } else {
        await openChat(chat);
      }
    } catch (error) {
      if (isCurrent()) {
        source = undefined;
        update({ plan: null, canChooseAgain: !submitted, message: formatUiError(error) });
      }
    } finally {
      if (isCurrent()) {
        update({ busy: false });
      }
    }
  }

  async function readPackagePreview(
    item: TemplateDraftReviewItem,
  ): Promise<TemplatePackagePreview | null> {
    const scope = gateway.capture();
    const { plan } = untracked(state);
    if (!scope || !plan) {
      return null;
    }
    const isCurrent = guard(scope);
    const preview = await readTemplatePackagePreview(scope.client, plan.reviewFiles, item);
    return isCurrent() ? preview : null;
  }

  return {
    canUpload,
    filename: computed(() => state().filename),
    reviewing,
    plan: computed(() => state().plan),
    message: computed(() => {
      const { message, chat } = state();
      return message
        ? { tone: chat?.greetingPending ? ("info" as const) : ("danger" as const), text: message }
        : null;
    }),
    importing: computed(() => state().busy && state().plan !== null),
    locked,
    canChooseAgain: computed(() => state().canChooseAgain),
    chat: computed(() => {
      const { chat } = state();
      return chat
        ? {
            label: t(
              chat.greetingPending ? "templatesCatalog.openChat" : "templatesCatalog.retryOpenChat",
            ),
            open: () => void openChat(chat),
          }
        : null;
    }),
    closeLabel: computed(() => t(state().plan || reviewing() ? "common.cancel" : "common.close")),
    select,
    install,
    close: () => {
      if (!untracked(locked)) {
        reset();
      }
    },
    readPackagePreview,
  };
}
