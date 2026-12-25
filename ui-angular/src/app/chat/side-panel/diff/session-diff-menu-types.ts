import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import type { EditorId } from "@ui/lib/editor-links.ts";
import type { SessionDiffFileView } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SessionDiffMode } from "@ui/pages/chat/components/session-diff-preferences.ts";
import type { SessionDiffScope, SessionDiffSyncData } from "./session-diff-model";

export type SessionDiffMenuDraft =
  | {
      readonly kind: "file";
      readonly path: string;
      /** For an editor on this computer. */
      readonly absolutePath?: string;
      readonly canOpenFile: boolean;
      readonly canReveal: boolean;
      readonly collapsed: boolean;
      /** The file has code that can be folded. */
      readonly canFold: boolean;
      readonly desktop?: boolean;
      readonly mobile?: boolean;
      readonly canReadMarkdown?: boolean;
      readonly canViewSource?: boolean;
      readonly canEdit?: boolean | Promise<boolean>;
    }
  | {
      readonly kind: "scope";
      readonly active: SessionDiffScope;
      readonly result: SessionsDiffResult | null;
      readonly placement?: "top-start" | "bottom-start" | "bottom-end";
      readonly desktop?: boolean;
      readonly mobile?: boolean;
    }
  | ({ readonly kind: "sync" } & SessionDiffSyncData)
  | {
      readonly kind: "view";
      readonly split: boolean;
      readonly wrap: boolean;
      readonly desktop?: boolean;
      readonly mobile?: boolean;
      /** The bar has no room for its own buttons for mode, wrapping and folding. */
      readonly compact?: boolean;
      readonly allExpanded?: boolean;
      readonly hasFiles?: boolean;
      readonly mode?: SessionDiffMode;
      readonly wordDiffs?: boolean;
      readonly sync?: SessionDiffSyncData;
      readonly canOpenSync?: boolean;
    }
  | { readonly kind: "jump"; readonly paths: readonly string[]; readonly selected: string | null };

export type SessionDiffMenuData = SessionDiffMenuDraft & { readonly trigger: HTMLElement };

export type SessionDiffMenuAction =
  | { readonly kind: "collapse-code" | "collapse-functions" | "expand-code"; readonly path: string }
  | { readonly kind: "collapse-all" | "expand-all" }
  | { readonly kind: "open-editor"; readonly editor: EditorId; readonly path: string }
  | { readonly kind: "open-file" | "reveal-file" | "toggle-file" | "jump"; readonly path: string }
  | { readonly kind: "open-file-view"; readonly path: string; readonly view: SessionDiffFileView }
  | { readonly kind: "scope"; readonly value: SessionDiffScope }
  | { readonly kind: "mode"; readonly value: SessionDiffMode }
  | { readonly kind: "toggle-split" | "toggle-wrap" | "toggle-word-diffs" }
  | {
      readonly kind: "sync";
      readonly data: SessionDiffSyncData;
      readonly trigger: HTMLElement;
    };
