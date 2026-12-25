import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  contentChild,
  Directive,
  afterRenderEffect,
  type ElementRef,
  inject,
  input,
  TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { OverlayController } from "../../../../shared/floating/overlay-controller";
import { createChecksDisclosure } from "../ci";

let instances = 0;

export interface PullRequestChecksContext {
  /** The menu is open and on screen. */
  readonly $implicit: boolean;
  readonly close: () => void;
}

/** The content of the CI menu, made when it opens first: `<ng-template appPullRequestChecksBody>`. */
@Directive({ selector: "ng-template[appPullRequestChecksBody]" })
export class PullRequestChecksBody {
  readonly template = inject<TemplateRef<PullRequestChecksContext>>(TemplateRef);

  static ngTemplateContextGuard(
    _directive: PullRequestChecksBody,
    context: unknown,
  ): context is PullRequestChecksContext {
    return true;
  }
}

/**
 * The state of the checks of a pull request, which opens a menu above it. The menu stays open while
 * the focus is somewhere else, so that it can be read beside a draft.
 */
@Component({
  selector: "app-chat-pull-request-checks",
  imports: [IconDirective, NgTemplateOutlet, TranslatePipe],
  template: `
    <details
      #details
      class="chat-pr__checks"
      [attr.data-checks]="checksState()"
      [open]="disclosure.open()"
      (toggle)="disclosure.toggle(details.open)"
    >
      <summary #trigger class="chat-pr__checks-pill" [attr.aria-label]="label()" [title]="label()">
        <span class="chat-pr__checks-dot" aria-hidden="true"></span>
        {{ showLabel() ? label() : ("chat.pullRequests.checks" | t) }}
        <span class="chat-pr__checks-chevron" aria-hidden="true"
          ><svg [appIcon]="chevron"></svg
        ></span>
      </summary>
      <div
        #surface
        class="oc-overlay chat-pr__checks-overlay"
        data-anchored-overlay
        popover="manual"
        [id]="panelId"
      >
        <div
          class="chat-pr__checks-menu"
          role="group"
          [attr.aria-label]="'chat.pullRequests.ciMonitoring' | t"
        >
          @if (disclosure.visited()) {
            <ng-container
              [ngTemplateOutlet]="body().template"
              [ngTemplateOutletContext]="{ $implicit: disclosure.shown(), close: disclosure.close }"
            />
          }
        </div>
      </div>
    </details>
  `,
  styleUrls: ["../../../../shared/floating/styles/overlay.css", "./styles/pull-request-checks.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequestChecks {
  readonly label = input.required<string>();
  readonly checksState = input.required<string>();
  /** The label stands on the button in place of "CI". */
  readonly showLabel = input(false, { transform: booleanAttribute });
  readonly presented = input(true, { transform: booleanAttribute });
  /** The surface around the row was closed. */
  readonly dismissed = input(false, { transform: booleanAttribute });

  readonly panelId = `chat-pr-checks-${(instances += 1)}`;
  protected readonly chevron = iconData.chevronDown;
  protected readonly body = contentChild.required(PullRequestChecksBody);
  protected readonly disclosure = createChecksDisclosure({
    presented: this.presented,
    dismissed: this.dismissed,
  });
  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>("details");
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>("trigger");
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");

  private readonly overlay = new OverlayController({
    id: () => this.panelId,
    surface: () => this.surface().nativeElement,
    placement: () => "top-end",
    disabled: () => false,
    transient: () => false,
    options: () => ({
      interactionElements: () => [this.details().nativeElement],
      dismissOutsideFocus: false,
    }),
    opened: (open) => {
      // Escape or a click outside. A row that leaves the screen keeps its menu open for later.
      if (!open && this.disclosure.shown()) {
        this.disclosure.close();
      }
    },
  });

  constructor() {
    afterRenderEffect(() => {
      const shown = this.disclosure.shown();
      const trigger = this.trigger().nativeElement;
      untracked(() => {
        if (!shown) {
          this.overlay.close();
        } else if (!this.overlay.isOpen() && !this.overlay.openFrom(trigger)) {
          this.disclosure.close();
        }
      });
    });
  }
}
