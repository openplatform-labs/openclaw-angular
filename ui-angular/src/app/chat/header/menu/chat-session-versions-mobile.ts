import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionBranch } from "@ui/api/types.ts";
import { nextRadio } from "@ui/components/solid/radio-navigation.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { RadioMark } from "../../../shared/ui/radio-mark";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

export type ChatSessionVersionsMobileProps = {
  readonly scopeKey: string;
  readonly branches: readonly SessionBranch[];
  readonly query:
    | { readonly status: "loading" | "ready" }
    | { readonly status: "error"; readonly message: string };
  readonly branchSwitchDisabledReason: string | null;
  readonly onBranchSelect: (leafEntryId: string) => void;
  readonly onRetry?: () => void;
};

/** What a version is about, below its headline: messages and when it changed. */
export function versionSummary(version: SessionBranch): string {
  const count = t(
    version.messageCount === 1 ? "chat.sessionHeader.oneMessage" : "chat.sessionHeader.messages",
    { count: String(version.messageCount) },
  );
  const updated = formatRelativeTimestamp(Date.parse(version.updatedAt ?? ""), { fallback: "" });
  return version.active
    ? `${t("chat.sessionHeader.activeBranch")} · ${count}`
    : `${count}${updated ? ` · ${updated}` : ""}`;
}

let instances = 0;

/**
 * The saved versions of the conversation on a page of the phone layout. A choice changes the
 * conversation at once. Source: ui/src/pages/chat/components/chat-session-versions-mobile.tsx.
 */
@Component({
  selector: "app-chat-session-versions-mobile",
  imports: [
    Button,
    IconDirective,
    PanelEmptyState,
    PanelLoadingSkeleton,
    RadioMark,
    TranslatePipe,
  ],
  template: `
    <section
      class="chat-session-versions-mobile"
      [class.chat-session-versions-mobile--empty]="empty()"
      [attr.aria-label]="'chat.sessionHeader.branches' | t"
    >
      @if (!empty()) {
        <p class="chat-session-versions-mobile__help">
          {{ "chat.sessionHeader.versionsHelp" | t }}
        </p>
      }
      @if (versions().branchSwitchDisabledReason; as reason) {
        <p [id]="reasonId" class="chat-session-versions-mobile__note" role="status">{{ reason }}</p>
      }
      @if (loading() && !versions().branches.length) {
        <app-panel-loading-skeleton variant="file-list" compact [label]="'common.loading' | t" />
      }
      @if (error(); as error) {
        <div class="chat-session-versions-mobile__note" role="alert">
          <p>{{ error }}</p>
          @if (versions().onRetry; as retry) {
            <button appButton kind="secondary" type="button" size="sm" (click)="retry()">
              {{ "common.retry" | t }}
            </button>
          }
        </div>
      }
      @if (empty()) {
        <app-panel-empty-state
          presentation="mobile"
          [icon]="icons.history"
          [heading]="'chat.sessionHeader.versionsEmptyTitle' | t"
          [description]="'chat.sessionHeader.versionsEmptyDescription' | t"
        />
      }
      @if (rows().length) {
        <ol
          class="chat-session-versions-mobile__list"
          role="radiogroup"
          [attr.aria-label]="'chat.sessionHeader.branches' | t"
          [attr.aria-describedby]="versions().branchSwitchDisabledReason ? reasonId : null"
          [attr.aria-busy]="loading()"
          (keydown)="move($event)"
        >
          @for (row of rows(); track row.version.leafEntryId) {
            <li class="chat-session-versions-mobile__row" role="none">
              <button
                #choice
                type="button"
                role="radio"
                class="chat-session-versions-mobile__select"
                [attr.aria-checked]="row.version.active"
                [attr.aria-disabled]="!!versions().branchSwitchDisabledReason"
                [attr.tabindex]="row.focusable ? 0 : -1"
                (click)="select(row.version)"
              >
                <app-radio-mark [checked]="row.version.active" />
                <span class="chat-session-versions-mobile__copy">
                  <span class="chat-session-versions-mobile__title">
                    {{ row.version.headline || ("chat.sessionHeader.untitledBranch" | t) }}
                  </span>
                  <span class="chat-session-versions-mobile__meta">{{ row.summary }}</span>
                </span>
              </button>
              @if (!row.version.active) {
                <span class="chat-session-versions-mobile__more" aria-hidden="true">
                  <svg [appIcon]="icons.more"></svg>
                </span>
              }
            </li>
          }
        </ol>
      }
    </section>
  `,
  styleUrl: "./styles/versions-mobile.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionVersionsMobile {
  readonly versions = input.required<ChatSessionVersionsMobileProps>();

  protected readonly icons = { history: iconFor("history"), more: iconFor("moreHorizontal") };
  protected readonly reasonId = `chat-versions-${(instances += 1)}-disabled`;
  private readonly choices = viewChildren<ElementRef<HTMLButtonElement>>("choice");

  protected readonly loading = computed(() => this.versions().query.status === "loading");
  protected readonly error = computed(() => {
    const { query } = this.versions();
    return query.status === "error" ? query.message : null;
  });
  protected readonly empty = computed(() => {
    const { branches, query } = this.versions();
    return query.status === "ready" && branches.length === 0;
  });
  /** Versions keep their place while the list is open, although the chosen one moves to the top. */
  private readonly order = linkedSignal<
    ChatSessionVersionsMobileProps,
    { readonly scopeKey: string; readonly ids: readonly string[] }
  >({
    source: this.versions,
    computation: ({ branches, scopeKey }, previous) => {
      const ids = branches.map((branch) => branch.leafEntryId);
      const known =
        previous?.value.scopeKey === scopeKey
          ? previous.value.ids.filter((id) => ids.includes(id))
          : [];
      return { scopeKey, ids: [...known, ...ids.filter((id) => !known.includes(id))] };
    },
  });
  protected readonly rows = computed(() => {
    const { branches } = this.versions();
    const byId = new Map(branches.map((branch) => [branch.leafEntryId, branch]));
    const hasActive = branches.some((branch) => branch.active);
    return this.order()
      .ids.flatMap((id) => byId.get(id) ?? [])
      .map((version, index) => ({
        version,
        summary: versionSummary(version),
        focusable: version.active || (!hasActive && index === 0),
      }));
  });

  protected select(version: SessionBranch): void {
    const { branchSwitchDisabledReason, onBranchSelect } = this.versions();
    if (!version.active && !branchSwitchDisabledReason) {
      onBranchSelect(version.leafEntryId);
    }
  }

  protected move(event: KeyboardEvent): void {
    const buttons = this.choices().map((choice) => choice.nativeElement);
    const next = nextRadio(event, buttons);
    if (!next) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    if (!this.versions().branchSwitchDisabledReason) {
      next.focus();
      next.click();
    }
  }
}
