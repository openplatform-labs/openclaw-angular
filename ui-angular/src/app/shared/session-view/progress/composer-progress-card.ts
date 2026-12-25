import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
} from "@angular/core";
import type { ProgressCard } from "@openclaw/gateway-protocol";
import {
  REFRESH_STATUS_LABEL_KEYS,
  type SessionProgressCardRefreshAction,
} from "@ui/components/session-progress-card.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { iconFor } from "../../ui/icons";
import { ScrollStateDirective, TextOverflowDirective } from "../../ui/scroll-state";
import {
  CardActivity,
  ProgressRuntime,
  StepMarker,
  Steps,
  type ProgressCardState,
  type ProgressCardView,
} from "./progress-card-content";
import { ProgressCardMarkdown } from "./progress-card-markdown";
import { ProgressCardMenu, type ProgressCardMenuOptions } from "./progress-card-menu";
import {
  createComposerProgressDisclosure,
  type ComposerProgressDisclosureContext,
} from "./progress-disclosure";

/** The progress above the composer. Its summary can be clicked, dragged and scrolled. */
@Component({
  selector: "app-composer-progress-card",
  imports: [
    CardActivity,
    IconDirective,
    ProgressCardMarkdown,
    ProgressCardMenu,
    ProgressRuntime,
    ScrollStateDirective,
    StepMarker,
    Steps,
    TextOverflowDirective,
    TranslatePipe,
  ],
  templateUrl: "./composer-progress-card.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerProgressCard {
  readonly state = input.required<ProgressCardState>();
  readonly view = input.required<ProgressCardView>();
  readonly presented = input(true);
  readonly startsCollapsed = input(false);
  readonly disclosureContext = input<ComposerProgressDisclosureContext>();
  readonly refreshAction = input<SessionProgressCardRefreshAction>();
  readonly onDismiss = input<(card: ProgressCard) => void>();
  readonly onClearSaved = input<(card: ProgressCard) => void>();
  readonly menuOptions = input<ProgressCardMenuOptions>();

  readonly menu = viewChild.required(ProgressCardMenu);
  private readonly detailsRef = viewChild.required<ElementRef<HTMLDetailsElement>>("details");
  private readonly summaryRef = viewChild.required<ElementRef<HTMLElement>>("summary");
  private readonly bodyRef = viewChild.required<ElementRef<HTMLElement>>("body");

  protected readonly iconFor = iconFor;
  protected readonly status = computed(() => this.view().presentedCurrentStatus ?? "pending");
  /** Set only for a run that ended without success. */
  protected readonly outcome = computed(() =>
    this.view().terminalOutcome ? this.view().effectiveSessionStatus : null,
  );
  protected readonly refreshText = computed(() => {
    const state = this.refreshAction()?.state;
    return state ? t(REFRESH_STATUS_LABEL_KEYS[state]) : "";
  });
  protected readonly disclosure = createComposerProgressDisclosure(
    () => [
      this.disclosureContext()?.sessionIdentity ?? this.state().card.sessionKey,
      !this.startsCollapsed(),
      this.disclosureContext(),
    ],
    { details: this.detailsRef, summary: this.summaryRef, body: this.bodyRef },
    this.presented,
  );
}
