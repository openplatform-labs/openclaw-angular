import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { createResizeObserver } from "../../../../core/adapters/observers";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { flag } from "../../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor, type IconName } from "../../../../shared/ui/icons";
import { IconButton } from "../../../../shared/ui/icon-button";
import { Spinner } from "../../../../shared/ui/spinner";

registerEnglishCatalog(registerChatComposerEnglish);
registerChatMessageMetadataEnglish();

export type ComposerStatusTone = "info" | "warn" | "danger";

const ICONS: Record<ComposerStatusTone, IconName> = {
  info: "shieldQuestion",
  warn: "alertTriangle",
  danger: "alertTriangle",
};

/**
 * One line above the composer, such as why nothing can be sent. Buttons and links go into its
 * content:
 *
 *     <app-composer-status-band tone="danger" [text]="reason" dismissible (dismiss)="clear()">
 *       <a appButton kind="tertiary" [href]="link">{{ label }}</a>
 *     </app-composer-status-band>
 *
 * With `expandable`, text that does not fit gets a button that shows all of it. Pressing the line
 * itself does the same.
 *
 * Port of the status in ui/src/pages/chat/components/chat-composer-view.tsx.
 */
@Component({
  selector: "app-composer-status-band",
  imports: [IconButton, IconDirective, Spinner, TranslatePipe],
  template: `
    <div class="agent-chat__composer-status" [attr.data-tone]="tone()" [class]="look()">
      <div
        class="agent-chat__composer-status-band"
        aria-live="polite"
        [class.agent-chat__composer-status-band--wrap]="wraps()"
        [attr.id]="bandId() || null"
        [attr.role]="tone() === 'danger' ? 'alert' : 'status'"
        [attr.aria-busy]="busy()"
        (mousedown)="press($event)"
        (click)="toggle()"
      >
        @if (icon() !== null) {
          <span class="agent-chat__composer-status-icon" aria-hidden="true">
            @if (busy()) {
              <app-spinner [size]="14" />
            } @else {
              <svg [appIcon]="glyph()"></svg>
            }
          </span>
        }
        <span #label class="agent-chat__composer-status-text" [attr.title]="tooltip() || null">{{
          text()
        }}</span>
        @if (expanded() !== undefined) {
          <button
            type="button"
            class="chat-inline-disclosure"
            [attr.aria-expanded]="expanded()"
            [attr.aria-label]="
              (expanded() ? 'chat.messages.showLess' : 'chat.messages.showMore') | t
            "
          >
            <svg [appIcon]="chevron" [class.is-closed]="!expanded()"></svg>
          </button>
        }
        @if (dismissible()) {
          <button
            appIconButton
            class="agent-chat__composer-status-dismiss"
            [size]="28"
            [icon]="cross"
            [label]="dismissLabel() ?? ('chat.composer.dismissVoiceInputError' | t)"
            [tooltip]="false"
            (click)="dismiss.emit()"
          ></button>
        }
        <ng-content />
      </div>
    </div>
  `,
  styleUrl: "./styles/status-band.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerStatusBand {
  readonly text = input.required<string>();
  readonly tone = input<ComposerStatusTone>("info");
  /** By default the sign of the tone. Null leaves it out. */
  readonly icon = input<IconName | null>();
  /** Shows a spinner in place of the sign. */
  readonly busy = input(false, { transform: flag });
  /** The element id, for `aria-describedby` of the text field. */
  readonly bandId = input<string>();
  readonly tooltip = input<string>();
  readonly expandable = input(false, { transform: flag });
  readonly dismissible = input(false, { transform: flag });
  readonly dismissLabel = input<string>();
  /** The text may take several lines. */
  readonly wrap = input(false, { transform: flag });
  /** Another class for the whole. */
  readonly look = input("");
  readonly dismiss = output();

  protected readonly cross = iconFor("x");
  protected readonly chevron = iconFor("chevronUp");
  protected readonly glyph = computed(() => iconFor(this.icon() ?? ICONS[this.tone()]));
  /** Undefined while the text fits. It stays open when the text changes. */
  private readonly disclosure = signal<boolean | undefined>(undefined);
  protected readonly expanded = computed(() => (this.expandable() ? this.disclosure() : undefined));
  protected readonly wraps = computed(
    () => this.wrap() || this.dismissible() || this.expanded() === true,
  );
  private readonly label = viewChild.required<ElementRef<HTMLElement>>("label");

  constructor() {
    const measured = computed(() => (this.expandable() ? this.label().nativeElement : undefined));
    const measure = () => {
      const label = untracked(measured);
      if (label && untracked(this.disclosure) !== true) {
        this.disclosure.set(label.scrollWidth > label.clientWidth + 1 ? false : undefined);
      }
    };
    afterRenderEffect({
      earlyRead: () => {
        this.text();
        measured();
        measure();
      },
    });
    createResizeObserver(() => {
      const label = measured();
      return label ? [label] : [];
    }, measure);
  }

  protected press(event: Event): void {
    if (this.expanded() !== undefined) {
      // The text field keeps the focus.
      event.preventDefault();
    }
  }

  protected toggle(): void {
    const expanded = this.expanded();
    if (expanded !== undefined) {
      this.disclosure.set(!expanded);
    }
  }
}
