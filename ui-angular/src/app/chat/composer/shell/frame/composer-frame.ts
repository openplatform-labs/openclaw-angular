import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { preserveComposerActionTarget } from "@ui/lib/composer-input.ts";
import { focusComposerFromChrome } from "@ui/pages/chat/components/chat-composer-dom.ts";
import { flag } from "../../../../shared/carbon/carbon-element";
import { SessionBackgroundLayout } from "../../../../shared/session-view/background/session-background-layout";
import { registerFooterControl } from "../../../../shell/frame/page-layout";

/**
 * Around a composer: its width, its place at the end of a page, and the variables that the parts
 * share. The box with the text is `app-composer-box`; what belongs above and below it goes beside
 * the box.
 *
 *     <app-composer-frame>
 *       <app-composer-box [textarea]="editor.options.composer.element.current()">…</app-composer-box>
 *     </app-composer-frame>
 *
 * The host carries the class of the original, so the rules of a page for `agent-chat__composer-shell`
 * apply to it. A page may add its own class. The rules for the class inside `.chat-footer` keep the
 * composer at the bottom of a conversation.
 */
@Component({
  selector: "app-composer-frame",
  template: "<ng-content />",
  styleUrls: ["./styles/frame.css", "./styles/phone.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "agent-chat__composer-shell" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerFrame {
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    registerFooterControl();
  }
}

/**
 * The box of a composer with the text field and, below it, the buttons. Port of the frame in
 * ui/src/pages/chat/components/chat-composer-view.tsx, which the pages for a new session and for the
 * custodian draw again in the original.
 *
 *     <app-composer-box [textarea]="field">
 *       <app-composer-menus composerMenus … />
 *       <app-attachment-preview composerLede … />
 *       <openclaw-composer-editor composerEditor … />
 *       <app-chat-composer-plus-menu composerLead … />
 *       <app-context-notice composerContext … />
 *       <app-chat-model-controls composerControls … />
 *       <app-composer-dictation-status composerStatus … />
 *       <app-chat-primary-actions composerActions … />
 *     </app-composer-box>
 *
 * Each slot is one attribute. Put several nodes into one with
 * `<ng-container ngProjectAs="[composerLede]">`.
 */
@Component({
  selector: "app-composer-box",
  template: `
    <ng-content select="[composerMenus]" />
    <div class="agent-chat__composer-lede"><ng-content select="[composerLede]" /></div>
    <div class="agent-chat__composer-input-row">
      <ng-content select="[composerEditor]" />
      @if (inline()) {
        <div #actions class="agent-chat__composer-actions">
          <ng-content select="[composerInlineActions]" />
        </div>
      }
    </div>
    @if (!inline()) {
      <div #footer class="agent-chat__composer-footer" (mousedown)="keepFocus($event)">
        <div #lead class="agent-chat__composer-lead agent-chat__composer-meta">
          <ng-content select="[composerLead]" />
        </div>
        <div class="agent-chat__composer-trail">
          <div class="agent-chat__composer-meta agent-chat__composer-context">
            <ng-content select="[composerContext]" />
          </div>
          <div #controls class="agent-chat__composer-controls">
            <ng-content select="[composerControls]" />
          </div>
          <ng-content select="[composerStatus]" />
          <div #actions class="agent-chat__composer-actions">
            <ng-content select="[composerActions]" />
          </div>
        </div>
      </div>
    }
  `,
  styleUrls: [
    "./styles/box.css",
    "./styles/box-inline.css",
    "./styles/footer.css",
    "./styles/footer-phone.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "agent-chat__input",
    "[class.agent-chat__input--chat]": "chat()",
    "[class.agent-chat__input--inline]": "inline()",
    "[class.agent-chat__input--mobile-toolbar]": "!inline()",
    "[class.agent-chat__input--offline]": "offline()",
    "[class.agent-chat__input--dictating]": "dictating()",
    "[class.agent-chat__input--submit-queued]": "submitQueued()",
    "[class.agent-chat__input--disabled]": "!canCompose()",
    "[attr.aria-busy]": "busy()",
    "[attr.data-composer-layout]": "resting() ? 'single-line' : null",
    "[attr.data-incognito]": "incognito() ? 'true' : null",
    "(click)": "focusField($event)",
    "(pointerdown)": "focusField($event)",
    "(mousedown)": "focusField($event)",
    "(openclaw-composer-dismiss-invocations)": "dismissMenus($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerBox {
  /** The field that gets the focus when the user presses on the empty parts of the box. */
  readonly textarea = input<HTMLTextAreaElement | null>();
  readonly canCompose = input(true, { transform: flag });
  /** In a conversation. A few sizes on a phone differ from those of the other pages. */
  readonly chat = input(false, { transform: flag });
  /** Without a footer: the actions stand beside the text, in the slot `composerInlineActions`. */
  readonly inline = input(false, { transform: flag });
  readonly offline = input(false, { transform: flag });
  readonly dictating = input(false, { transform: flag });
  /** The text waits to be sent. */
  readonly submitQueued = input(false, { transform: flag });
  readonly busy = input(false, { transform: flag });
  readonly incognito = input(false, { transform: flag });
  /** On a phone, one line between the buttons until the text gets the focus. */
  readonly resting = input(false, { transform: flag });
  /** A picker in the box opens, or something outside was pressed: the open lists have to close. */
  readonly dismissInvocations = output<"outside" | "escape">();

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly footerRef = viewChild<ElementRef<HTMLElement>>("footer");
  private readonly leadRef = viewChild<ElementRef<HTMLElement>>("lead");
  private readonly controlsRef = viewChild<ElementRef<HTMLElement>>("controls");
  private readonly actionsRef = viewChild<ElementRef<HTMLElement>>("actions");
  readonly footer = computed(() => this.footerRef()?.nativeElement ?? null);
  readonly lead = computed(() => this.leadRef()?.nativeElement ?? null);
  readonly controls = computed(() => this.controlsRef()?.nativeElement ?? null);
  readonly actions = computed(() => this.actionsRef()?.nativeElement ?? null);

  constructor() {
    // The background of the page fades out around the box.
    const release = inject(SessionBackgroundLayout, { optional: true })?.register({
      kind: "composer",
      element: this.element,
    });
    inject(DestroyRef).onDestroy(() => release?.());
  }

  protected focusField(event: MouseEvent): void {
    focusComposerFromChrome(event, untracked(this.canCompose), untracked(this.textarea) ?? null);
  }

  protected keepFocus(event: MouseEvent): void {
    preserveComposerActionTarget(event);
  }

  protected dismissMenus(event: Event): void {
    const reason: unknown = event instanceof CustomEvent ? event.detail : undefined;
    this.dismissInvocations.emit(reason === "escape" ? "escape" : "outside");
  }
}
