import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type Signal,
  signal,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { IconData } from "@ui/components/icon-data-types.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { CopyButton } from "../../../shared/ui/copy-button";
import { IconButton } from "../../../shared/ui/icon-button";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import type { SessionDiffSyncData } from "./session-diff-model";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerChatSessionEnglish);

@Component({
  selector: "app-session-diff-sync-value",
  imports: [CopyButton, IconDirective],
  template: `
    <svg [appIcon]="icon()"></svg>
    <div class="value">
      <div>{{ label() }}</div>
      <code>{{ value() }}</code>
    </div>
    <app-copy-button bare [text]="value()" [label]="copyLabel()" />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--space-3);
      align-items: center;
      padding-block: var(--space-3);
      color: var(--muted);
    }

    :host + :host {
      border-top: 1px solid var(--border);
    }

    svg {
      width: 18px;
      height: 18px;
    }

    .value {
      display: grid;
      gap: var(--space-1);
      min-width: 0;
    }

    code {
      color: var(--text);
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SyncValue {
  readonly icon = input.required<IconData>();
  readonly label = input.required<string>();
  readonly copyLabel = input.required<string>();
  readonly value = input.required<string>();
}

/** How to get the changes on another computer, as a page of the phone layout. */
@Component({
  selector: "app-session-diff-sync-mobile",
  imports: [CopyButton, IconButton, IconDirective, ScrollStateDirective, SyncValue, TranslatePipe],
  template: `
    @if (available(); as data) {
      <p>
        {{ "chat.sessionDiff.syncDescription" | t }} {{ "chat.sessionDiff.uncommittedStay" | t }}
      </p>
      <section class="command" [attr.aria-label]="'chat.sessionDiff.syncCommandLabel' | t">
        <div class="heading">
          <svg [appIcon]="icons.terminal"></svg>
          <span>{{ "chat.sessionDiff.syncCommandLabel" | t }}</span>
          <span class="actions">
            <button
              appIconButton
              type="button"
              [size]="36"
              [icon]="icons.wrap"
              [label]="wrapLabel()"
              [pressed]="wrap()"
              (click)="wrap.set(!wrap())"
            ></button>
            <app-copy-button
              bare
              [text]="data.command"
              [label]="'chat.sessionDiff.copyCommand' | t"
            />
          </span>
        </div>
        @for (command of [data.command]; track command) {
          <pre
            dir="ltr"
            tabindex="0"
            appScrollState="horizontal"
            [class.wrap]="wrap()"
            [attr.aria-label]="'chat.sessionDiff.syncCommandLabel' | t"
          ><code>{{ command }}</code></pre>
        }
      </section>
      <div class="values">
        <app-session-diff-sync-value
          [icon]="icons.folder"
          [label]="'chat.sessionDiff.checkoutPath' | t"
          [copyLabel]="'chat.sessionHeader.copyPath' | t"
          [value]="data.root"
        />
        <app-session-diff-sync-value
          [icon]="icons.branch"
          [label]="'chat.sessionDiff.branchName' | t"
          [copyLabel]="'chat.sessionHeader.copyBranch' | t"
          [value]="data.branch"
        />
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 14px;
      min-width: 0;
      padding: var(--space-4);
      color: var(--text);
      font-size: var(--control-ui-text-sm);
      font-variant-numeric: tabular-nums;
    }

    p {
      margin: 0;
      padding: 0 var(--space-2);
      color: var(--muted);
      line-height: 1.5;
    }

    .command,
    .values {
      min-width: 0;
      border-radius: var(--radius-lg);
      background: var(--bg-hover);
    }

    .command {
      padding: var(--space-2);
    }

    .values {
      padding-inline: var(--space-3);
    }

    .heading {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      padding-inline-start: var(--space-2);

      & > svg {
        flex: none;
        width: 18px;
        height: 18px;
      }
    }

    .actions {
      display: flex;
      align-items: center;
      margin-inline-start: auto;
    }

    /* A finger needs more room than the 24 px of the button in a line of text. */
    app-copy-button {
      align-items: center;
      justify-content: center;
      min-width: 36px;
      min-height: 36px;
    }

    pre {
      --fade: 20px;

      margin: var(--space-1) 0 0;
      padding: var(--space-3);
      overflow-x: auto;
      border-radius: var(--radius-md);
      background: var(--bg);
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
      line-height: 1.6;
      white-space: pre;

      &[data-scrollable]:not(.wrap) {
        mask-image: linear-gradient(
          to right,
          transparent,
          black var(--fade),
          black calc(100% - var(--fade)),
          transparent
        );
      }

      &[data-scrollable][data-at-start]:not(.wrap) {
        mask-image: linear-gradient(to right, black calc(100% - var(--fade)), transparent);
      }

      &[data-scrollable][data-at-end]:not(.wrap) {
        mask-image: linear-gradient(to right, transparent, black var(--fade));
      }

      &.wrap {
        overflow-wrap: anywhere;
        white-space: pre-wrap;
      }

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: -2px;
        mask-image: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffSyncMobile {
  readonly data = input.required<SessionDiffSyncData | null>();

  protected readonly icons = {
    branch: iconData.gitBranch,
    folder: iconData.folder,
    terminal: iconData.terminal,
    wrap: iconData.wrapText,
  };
  protected readonly wrap = signal(false);
  protected readonly wrapLabel = computed(() =>
    t(this.wrap() ? "chat.sessionDiff.disableWrapping" : "chat.sessionDiff.enableWrapping"),
  );
  protected readonly available = computed(() => {
    const data = this.data();
    return data?.root && data.branch && data.command ? data : null;
  });
}

/** Stays current while it is open: the panel under it reads on. */
@Component({
  selector: "app-session-diff-sync-page",
  imports: [SessionDiffSyncMobile],
  template: `<app-session-diff-sync-mobile [data]="source()()" />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffSyncPage {
  readonly source = input.required<Signal<SessionDiffSyncData | null>>();
}
