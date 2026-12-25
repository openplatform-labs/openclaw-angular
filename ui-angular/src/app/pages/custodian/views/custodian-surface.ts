import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  type TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { handleMarkdownCodeBlockClick } from "@ui/components/markdown-code-blocks.ts";
import { handleMarkdownTableInteraction } from "@ui/components/markdown-tables.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  custodianSessionStore,
  type CustodianSessionStore,
} from "@ui/pages/custodian/custodian-session-store.ts";
import { provideMessageBubbleViews } from "../../../chat/messages/bubble/message-bubble-views";
import { useMessageStyles } from "../../../chat/messages/bubble/message-styles";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { OpenclawMascot } from "../../../shared/brand/openclaw-mascot";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { markdownBlocksRef } from "../../../shared/content/markdown-blocks-ref";
import { PanelRefreshStatus } from "../../../shared/panel/refresh-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { Spinner } from "../../../shared/ui/spinner";
import type { CustodianActions } from "../surface/custodian-actions";
import { createCustodianSurface } from "../surface/custodian-surface";
import { CustodianAlertCard } from "./custodian-alert-card";
import { CustodianComposerView } from "./custodian-composer";
import { CustodianEventNudgeView } from "./custodian-nudge";
import { CustodianSetupCard } from "./custodian-setup-card";
import { CustodianTranscriptEntryView } from "./custodian-transcript-entry";
import { lastRow } from "./last-row";

registerEnglishCatalog(registerPluginManagementEnglish);

/**
 * The conversation with the custodian, on its page and in the assistant panel:
 *
 *     <openclaw-custodian-surface compact />
 *
 * All surfaces show the same conversation unless they get another `store`. While no model can be
 * used, it shows how to connect one.
 */
@Component({
  selector: "openclaw-custodian-surface",
  imports: [
    CdsButton,
    CustodianAlertCard,
    CustodianComposerView,
    CustodianEventNudgeView,
    CustodianSetupCard,
    CustodianTranscriptEntryView,
    InlineAlert,
    NgTemplateOutlet,
    OpenclawMascot,
    PanelRefreshStatus,
    Spinner,
    TranslatePipe,
  ],
  providers: [provideMessageBubbleViews()],
  templateUrl: "./custodian-surface.html",
  styleUrls: ["./styles/surface.css", "./styles/surface-notices.css"],
  // The panel has its own rules for these class names.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianSurface {
  readonly store = input<CustodianSessionStore>(custodianSessionStore);
  /** The commands of the page around it, so that both show the same one as running. */
  readonly actions = input<CustodianActions>();
  readonly onboarding = input(false, { transform: flag });
  /** The conversation starts with the wish to create an agent. */
  readonly newAgentIntent = input(false, { transform: flag });
  /** In a panel. */
  readonly compact = input(false, { transform: flag });
  /** Above the messages. */
  readonly channelOnboardingContent = input<TemplateRef<unknown>>();
  /** Between the messages and the field, one element with the class `custodian__history`. */
  readonly historyContent = input<TemplateRef<unknown>>();

  private readonly transcript = viewChild<ElementRef<HTMLElement>>("transcript");
  private readonly composer = viewChild(CustodianComposerView);
  protected readonly surface = createCustodianSurface({
    context: inject(APPLICATION_CONTEXT),
    store: this.store,
    actions: this.actions,
    onboarding: this.onboarding,
    newAgentIntent: this.newAgentIntent,
    view: {
      focusComposer: (options) => untracked(this.composer)?.focus(options),
      revealLatest: () => {
        const transcript = untracked(this.transcript)?.nativeElement;
        (transcript && lastRow(transcript))?.scrollIntoView?.({ block: "nearest" });
      },
    },
  });

  constructor() {
    useMessageStyles();
    const enhanceMarkdown = markdownBlocksRef(() => true);
    afterRenderEffect(() => {
      const transcript = this.transcript()?.nativeElement;
      if (transcript) {
        enhanceMarkdown(transcript);
      }
    });
  }

  protected useMarkdown(event: Event): void {
    handleMarkdownCodeBlockClick(event);
    handleMarkdownTableInteraction(event);
  }
}
