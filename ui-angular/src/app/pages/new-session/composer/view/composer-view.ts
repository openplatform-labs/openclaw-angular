import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { LobsterComposerElements } from "@ui/components/lobster-pet-contract.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { NewSessionComposerOptions } from "@ui/pages/new-session/composer-options.ts";
import type { NewSessionComposerTextarea } from "@ui/pages/new-session/composer-textarea.ts";
import { ComposerWidth, injectComposerChips } from "../../../../chat/composer/editor";
import { ComposerBox, ComposerField, ComposerFrame } from "../../../../chat/composer/shell";
import {
  AttachmentPreview,
  AttachmentReadStatus,
  ChatAttachmentInputs,
  ChatComposerPlusMenu,
  EmojiMenu,
  HumanMentionMenuView,
  SkillMenu,
  SlashMenu,
} from "../../../../chat/composer-menus";
import { ChatPermissionPicker, connectInvocationMenus } from "../../../../chat/model-controls";
import { ChatInviteAccess } from "../../../../chat/questions-approvals";
import {
  ComposerDictationStatus,
  DirectDictationControls,
  TalkStartButton,
} from "../../../../chat/voice/controls";
import {
  dictationOf,
  type DirectDictationOwner,
  type RecordingSupport,
} from "../../../../chat/voice/session";
import { LobsterPet } from "../../../../shared/brand/lobster-pet";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { permissionModeLabel, type PermissionControl } from "../../../chat/session-features";
import type { DraftPermissionControl } from "../../submission/draft-page-view";
import { NEW_SESSION_PANE_ID } from "../composer-frame";
import { createNewSessionComposer } from "../new-session-composer";
import { NewSessionComposerInput } from "./composer-input.directive";
import { createComposerMenuViews } from "./composer-menus";
import { NewSessionModelControl } from "./model-control";
import { NewSessionStartButton } from "./start-button";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** Dictation into the draft. */
export type NewSessionVoice = {
  readonly control: DirectDictationOwner;
  /** Names the draft. Another one ends the dictation. */
  readonly ownerKey: string;
  readonly inputDeviceId?: string;
  readonly recording?: RecordingSupport;
};

/** What the pet has to walk around besides the composer. */
export type NewSessionComposerSurroundings = Pick<LobsterComposerElements, "root" | "obstacles">;

/**
 * The composer of a session that does not exist yet. The pickers below it are its content:
 *
 *     <app-new-session-composer
 *       [options]="view.composerOptions()"
 *       [textarea]="owner.submission.composerTextarea"
 *       [permission]="view.permission()"
 *       [voice]="voice()"
 *     >
 *       <app-new-session-place-controls [params]="view.placeOptions()" />
 *     </app-new-session-composer>
 *
 * Port of ui/src/pages/new-session/composer.tsx.
 */
@Component({
  selector: "app-new-session-composer",
  imports: [
    AttachmentPreview,
    AttachmentReadStatus,
    ChatAttachmentInputs,
    ChatComposerPlusMenu,
    ChatInviteAccess,
    ChatPermissionPicker,
    ComposerBox,
    ComposerDictationStatus,
    ComposerField,
    ComposerFrame,
    ComposerWidth,
    DirectDictationControls,
    EmojiMenu,
    HumanMentionMenuView,
    InlineAlert,
    LobsterPet,
    NewSessionComposerInput,
    NewSessionModelControl,
    NewSessionStartButton,
    SkillMenu,
    SlashMenu,
    TalkStartButton,
  ],
  templateUrl: "./composer-view.html",
  styleUrls: ["./styles/composer.css", "./styles/context-tray.css", "./styles/composer-models.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionComposerView {
  readonly options = input.required<NewSessionComposerOptions>();
  /** Belongs to the draft and outlasts this component. */
  readonly textarea = input.required<NewSessionComposerTextarea>();
  /** Null where the session has no permissions of its own. */
  readonly permission = input<DraftPermissionControl | null>(null);
  readonly voice = input<NewSessionVoice>();
  readonly surroundings = input<() => NewSessionComposerSurroundings | undefined>();

  protected readonly paneId = NEW_SESSION_PANE_ID;
  protected readonly composer = createNewSessionComposer({
    options: this.options,
    textarea: this.textarea,
    referenceEditor: injectComposerChips(),
  });
  protected readonly menus = createComposerMenuViews(this.composer, this.textarea);
  protected readonly field = viewChild<unknown, ElementRef<HTMLTextAreaElement>>("field", {
    read: ElementRef,
  });
  private readonly frame = viewChild.required(ComposerFrame);
  private readonly box = viewChild.required(ComposerBox);
  private readonly model = viewChild<ElementRef<HTMLElement>>("model");
  private readonly document = inject(DOCUMENT);

  /** Only on a phone, where the keyboard has to be asked for. */
  protected readonly autofocus =
    this.document.defaultView?.matchMedia?.("(max-width: 560px)").matches === true;

  protected readonly dictation = computed(() => {
    const control = this.voice()?.control;
    return control && dictationOf(() => control.dictation, this.options);
  });
  protected readonly permissionControl = computed((): PermissionControl | null => {
    const control = this.permission();
    return (
      control && {
        ...control,
        label: permissionModeLabel(control.mode, control.defaultMode),
        participant: false,
        pending: false,
        appliesNextTurn: false,
        // The draft takes it at once.
        select: (mode) => {
          control.select(mode);
          return Promise.resolve();
        },
      }
    );
  });
  // The options change with every key. The models of a large catalog are not read again for that.
  protected readonly modelOptions = computed(
    () => {
      const { agent, agentId, context, submitting } = this.composer.options();
      return { agent, agentId, context, sending: submitting };
    },
    {
      equal: (left, right) =>
        left.agent === right.agent &&
        left.agentId === right.agentId &&
        left.context === right.context &&
        left.sending === right.sending,
    },
  );
  protected readonly capabilities = computed(() =>
    this.composer.plusMenu()?.capabilityMenu?.read(),
  );
  protected readonly dictateLabel = computed(() => t("newSession.dictate"));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    connectInvocationMenus({
      element: () => host.querySelector<HTMLElement>(".slash-menu--commands, .skill-menu"),
      textarea: () => untracked(this.textarea).getTextarea(),
      dismiss: (reason) => this.composer.dismissMenus(reason),
    });
    afterRenderEffect((onCleanup) => {
      onCleanup(this.composer.attachShell(this.frame().element));
    });
  }

  protected readonly petElements = (): LobsterComposerElements | null => {
    const { element, footer, lead, actions } = untracked(this.box);
    const editor = untracked(this.field)?.nativeElement;
    const footerElement = untracked(footer);
    if (!editor || !footerElement) {
      return null;
    }
    const surroundings = untracked(this.surroundings)?.();
    return {
      root: surroundings?.root ?? element,
      composer: element,
      editor,
      footer: footerElement,
      controls: [untracked(lead), untracked(this.model)?.nativeElement, untracked(actions)].filter(
        (control): control is HTMLElement => control?.isConnected === true,
      ),
      obstacles: surroundings?.obstacles ?? [],
    };
  };
}
