import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  type OnInit,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatPositionIndex } from "@ui/pages/chat/components/chat-position-projection.ts";
import type { ChatTranscriptSession } from "@ui/pages/chat/components/chat-transcript-session.ts";
import type { AgentIdentity } from "../../../shared/identity/agent-identity-avatar";
import { ChatPositionRailPreview } from "./chat-position-rail-preview";
import {
  createPositionRail,
  POSITION_RAIL_MARKER_HEIGHT,
  type PositionMarker,
  type PositionRail,
} from "./position-rail";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatSessionEnglish);

/** Who writes the replies: the picture and the name in the preview. */
export type PositionRailAssistant = AgentIdentity & { readonly name: string };

/** Tells the rail about the list of its markers. */
@Directive({ selector: "[appPositionRailScroller]" })
export class PositionRailScroller implements AfterViewInit {
  readonly rail = input.required<PositionRail>({ alias: "appPositionRailScroller" });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngAfterViewInit(): void {
    const rail = this.rail();
    rail.bindScroller(this.element);
    this.destroyRef.onDestroy(() => rail.bindScroller());
  }
}

/** Tells the rail about the button of one marker. */
@Directive({ selector: "button[appPositionRailMarker]" })
export class PositionRailMarker implements OnInit {
  readonly rail = input.required<PositionRail>({ alias: "appPositionRailMarker" });
  readonly markerId = input.required<string>();
  private readonly element = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const rail = this.rail();
    const id = this.markerId();
    rail.bindMarker(id, this.element);
    this.destroyRef.onDestroy(() => rail.bindMarker(id));
  }
}

/**
 * One mark for each message beside the transcript, to see the position and to jump. It goes into
 * `.chat-thread`, before the messages, and draws nothing without messages.
 *
 * Port of ui/src/pages/chat/components/chat-position-rail-view.tsx.
 */
@Component({
  selector: "app-chat-position-rail",
  imports: [ChatPositionRailPreview, PositionRailMarker, PositionRailScroller],
  templateUrl: "./chat-position-rail.html",
  styleUrls: ["./styles/position-rail.css", "./styles/position-rail-preview.css"],
  // `.chat-thread` around it says whether there is room for the rail.
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPositionRail {
  readonly positions = input.required<ChatPositionIndex>();
  readonly session = input.required<ChatTranscriptSession | undefined>();
  readonly assistant = input<PositionRailAssistant>();

  protected readonly rail = createPositionRail({
    positions: () => this.positions(),
    session: () => this.session(),
  });
  protected readonly markerHeight = POSITION_RAIL_MARKER_HEIGHT;
  protected readonly label = computed(() => t("chat.thread.positionRail"));
  protected readonly hint = computed(() => t("chat.thread.positionMarkerHint"));
  private readonly assistantLabel = computed(
    () => this.assistant()?.name.trim() || t("chat.thread.positionAssistantMessage"),
  );

  protected roleLabel(marker: PositionMarker): string {
    return marker.role === "user" ? t("chat.thread.positionUserMessage") : this.assistantLabel();
  }

  protected markerLabel(marker: PositionMarker, index: number, count: number): string {
    return t("chat.thread.positionMarker", {
      position: String(index + 1),
      count: String(count),
      label: this.roleLabel(marker),
    });
  }
}
