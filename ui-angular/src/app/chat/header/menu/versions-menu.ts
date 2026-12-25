import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionBranch } from "@ui/api/types.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { MenuEntry } from "../../../shared/floating/menu-types";
import { iconFor } from "../../../shared/ui/icons";
import {
  type ChatSessionVersionsMobileProps,
  versionSummary,
} from "./chat-session-versions-mobile";

registerEnglishCatalog(registerChatSessionEnglish);

/** The saved versions of the conversation, for the session menu. */
export type HeaderMenuVersions = {
  readonly branches: readonly SessionBranch[];
  readonly disabledReason: string | null;
  /** There is only the present version. */
  readonly hidden?: boolean;
  readonly query?: ChatSessionVersionsMobileProps["query"];
  onSelect(leafEntryId: string): void;
  readonly onOpenChange?: (open: boolean, close?: () => void) => void;
  readonly onRetry?: () => void;
};

/** A line of explanation between the rows of the menu. */
@Component({
  selector: "app-header-menu-note",
  template: `<div class="session-menu__info" [attr.role]="role()">{{ text() }}</div>`,
  styles: `
    .session-menu__info {
      padding: 4px 8px 6px;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderMenuNote {
  readonly text = input.required<string>();
  readonly role = input<"note" | "status">("note");
}

@Component({
  selector: "app-chat-branch-copy",
  template: `
    <span class="chat-pane__branch-headline">{{ headline() }}</span>
    <span class="chat-pane__branch-meta">{{ summary() }}</span>
  `,
  styleUrl: "./styles/versions-menu.css",
  // The row around it belongs to the menu.
  encapsulation: ViewEncapsulation.None,
  host: { class: "chat-pane__branch-copy" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ChatBranchCopy {
  readonly branch = input.required<SessionBranch>();
  protected readonly headline = computed(() => branchHeadline(this.branch()));
  protected readonly summary = computed(() => versionSummary(this.branch()));
}

@Component({
  selector: "app-chat-branch-mark",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (active()) {
      <span
        class="chat-pane__branch-active"
        role="img"
        [attr.aria-label]="'chat.sessionHeader.activeBranch' | t"
      >
        <svg [appIcon]="icons.check"></svg>
      </span>
    } @else {
      <span class="chat-pane__branch-more" aria-hidden="true">
        <svg [appIcon]="icons.more"></svg>
      </span>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ChatBranchMark {
  readonly active = input.required<boolean>();
  protected readonly icons = { check: iconFor("check"), more: iconFor("moreHorizontal") };
}

const branchHeadline = (branch: SessionBranch) =>
  branch.headline || t("chat.sessionHeader.untitledBranch");

/** Source: versionItems in ui/src/pages/chat/components/chat-header-session-menu-content.tsx. */
export function versionMenuEntries(versions: HeaderMenuVersions): readonly MenuEntry[] {
  const { branches, disabledReason, query } = versions;
  const entries: MenuEntry[] = [
    note("versions-help", t("chat.sessionHeader.versionsHelp")),
    ...(disabledReason ? [note("versions-disabled", disabledReason, "status")] : []),
  ];
  if (query?.status === "error") {
    entries.push({ id: "versions-error", label: query.message, disabled: true });
    if (versions.onRetry) {
      entries.push({ id: "versions-retry", label: t("common.retry"), closeOnSelect: false });
    }
  } else if (branches.length === 0) {
    entries.push({
      id: "versions-status",
      label: t(
        query?.status === "ready" ? "chat.sessionHeader.versionsEmptyTitle" : "common.loading",
      ),
      disabled: true,
    });
  }
  for (const branch of branches) {
    entries.push({
      id: `version:${branch.leafEntryId}`,
      label: branchHeadline(branch),
      class: "chat-pane__branch-item",
      disabled: branch.active || Boolean(disabledReason),
      attributes: { "data-active": branch.active ? "true" : "false" },
      content: { component: ChatBranchCopy, inputs: { branch } },
      details: { component: ChatBranchMark, inputs: { active: branch.active } },
    });
  }
  return entries;
}

function note(id: string, text: string, role: "note" | "status" = "note"): MenuEntry {
  return { kind: "content", id, content: { component: HeaderMenuNote, inputs: { role, text } } };
}
