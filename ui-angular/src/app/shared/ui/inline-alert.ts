import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark--filled/16.js";
import close from "@carbon/icons/es/close/16.js";
import error from "@carbon/icons/es/error--filled/16.js";
import information from "@carbon/icons/es/information--filled/16.js";
import warning from "@carbon/icons/es/warning--alt--filled/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { CdsCalloutNotification } from "../carbon/elements/notification";
import { IconDirective } from "../carbon/icon.directive";
import { IconButton } from "./icon-button";

export type InlineAlertTone = "danger" | "warning" | "info" | "success";

const KINDS = { danger: "error", warning: "warning", info: "info", success: "success" } as const;
const ICONS = { danger: error, warning, info: information, success: checkmark };

/**
 * A message in the page:
 *
 *     <app-inline-alert tone="danger" [heading]="'x.failed' | t">
 *       {{ reason() }}
 *       <cds-button data-alert-action size="sm" kind="tertiary" (click)="retry()">…</cds-button>
 *     </app-inline-alert>
 *
 * The tag is the live region: `alert` for danger, `status` for the rest, or what `role` says.
 */
@Component({
  selector: "app-inline-alert",
  imports: [CdsCalloutNotification, IconButton, IconDirective, NgTemplateOutlet, TranslatePipe],
  template: `
    @if (compact()) {
      <div class="compact" [attr.data-tone]="tone()">
        <svg [appIcon]="icon()"></svg>
        <div class="content">
          @if (heading()) {
            <strong>{{ heading() }}</strong>
          }
          <ng-container [ngTemplateOutlet]="body" />
        </div>
        <ng-container [ngTemplateOutlet]="actions" />
      </div>
    } @else {
      <cds-callout-notification
        inline
        lowContrast
        [closeOnEscape]="false"
        [hasFocus]="false"
        [kind]="kind()"
        [title]="heading()"
        [class.closable]="dismissible()"
      >
        <div class="content"><ng-container [ngTemplateOutlet]="body" /></div>
        <div slot="action" class="controls"><ng-container [ngTemplateOutlet]="actions" /></div>
      </cds-callout-notification>
    }

    <ng-template #body><ng-content /></ng-template>
    <ng-template #actions>
      <div class="actions"><ng-content select="[data-alert-action]" /></div>
      @if (dismissible()) {
        <button
          appIconButton
          class="dismiss"
          [icon]="closeIcon"
          [size]="28"
          [label]="dismissLabel() ?? ('common.dismiss' | t)"
          (click)="dismiss.emit()"
        ></button>
      }
    </ng-template>
  `,
  host: { "[attr.role]": "liveRole()" },
  styles: `
    :host {
      display: block;
      min-width: 0;
      user-select: text;
    }

    /* The element limits its width for a page of its own. Here its place in the layout decides. */
    cds-callout-notification {
      display: flex;
      flex-wrap: wrap;
      min-inline-size: 0;
      max-inline-size: none;
    }

    /* Carbon squares the buttons of a notification, but not its own pill there. */
    .content,
    .actions {
      --cds-button-radius: var(--radius-full);
    }

    .content {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .controls {
      display: contents;
    }

    /* Beside a short text, otherwise below it. */
    .actions {
      display: flex;
      flex: 1 1 100%;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      margin: 0 0.8125rem 0.8125rem 3.0625rem;

      &:empty {
        display: none;
      }
    }

    .dismiss {
      position: absolute;
      inset-block-start: 0.625rem;
      inset-inline-end: 0.5rem;
    }

    /* From here on, Carbon leaves no place for a close button beside the text. */
    @media (min-width: 42rem) {
      .closable {
        padding-inline-end: 2.25rem;
      }

      .actions {
        flex: 0 1 auto;
        margin-block: 0.5rem;
      }
    }

    .compact {
      display: flex;
      gap: var(--space-2);
      align-items: flex-start;
      padding: 4px var(--menu-item-padding-inline, 8px);
      line-height: 1.4;

      > .content {
        flex: 1 1 auto;
      }

      > svg {
        flex: none;
        margin-block-start: calc((1lh - 16px) / 2);
      }

      /* The row stays as high as its text. */
      > .actions {
        flex: none;
        margin: -6px 0;
      }

      > .dismiss {
        position: static;
        margin: -4px -4px -4px 0;
      }
    }

    strong {
      display: block;
      font-weight: 600;
    }

    [data-tone="danger"] > svg {
      color: var(--cds-support-error);
    }

    [data-tone="warning"] > svg {
      color: var(--cds-support-warning);
    }

    [data-tone="info"] > svg {
      color: var(--cds-support-info);
    }

    [data-tone="success"] > svg {
      color: var(--cds-support-success);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InlineAlert {
  readonly tone = input.required<InlineAlertTone>();
  readonly heading = input("");
  readonly role = input<"alert" | "status" | "note" | "none">();
  /** Text in the colour of the tone, for a menu or another place without room for a box. */
  readonly compact = input(false, { transform: flag });
  /** Shows the close button. The owner removes the alert on `(dismiss)`. */
  readonly dismissible = input(false, { transform: flag });
  readonly dismissLabel = input<string>();
  readonly dismiss = output();

  protected readonly closeIcon = close;
  protected readonly kind = computed(() => KINDS[this.tone()]);
  protected readonly icon = computed(() => ICONS[this.tone()]);
  protected readonly liveRole = computed(() => {
    const role = this.role() ?? (this.tone() === "danger" ? "alert" : "status");
    return role === "none" ? null : role;
  });
}
