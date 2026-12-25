import { linkedSignal, type Signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import type {
  SessionWorkspacePreview,
  SidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { FilesPanelPage } from "./files-panel";
import { pendingSignal } from "./workspace-read";

export type PreviewPageState =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
  | { readonly status: "ready"; readonly content: SidebarContent };

const stateOf = ({ content }: SessionWorkspacePreview): PreviewPageState => {
  switch (content.kind) {
    case "loading":
      return { status: "loading" };
    case "unavailable":
      return { status: "failed", message: formatUiError(new Error(content.message)) };
    default:
      return { status: "ready", content };
  }
};

/**
 * What the page of one open file shows. A file that is read again stays on screen until the read
 * ends, so an editor keeps its text.
 *
 * `page` is one of `FilesPanel.pages()`. The files store changes a preview in place, so only the
 * page, which is new after each change, tells that there is something new in it.
 */
export function createPreviewPage(
  page: () => Pick<FilesPanelPage, "preview">,
  options?: AdapterOptions,
): Signal<PreviewPageState> {
  const injector = adapterInjector(createPreviewPage, options);
  const read = pendingSignal(() => page().preview.readResult, { injector });
  return linkedSignal<{ state: PreviewPageState; pending: boolean }, PreviewPageState>({
    source: () => ({ state: stateOf(page().preview), pending: read().pending }),
    computation: ({ state, pending }, previous) =>
      pending
        ? previous?.value.status === "ready"
          ? previous.value
          : { status: "loading" }
        : state,
    equal: (left, right) =>
      left.status === right.status &&
      (left.status === "ready" && right.status === "ready"
        ? left.content === right.content
        : left.status === "failed" && right.status === "failed"
          ? left.message === right.message
          : true),
  }).asReadonly();
}
