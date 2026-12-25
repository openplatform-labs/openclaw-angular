import { computed, effect, inject, linkedSignal, untracked, type Signal } from "@angular/core";
import { isQuestionThumbnail } from "@openclaw/gateway-protocol/question-media";
import type {
  QuestionResourceAction,
  QuestionResourceActionResult,
} from "@openclaw/gateway-protocol/question-resource";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { registerChatQuestionPanelEnglish } from "@ui/i18n/locales/en-chat-question-panel.ts";
import { bytesToBase64 } from "@ui/lib/bytes-base64.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { assertUploadsEnabled } from "@ui/lib/uploads.ts";
import {
  admitAttachmentFiles,
  resolveChatAttachmentLimits,
} from "@ui/pages/chat/components/chat-attachment-admission.ts";
import type { QuestionPanelQuestion } from "@ui/pages/chat/components/chat-question-types.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";

registerEnglishCatalog(registerChatQuestionPanelEnglish);

const MAX_RESOURCES = 64;
const MAX_URI_LENGTH = 2048;
const MAX_PREVIEW_TEXT = 65_536;
const MAX_PREVIEW_IMAGES = 4;

type UploadAction = Extract<QuestionResourceAction, { action: "upload" }>;
type UploadedResource = { readonly uri: string; readonly name: string };

export interface QuestionResourceRequest {
  readonly question: QuestionPanelQuestion;
  readonly requestId: string;
  readonly sessionKey: string;
  readonly agentId: string | undefined;
  readonly selected: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly onSelection: (values: string[]) => void;
}

/** What a plugin shows of a resource: a view of its own, or its contents. */
export type QuestionResourcePreview =
  | { readonly kind: "view"; readonly sessionKey: string; readonly viewId: string }
  | { readonly kind: "contents"; readonly text: string; readonly images: readonly string[] };

export interface QuestionResourceView {
  readonly disabled: boolean;
  readonly busy: boolean;
  /** For a status, while something is read or sent. */
  readonly status: string | undefined;
  /** For an alert. */
  readonly error: string | undefined;
  readonly previews: readonly { readonly index: number; readonly label: string }[];
  /** Undefined when the plugin takes no files. */
  readonly upload:
    | {
        readonly label: string;
        readonly multiple: boolean;
        readonly accept: string | undefined;
        /** Choose a folder instead of files. */
        readonly directory: boolean;
      }
    | undefined;
  readonly uploaded: readonly UploadedResource[];
  readonly removeLabel: string;
  readonly preview: QuestionResourcePreview | undefined;
  /** For `alt` of the pictures. */
  readonly previewLabel: string;
}

export interface QuestionResource {
  /** Null when the question asks for no resource. */
  readonly view: Signal<QuestionResourceView | null>;
  showPreview(optionIndex: number): Promise<void>;
  /** Clear the file field afterwards, so that the same file can be chosen again. */
  upload(files: Iterable<File>): Promise<void>;
  remove(uri: string): void;
}

export interface QuestionResourceOptions {
  readonly request: Signal<QuestionResourceRequest | null>;
  /** Loads what shows the view of a plugin, before it is shown. */
  readonly preparePreview?: () => Promise<unknown>;
  readonly context?: Pick<ApplicationContext, "gateway" | "config">;
}

type Operation = {
  readonly busy: boolean;
  readonly error: string | undefined;
  readonly preview: QuestionResourcePreview | undefined;
};

const IDLE: Operation = { busy: false, error: undefined, preview: undefined };

function readResources(
  resources: unknown,
  uploaded: readonly UploadedResource[],
  multiSelect: boolean | undefined,
): { added: UploadedResource[]; all: UploadedResource[] } {
  const valid = (value: unknown): value is UploadedResource =>
    typeof value === "object" &&
    value !== null &&
    "uri" in value &&
    typeof value.uri === "string" &&
    value.uri.length <= MAX_URI_LENGTH &&
    "name" in value &&
    typeof value.name === "string";
  if (
    !Array.isArray(resources) ||
    resources.length > MAX_RESOURCES ||
    !resources.every((resource: unknown) => valid(resource))
  ) {
    throw new Error("Invalid resource upload result");
  }
  const added = resources.filter(valid);
  const all = new Map([...uploaded, ...added].map((resource) => [resource.uri, resource]));
  if (all.size > MAX_RESOURCES || (!multiSelect && added.length !== 1)) {
    throw new Error("Invalid resource upload count");
  }
  return { added, all: [...all.values()] };
}

/**
 * Files and other resources that a plugin asks for in a question. Port of
 * ui/src/pages/chat/components/chat-question-resource.tsx.
 */
export function createQuestionResource(options: QuestionResourceOptions): QuestionResource {
  const { request } = options;
  const context = options.context ?? inject(APPLICATION_CONTEXT);
  const { gateway } = context;
  const connection = subscribableSignal(
    () => gateway,
    (owner) => owner.snapshot,
  );
  const identity = computed(() => {
    connection();
    const current = request();
    return JSON.stringify([
      current?.requestId,
      current?.question.questionId,
      current?.question.resource?.viewId,
      current?.sessionKey,
      current?.agentId,
      gatewayPresentationScope(gateway).key,
    ]);
  });
  /** Another question, account or lock ends what is running. */
  const epoch = computed(() => ({ identity: identity(), disabled: request()?.disabled ?? true }), {
    equal: (left, right) => left.identity === right.identity && left.disabled === right.disabled,
  });
  const uploaded = linkedSignal<string, readonly UploadedResource[]>({
    source: identity,
    computation: () => [],
  });
  const operation = linkedSignal<object, Operation>({ source: epoch, computation: () => IDLE });
  let running: { readonly epoch: object; readonly abort: AbortController } | undefined;
  effect((onCleanup) => {
    const owner = epoch();
    onCleanup(() => {
      if (running?.epoch === owner) {
        running.abort.abort();
      }
    });
  });

  const run = async (
    prepare: (isCurrent: () => boolean) => Promise<QuestionResourceAction>,
  ): Promise<void> => {
    const current = untracked(request);
    const owner = untracked(epoch);
    const { client, phase } = gateway.snapshot;
    const viewId = current?.question.resource?.viewId;
    if (
      !current ||
      !viewId ||
      phase !== "connected" ||
      !client ||
      current.disabled ||
      !current.sessionKey ||
      running?.epoch === owner
    ) {
      return;
    }
    const { question, sessionKey } = current;
    const abort = new AbortController();
    const mine = (running = { epoch: owner, abort });
    const isOwner = () => running === mine && !abort.signal.aborted && untracked(epoch) === owner;
    const isCurrent = () => isOwner() && gateway.snapshot.client === client;
    operation.update((state) => ({ ...state, busy: true, error: undefined }));
    let settled: Partial<Operation> = {};
    try {
      const action = await prepare(isCurrent);
      if (!isCurrent()) {
        return;
      }
      const result = await client.request<QuestionResourceActionResult>(
        "mcp.app.formResource",
        {
          sessionKey,
          agentId: current.agentId,
          viewId,
          requestId: current.requestId,
          questionId: question.questionId,
          ...action,
        },
        { signal: abort.signal },
      );
      if (!isCurrent()) {
        return;
      }
      if ("resources" in result) {
        const { added, all } = readResources(
          result.resources,
          untracked(uploaded),
          question.multiSelect,
        );
        uploaded.set(all);
        const latest = untracked(request);
        const values = question.multiSelect ? new Set(latest?.selected) : new Set<string>();
        for (const { uri } of added) {
          values.add(uri);
        }
        latest?.onSelection([...values]);
      } else if ("preview" in result) {
        const { viewId: previewId, contents } = result.preview;
        if (previewId) {
          await options.preparePreview?.();
          if (!isCurrent()) {
            return;
          }
          settled = { preview: { kind: "view", sessionKey, viewId: previewId } };
        } else {
          const text = contents?.map((entry) => entry.text ?? "").join("\n") ?? "";
          const images = (contents ?? []).flatMap((entry) => {
            const url =
              entry.blob && entry.mimeType
                ? `data:${entry.mimeType};base64,${entry.blob}`
                : undefined;
            return isQuestionThumbnail(url) ? [url] : [];
          });
          settled = {
            preview: {
              kind: "contents",
              text: text.slice(0, MAX_PREVIEW_TEXT),
              images: images.slice(0, MAX_PREVIEW_IMAGES),
            },
          };
        }
      }
    } catch (error) {
      settled = { error: formatUiError(error) };
    } finally {
      if (isOwner()) {
        const result = isCurrent() ? settled : {};
        running = undefined;
        operation.update((state) => ({ ...state, ...result, busy: false }));
      }
    }
  };

  return {
    view: computed(() => {
      const current = request();
      const resource = current?.question.resource;
      if (!current || !resource?.viewId) {
        return null;
      }
      const { question, selected } = current;
      const { busy, error, preview } = operation();
      const { userOptions } = resource;
      return {
        disabled: busy || current.disabled,
        busy,
        status: busy ? t("common.loading") : undefined,
        error,
        previews: question.options.flatMap((option, index) =>
          option.preview &&
          (resource.selection !== "implicit" || selected.has(option.value ?? option.label))
            ? [{ index, label: `${t("chat.questions.resourcePreview")}: ${option.label}` }]
            : [],
        ),
        upload: userOptions && {
          label: question.header,
          multiple: Boolean(question.multiSelect) || userOptions.kind === "directory",
          accept: userOptions.accept?.join(","),
          directory: userOptions.kind === "directory",
        },
        uploaded: uploaded().filter(({ uri }) => selected.has(uri)),
        removeLabel: t("common.remove"),
        preview,
        previewLabel: question.header,
      };
    }),
    showPreview: (optionIndex) => run(() => Promise.resolve({ action: "preview", optionIndex })),
    async upload(chosen) {
      const files = [...chosen];
      if (files.length === 0) {
        return;
      }
      await run(async (isCurrent) => {
        assertUploadsEnabled(context.config);
        const limits = resolveChatAttachmentLimits(gateway.snapshot.hello?.policy);
        if (
          !limits ||
          files.length + untracked(uploaded).length > MAX_RESOURCES ||
          admitAttachmentFiles(files, limits, 0).length !== files.length
        ) {
          throw new Error(t("chat.questions.resourceUploadTooLarge"));
        }
        const payload: UploadAction["files"] = [];
        for (const file of files) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (!isCurrent()) {
            throw new Error("Resource upload cancelled");
          }
          assertUploadsEnabled(context.config);
          payload.push({
            name: file.name,
            mimeType: file.type || "application/octet-stream",
            content: bytesToBase64(bytes),
            ...(file.webkitRelativePath ? { relativePath: file.webkitRelativePath } : {}),
          });
        }
        return { action: "upload", files: payload };
      });
    },
    remove(uri) {
      const current = untracked(request);
      if (current && !current.disabled && !untracked(operation).busy) {
        current.onSelection([...current.selected].filter((value) => value !== uri));
      }
    },
  };
}
