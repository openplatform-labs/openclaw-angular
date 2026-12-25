import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { createPaletteResults } from "@ui/components/command-palette-matches.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerCommandPaletteEnglish } from "@ui/i18n/locales/en-command-palette.ts";
import { isMobileBrowserPlatform } from "@ui/lib/browser-platform.ts";
import { MAX_HUMAN_MENTIONS } from "@ui/lib/chat/human-mentions.ts";
import { preserveComposerActionTarget } from "@ui/lib/composer-input.ts";
import { clearCompositionEnd, recordCompositionEnd } from "@ui/lib/ime.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { paneDomId } from "@ui/pages/chat/components/chat-composer-dom.ts";
import type { ChatCommentAction } from "@ui/pages/chat/components/chat-comment-action.ts";
import { PaletteSessionDraft } from "@ui/pages/new-session/palette-session-draft.ts";
import { AttachmentPreview } from "../../chat/composer-menus/attachments/attachment-preview-view";
import { resolveMentionMenuView } from "../../chat/composer-menus/menus/mention-menu-view";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { ConnectMachineDialog } from "../../pages/new-session/pickers/connect-machine-dialog";
import { createPresentationAction } from "../../pages/new-session/submission/submission-action";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { ImageLightbox } from "../../shared/lightbox/image-lightbox";
import { iconFor } from "../../shared/ui/icons";
import { CommandPaletteDock } from "./command-palette-dock";
import { CommandPaletteFrame } from "./command-palette-frame";
import { CommandPaletteHint } from "./command-palette-hint";
import { CommandPaletteInput } from "./command-palette-input";
import { CommandPaletteSearch } from "./command-palette-search";
import { createModeGlide } from "./mode-glide";
import { handlePaletteKeydown } from "./palette-keydown";
import { PaletteMentionMenu } from "./palette-mention-menu";
import { PaletteMentions } from "./palette-mentions";
import type { PaletteProps } from "./palette-props";
import { paletteActiveIndex, paletteOptionId } from "./palette-rows";
import { PaletteSessionControls } from "./palette-session-controls";
import { PaletteSubmit } from "./palette-submit";

registerCommandPaletteEnglish();

/** The open palette. Port of ui/src/components/command-palette-view.tsx. */
@Component({
  selector: "app-command-palette-view",
  imports: [
    AttachmentPreview,
    CommandPaletteDock,
    CommandPaletteFrame,
    CommandPaletteHint,
    CommandPaletteInput,
    CommandPaletteSearch,
    ConnectMachineDialog,
    IconDirective,
    ImageLightbox,
    PaletteMentionMenu,
    PaletteMentions,
    PaletteSessionControls,
    PaletteSubmit,
    TranslatePipe,
  ],
  templateUrl: "./command-palette-view.html",
  styleUrl: "./styles/command-palette-view.css",
  // The panel is inside the frame, whose own styles reach it too.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteView {
  /** Returns a new object after each change. Handlers call it for what is true at that moment. */
  readonly palette = input.required<() => PaletteProps>();

  private readonly injector = inject(Injector);
  private readonly frame = viewChild.required(CommandPaletteFrame);
  private readonly readResults = createPaletteResults();

  protected readonly mobile = isMobileBrowserPlatform();
  protected readonly arrowKeys = ["↑", "↓"] as const;
  protected readonly sendKeys = KEYBOARD_SHORTCUT_COMBOS.modifiedEnter;
  protected readonly icons = { error: iconFor("circleAlert"), notice: iconFor("info") };
  protected readonly image = signal<ImageLightboxItem | null>(null);

  protected readonly current = computed(() => this.palette()());
  private readonly mode = computed(() => this.current().mode);
  /** The search as it was while a task is written, so that nothing moves on the way back. */
  protected readonly search = linkedSignal<PaletteProps, PaletteProps>({
    source: this.current,
    computation: (next, previous) => (next.mode === "compose" && previous ? previous.value : next),
  });
  protected readonly results = computed(() => this.readResults(this.search()));
  protected readonly activeIndex = computed(() =>
    paletteActiveIndex(this.results().items, this.search().activeId),
  );

  protected readonly error = computed(() => {
    const { draft } = this.current();
    return draft.error ?? draft.blockedSubmitNotice;
  });
  protected readonly action = createPresentationAction(
    () => this.current().draft,
    (draft) => draft.submissionLifetime,
    (draft, failure) => draft.setSubmissionError(failure),
  );

  protected readonly placeholder = computed(() => {
    const { draft } = this.current();
    return this.mode() === "search"
      ? "palette.searchPlaceholder"
      : draft.attachmentMode
        ? "palette.attachmentPrompt"
        : "palette.composePlaceholder";
  });
  protected readonly attachments = computed(() => {
    const { draft, mode } = this.current();
    const controls = mode === "compose" ? draft.attachmentProps() : undefined;
    const attachments = controls?.attachments ?? [];
    const count = controls?.attachmentReads?.project(attachments).length ?? attachments.length;
    return controls && count > 0
      ? { ...controls, onOpenImage: (item: ImageLightboxItem) => this.image.set(item) }
      : null;
  });

  /** Stands beside the palette, which stays open below it. */
  protected readonly connectMachine = computed(() => this.current().draft.auxiliaryView());

  protected readonly mentionMenu = computed(() => {
    const { mentionMenu, mentionHost } = this.current();
    return resolveMentionMenuView(mentionMenu, mentionHost);
  });
  protected readonly announcementId = computed(() =>
    paneDomId(this.current().mentionHost.paneId, "mention-announcement"),
  );
  protected readonly activeDescendant = computed(() => {
    const { draft, searchDebouncing } = this.current();
    const menu = this.mentionMenu();
    if (menu) {
      return draft.mentions.length < MAX_HUMAN_MENTIONS ? menu.activeId : null;
    }
    const index = this.activeIndex();
    return this.mode() === "search" && !searchDebouncing && this.results().items[index]
      ? paletteOptionId(index)
      : null;
  });

  protected readonly drop = PaletteSessionDraft.createDropHandlers(() => this.now().draft);

  constructor() {
    createModeGlide(
      this.mode,
      computed(() => this.frame().stack().nativeElement),
    );
    effect((onCleanup) => {
      const { draft } = this.current();
      const { submit } = this.action;
      draft.presentSubmit = submit;
      onCleanup(() => {
        if (draft.presentSubmit === submit) {
          draft.presentSubmit = undefined;
        }
      });
    });
  }

  protected keydown(event: KeyboardEvent): void {
    handlePaletteKeydown(event, {
      readProps: () => this.now(),
      readItems: (props) => untracked(() => this.readResults(props).items),
      reveal: () => this.reveal(),
    });
  }

  protected cancel(event: Event): void {
    const { composing, mentionMenu, onToggle } = this.now();
    if (!composing && !mentionMenu.open) {
      onToggle();
      return;
    }
    event.preventDefault();
    if (!composing) {
      mentionMenu.close();
    }
  }

  protected submit(): void {
    const { composing, draft } = this.now();
    if (!composing) {
      void draft.submit();
    }
  }

  protected removeMentions(): void {
    const { draft, query, onMentionChange, mentionHost } = this.now();
    draft.setMessage(query, []);
    onMentionChange();
    mentionHost.getTextarea()?.focus({ preventScroll: true });
  }

  protected removeComment(event: Event): void {
    if (event instanceof CustomEvent) {
      // SAFETY: only the comment cards dispatch this event, with this detail.
      this.now().draft.removeComment(event.detail as ChatCommentAction);
    }
  }

  protected keepTarget(event: MouseEvent): void {
    preserveComposerActionTarget(event);
  }

  protected clearComposition(event: Event): void {
    clearCompositionEnd(event);
  }

  protected recordComposition(event: CompositionEvent): void {
    recordCompositionEnd(event);
  }

  private now(): PaletteProps {
    return untracked(() => this.palette()());
  }

  private reveal(): void {
    afterNextRender(
      () => {
        this.frame()
          .stack()
          .nativeElement.querySelector(`#${paletteOptionId(untracked(this.activeIndex))}`)
          ?.scrollIntoView({ block: "nearest" });
      },
      { injector: this.injector },
    );
  }
}
