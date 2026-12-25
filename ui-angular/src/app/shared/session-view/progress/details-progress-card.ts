import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import type { ProgressCard } from "@openclaw/gateway-protocol";
import { DETAILS_SECTION_MOTION } from "@ui/components/details-section-motion-options.ts";
import { animateDetailsSection } from "@ui/components/details-section-motion.ts";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import {
  progressCardNoteSummary,
  type SessionProgressCardRefreshAction,
} from "@ui/components/session-progress-card.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { iconFor } from "../../ui/icons";
import { TextOverflowDirective } from "../../ui/scroll-state";
import {
  ProgressRuntime,
  StepMarker,
  type ProgressCardState,
  type ProgressCardView,
} from "./progress-card-content";
import { ProgressCardMenu, type ProgressCardMenuOptions } from "./progress-card-menu";
import {
  ProgressDetailsContent,
  ProgressDetailsRefresh,
  ProgressDetailsRefreshStatus,
} from "./progress-details";
import {
  createComposerProgressDisclosure,
  type ComposerProgressDisclosureContext,
} from "./progress-disclosure";

/** The progress as a section of the panel beside the chat. */
@Component({
  selector: "app-details-progress-card",
  imports: [
    IconDirective,
    ProgressCardMenu,
    ProgressDetailsContent,
    ProgressDetailsRefresh,
    ProgressDetailsRefreshStatus,
    ProgressRuntime,
    StepMarker,
    TextOverflowDirective,
    TranslatePipe,
  ],
  templateUrl: "./details-progress-card.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetailsProgressCard {
  readonly state = input.required<ProgressCardState>();
  readonly view = input.required<ProgressCardView>();
  readonly presented = input(true);
  readonly desktopDetails = input(false);
  readonly startsCollapsed = input(false);
  readonly disclosureContext = input<ComposerProgressDisclosureContext>();
  readonly refreshAction = input<SessionProgressCardRefreshAction>();
  readonly reserveRefresh = input(false);
  readonly onDismiss = input<(card: ProgressCard) => void>();
  readonly onClearSaved = input<(card: ProgressCard) => void>();
  readonly menuOptions = input<ProgressCardMenuOptions>();

  readonly menu = viewChild.required(ProgressCardMenu);
  private readonly detailsRef = viewChild.required<ElementRef<HTMLDetailsElement>>("details");
  private readonly summaryRef = viewChild.required<ElementRef<HTMLElement>>("summary");
  private readonly bodyRef = viewChild.required<ElementRef<HTMLElement>>("body");
  private readonly contentRef = viewChild.required<ElementRef<HTMLElement>>("content");
  private motion: { element: HTMLElement; body: HTMLElement; animations: Animation[] } | undefined;

  protected readonly iconFor = iconFor;
  protected readonly disabled = computed(() => this.menuOptions()?.disabled ?? false);
  /** What a card without steps says in one line. */
  protected readonly noteSummary = computed(() => {
    const { markdown } = this.state().card;
    return this.desktopDetails() && !this.view().counts && markdown
      ? progressCardNoteSummary(
          toSanitizedMarkdownHtml(markdown, { progressBars: true, codeBlockChrome: "none" }),
        )
      : "";
  });
  private readonly disclosure = createComposerProgressDisclosure(
    () => [
      this.disclosureContext()?.sessionIdentity ?? this.state().card.sessionKey,
      !this.startsCollapsed(),
      this.disclosureContext(),
    ],
    { details: this.detailsRef, summary: this.summaryRef, body: this.bodyRef },
    this.presented,
  );

  constructor() {
    effect((onCleanup) => {
      if (this.presented() && this.disclosureContext()?.presented !== false) {
        onCleanup(() => this.finishMotion());
      }
    });
    inject(DestroyRef).onDestroy(() => this.finishMotion());
  }

  protected toggle(event: MouseEvent): void {
    if (!this.desktopDetails()) {
      this.disclosure.click(event);
      return;
    }
    const element = this.detailsRef().nativeElement;
    const body = this.bodyRef().nativeElement;
    const fromShell = element.getBoundingClientRect().height;
    const wasOpen = element.open;
    const visible = wasOpen || this.motion !== undefined;
    const style = getComputedStyle(body);
    const from = {
      height: visible ? body.getBoundingClientRect().height : 0,
      opacity: visible ? style.opacity : "0",
      marginTop: visible ? style.marginTop : "0px",
    };
    this.disclosure.click(event);
    if (element.open === wasOpen) {
      return;
    }
    this.finishMotion();
    // From the keyboard it opens at once.
    if (event.detail === 0) {
      return;
    }
    const expanded = element.open;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.setAttribute("data-details-moving", "");
    body.inert = !expanded;
    const height = expanded ? this.contentRef().nativeElement.getBoundingClientRect().height : 0;
    body.style.height = `${height}px`;
    body.style.overflow = "hidden";
    body.style.opacity = expanded ? "1" : "0";
    body.style.marginTop = expanded ? "2px" : "0px";
    const animations: Animation[] = [];
    if (!reduced) {
      animations.push(
        element.animate(
          [{ height: `${fromShell}px` }, { height: `${element.getBoundingClientRect().height}px` }],
          DETAILS_SECTION_MOTION,
        ),
      );
    }
    const animation = animateDetailsSection(body, { from, height, expanded, reduced });
    animation.onfinish = () => this.finishMotion();
    this.motion = { element, body, animations: [...animations, animation] };
  }

  protected finishMotion(): void {
    const { motion } = this;
    if (!motion) {
      return;
    }
    this.motion = undefined;
    motion.animations.forEach((animation) => animation.cancel());
    motion.element.removeAttribute("data-details-moving");
    motion.body.inert = false;
    for (const property of ["height", "overflow", "opacity", "margin-top"]) {
      motion.body.style.removeProperty(property);
    }
  }
}
