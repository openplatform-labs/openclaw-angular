import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  TemplateRef,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { ChatDetailsDesktopSectionId } from "@ui/pages/chat/components/chat-details-types.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ReportDesktopDetailsContent } from "./chat-details-content-presence";
import { useDetailsStyles } from "./details-styles";
import { createDetailsDesktopReveal } from "./details-section-reveal";

/** Marks the content of a section. */
@Directive({ selector: "ng-template[appDetailsContent]" })
export class DetailsSectionContent {}

/**
 * A section of the desktop details, whose owner knows whether it is open:
 *
 *     <details appChatDetailsDesktopSection section="outputs" [title]="…" [expanded]="…"
 *       [presented]="…" (expandedChange)="…">
 *       <span>12</span>
 *       <ng-template appDetailsContent>…</ng-template>
 *     </details>
 *
 * The template is the content; it is created when the section opens for the first time. Everything
 * else stands at the end of the heading.
 */
@Component({
  selector: "details[appChatDetailsDesktopSection]",
  imports: [IconDirective, NgTemplateOutlet, ReportDesktopDetailsContent],
  template: `
    <summary
      appReportDesktopDetailsContent
      class="chat-details-desktop-section__heading"
      [attr.aria-expanded]="expanded()"
      (click)="toggle($event)"
    >
      <span class="chat-details-desktop-section__title">{{ title() }}</span>
      <svg [appIcon]="chevron"></svg>
      <span class="chat-details-desktop-section__metadata"><ng-content /></span>
    </summary>
    <div
      #body
      class="chat-details-desktop-section__body"
      [attr.inert]="!expanded() || !presented() ? '' : null"
      [attr.aria-hidden]="!expanded()"
      (focusin)="reveal.finishOnFocus()"
    >
      <div #content>
        @if (mounted()) {
          <ng-container [ngTemplateOutlet]="template()" />
        }
      </div>
    </div>
  `,
  host: {
    class: "chat-details-desktop-section",
    "[attr.data-details-group]": "section()",
    "[attr.data-expanded]": "expanded() ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsDesktopSection {
  readonly section = input.required<ChatDetailsDesktopSectionId>();
  readonly title = input.required<string>();
  readonly expanded = input.required<boolean>();
  readonly presented = input.required<boolean>();
  readonly animateContentResize = input(false);
  readonly expandedChange = output<boolean>();
  readonly revealMotionChange = output<boolean>();

  protected readonly template = contentChild.required(DetailsSectionContent, {
    read: TemplateRef,
  });
  protected readonly chevron = iconData.chevronDown;
  protected readonly mounted = linkedSignal<boolean, boolean>({
    source: this.expanded,
    computation: (expanded, previous) => expanded || previous?.value === true,
  });

  private readonly host = inject<ElementRef<HTMLDetailsElement>>(ElementRef).nativeElement;
  private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  protected readonly reveal = createDetailsDesktopReveal(
    () => ({
      expanded: this.expanded(),
      presented: this.presented(),
      animateContentResize: this.animateContentResize(),
    }),
    {
      disclosure: () => this.host,
      body: () => this.body().nativeElement,
      content: () => this.content().nativeElement,
    },
    (active) => this.revealMotionChange.emit(active),
  );

  constructor() {
    useDetailsStyles();
    // A linked signal remembers only what somebody read.
    effect(() => void this.mounted());
  }

  protected toggle(event: MouseEvent): void {
    // Buttons at the end of the heading are their own.
    event.preventDefault();
    if (this.presented()) {
      this.reveal.prepareClick(event);
      this.expandedChange.emit(!this.expanded());
    }
  }
}
