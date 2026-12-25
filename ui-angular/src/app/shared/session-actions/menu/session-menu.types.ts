import type { Signal } from "@angular/core";
import type { SessionCommunicationMode } from "@openclaw/gateway-protocol/session-communication";
import type { IconData } from "@ui/components/icon-data-types.ts";
import type {
  SessionManagementAction,
  SessionMenuActionsState,
} from "@ui/components/session-menu-actions.ts";
import type { SessionOwnerOption } from "@ui/lib/session-owner.ts";
import type { MenuItem } from "../../floating/menu-types";
import type { CustomSnooze } from "./custom-snooze";
import type { SessionAppearance } from "./session-appearance";

/** A row that `app-menu` draws as it is, plus what only the session menu knows. */
export interface SessionMenuItem extends Omit<
  MenuItem,
  "icon" | "content" | "details" | "children" | "childContent"
> {
  readonly icon?: IconData;
  /** The row stands for a person or an agent: show the avatar in place of an icon. */
  readonly owner?: SessionOwnerOption;
  /** Leads to another page of the compact menu: show an arrow at the end. */
  readonly page?: boolean;
  readonly children?: () => readonly SessionMenuEntry[];
}

export type SessionMenuSearch = {
  readonly label: string;
  readonly query: Signal<string>;
  setQuery(query: string): void;
};

export type CommunicationChoice = {
  readonly mode: SessionCommunicationMode;
  readonly label: string;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly title: string | undefined;
  select(): void;
};

export type CommunicationControls = {
  readonly title: string;
  readonly rows: readonly {
    readonly direction: "send" | "receive";
    readonly label: string;
    readonly title: string | undefined;
    readonly choices: readonly CommunicationChoice[];
  }[];
};

/** `drawSessionMenu` turns these into entries of `app-menu`. */
export type SessionMenuEntry =
  | SessionMenuItem
  | { readonly kind: "separator"; readonly id: string }
  | { readonly kind: "heading"; readonly id: string; readonly label: string }
  | {
      readonly kind: "message";
      readonly id: string;
      readonly role: "status" | "alert";
      readonly label: string;
    }
  | { readonly kind: "search"; readonly id: string; readonly search: SessionMenuSearch }
  | {
      readonly kind: "communication";
      readonly id: string;
      readonly controls: CommunicationControls;
    }
  | { readonly kind: "appearance"; readonly id: string; readonly picker: SessionAppearance }
  | { readonly kind: "custom-snooze"; readonly id: string; readonly picker: CustomSnooze };

export type SessionMenuAction =
  | SessionManagementAction
  | { readonly kind: "plugin"; readonly id: string }
  | { readonly kind: "stop-cloud-worker" };
export type SessionMenuActionKind = SessionMenuAction["kind"];

/** Why an action cannot be used now. An action without an entry can. */
export type SessionMenuReasons = Readonly<Partial<Record<SessionMenuActionKind, string>>>;

export type NestedSession = {
  readonly creating: boolean;
  readonly disabledReason?: string;
  onCreate(): void;
};

export type SessionMenuWork = { readonly worktreePath: string | null };

/** What an open session menu shows and does. A new `anchor` object is a newly opened menu. */
export type SessionMenuProps = Readonly<
  Omit<SessionMenuActionsState, "actionDisabledReasons" | "worktreePath">
> & {
  readonly anchor: { readonly x: number; readonly y: number };
  readonly trigger: HTMLElement | null;
  readonly actionDisabledReasons: SessionMenuReasons;
  readonly nestedSession: NestedSession | null;
  readonly cloudWorkerStopAllowed: boolean;
  readonly cloudWorkerStopLabel?: string;
  readonly work: SessionMenuWork | null;
  readonly pluginActions: readonly {
    readonly id: string;
    readonly label: string;
    readonly disabled?: boolean;
  }[];
  onAction(action: SessionMenuAction): void;
  onClose(): void;
};
