import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type WritableSignal,
} from "@angular/core";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { splitPath } from "@ui/pages/chat/components/session-diff-presentation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuRow } from "../../../shared/floating/menu-row.directive";
import type { MenuItem } from "../../../shared/floating/menu-types";
import { CopyButton } from "../../../shared/ui/copy-button";
import { HeaderSearch } from "../../../shared/ui/header-search";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import type { SessionDiffSyncData } from "./session-diff-model";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

// What the menus of the review draw besides plain rows.

/** The search above the files to jump to. */
@Component({
  selector: "app-session-diff-jump-search",
  imports: [HeaderSearch, TranslatePipe],
  template: `
    <app-header-search
      initialFocus="menu"
      [label]="'chat.sessionDiff.searchFiles' | t"
      [query]="query()()"
      (queryChange)="query().set($event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffJumpSearch {
  readonly query = input.required<WritableSignal<string>>();
}

/** The name of a file above its folder. */
@Component({
  selector: "app-session-diff-jump-path",
  imports: [TextOverflowDirective],
  template: `
    <span class="session-diff-menu__jump-name">{{ parts().name }}</span>
    @if (parts().directory; as directory) {
      <small appTextOverflow [title]="path()">{{ directory }}</small>
    }
  `,
  host: { class: "session-diff-menu__jump-path" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffJumpPath {
  readonly path = input.required<string>();
  protected readonly parts = computed(() => splitPath(this.path()));
}

/** A commit: its number, its subject, and which one is the last. */
@Component({
  selector: "app-session-diff-commit",
  imports: [TextOverflowDirective, TranslatePipe],
  template: `
    <span class="session-diff-menu__sha">{{ sha() }}</span>
    <span class="session-diff-menu__subject" appTextOverflow [title]="subject()">{{
      subject()
    }}</span>
    @if (isHead()) {
      <span class="session-diff-menu__head">{{ "chat.sessionDiff.head" | t }}</span>
    }
  `,
  host: { class: "session-diff-menu__commit" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffCommit {
  readonly sha = input.required<string>();
  readonly subject = input.required<string>();
  readonly isHead = input(false);
}

/** Where the branch left its base. */
@Component({
  selector: "app-session-diff-merge-base",
  imports: [SessionDiffCommit, TranslatePipe],
  template: `
    <span>{{ "chat.sessionDiff.mergeBase" | t }}</span>
    <app-session-diff-commit [sha]="sha()" [subject]="subject()" />
  `,
  host: { class: "session-diff-menu__merge-base" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffMergeBase {
  readonly sha = input.required<string>();
  readonly subject = input.required<string>();
}

/** A row that copies a path and says so in its place. */
@Component({
  selector: "app-session-diff-copy-path",
  imports: [IconDirective, MenuRow],
  template: `
    <button type="button" class="oc-menu-item" [appMenuRow]="item()" (click)="copy($event, status)">
      <span class="oc-menu-item__icon"><svg [appIcon]="icon"></svg></span>
      <span #text class="oc-menu-item__label oc-menu-item__label--text">{{ item().label }}</span>
    </button>
    <span #status class="sr-only" role="status" hidden></span>
  `,
  host: { class: "session-diff-menu__copy-action" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffCopyPath {
  readonly path = input.required<string>();
  readonly item = input.required<MenuItem>();
  protected readonly icon = iconData.copy;

  protected copy(event: Event, feedback: HTMLElement): void {
    void handleCopyButton(event, this.path(), this.item().label, { feedback });
  }
}

/** A value with its name and a button that copies it. */
@Component({
  selector: "app-session-diff-copy-row",
  imports: [CopyButton, TextOverflowDirective],
  template: `
    <span class="session-diff-menu__copy-label">{{ label() }}</span>
    @if (command()) {
      <code [title]="value()">{{ value() }}</code>
    } @else {
      <code appTextOverflow [title]="value()">{{ value() }}</code>
    }
    <app-copy-button data-form-control [text]="value()" [label]="copyLabel() ?? label()" />
  `,
  host: {
    class: "session-diff-menu__copy-row",
    "[class.is-command]": "command()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffCopyRow {
  readonly value = input.required<string>();
  readonly label = input.required<string>();
  /** When the button needs another name than the row. */
  readonly copyLabel = input<string>();
  /** A command is shown whole, over several lines. */
  readonly command = input(false);
}

/** How to get the changes on another computer. */
@Component({
  selector: "app-session-diff-sync",
  imports: [SessionDiffCopyRow, TranslatePipe],
  template: `
    <strong>{{ "chat.sessionDiff.syncLocally" | t }}</strong>
    <p>{{ "chat.sessionDiff.syncDescription" | t }}</p>
    <app-session-diff-copy-row
      [value]="data().command"
      [label]="'chat.sessionDiff.copyCommand' | t"
      [command]="true"
    />
    <app-session-diff-copy-row
      [value]="data().root"
      [label]="'chat.sessionDiff.checkoutPath' | t"
    />
    <app-session-diff-copy-row
      [value]="data().branch"
      [label]="'chat.sessionDiff.branchName' | t"
    />
    <p>{{ "chat.sessionDiff.uncommittedStay" | t }}</p>
  `,
  host: { class: "session-diff-menu__sync" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffSync {
  readonly data = input.required<SessionDiffSyncData>();
}
