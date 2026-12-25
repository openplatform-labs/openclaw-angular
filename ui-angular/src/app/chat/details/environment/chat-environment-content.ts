import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { iconData } from "@ui/components/icon-data.ts";
import { createDocumentVisibility } from "../../../shared/content/platform";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { retainWhile } from "../shell/details-snapshot";
import { useEnvironmentStyles } from "./environment-styles";

/**
 * A row of the environment. With `open` its content is a button with an arrow at the end:
 *
 *     <div appEnvironmentRow class="chat-details__row chat-environment__row" [open]="…">…</div>
 *
 * Source: EnvironmentAction.
 */
@Component({
  selector: "div[appEnvironmentRow]",
  imports: [IconDirective, NgTemplateOutlet],
  template: `
    <ng-template #content><ng-content /></ng-template>
    @if (open()) {
      <button
        #button
        class="chat-environment__action"
        type="button"
        (click)="presented() && open()?.(button)"
      >
        <ng-container [ngTemplateOutlet]="content" />
        <svg [appIcon]="arrow"></svg>
      </button>
    } @else {
      <ng-container [ngTemplateOutlet]="content" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentRow {
  readonly presented = input.required<boolean>();
  /** `onOpen` of the source. Its presence makes the button, so it is not an output. */
  readonly open = input<(source: HTMLButtonElement) => void>();

  protected readonly arrow = iconData.chevronRight;
}

/** `+12 −3`, without a part that is zero. */
@Component({
  selector: "span[appEnvironmentChangeCounts]",
  template: `
    @if (result().additions > 0) {
      <span class="chat-environment__added">+{{ result().additions }}</span>
    }
    @if (result().deletions > 0) {
      <span class="chat-environment__removed">−{{ result().deletions }}</span>
    }
  `,
  host: { class: "chat-environment__counts" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentChangeCounts {
  readonly result = input.required<SessionsDiffResult>({ alias: "appEnvironmentChangeCounts" });

  constructor() {
    useEnvironmentStyles();
  }
}

/** Asks for the uncommitted changes as long as they can be seen. */
export function requestUncommittedWhile(
  shown: () => boolean,
  request: () => (() => void | (() => void)) | undefined,
): void {
  const visible = createDocumentVisibility();
  retainWhile(() => (visible() && shown() ? request() : undefined));
}
