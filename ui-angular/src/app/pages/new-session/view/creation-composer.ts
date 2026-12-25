import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { CreationComposer as CreationComposerOwner } from "@ui/pages/new-session/creation-composer.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { FollowUpComposer } from "../../../chat/composer/shell";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { registerFooterControl } from "../../../shell/frame/page-layout";
import { createCreationComposerView } from "../submission/creation-composer-view";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/**
 * Follow-up messages while the session starts, and the way back when that failed. Port of
 * ui/src/pages/new-session/creation-composer-render.tsx.
 */
@Component({
  selector: "app-creation-composer",
  imports: [Button, FollowUpComposer, InlineAlert, TranslatePipe],
  template: `
    @if (view.composer(); as props) {
      <section
        class="creation-composer"
        [attr.aria-label]="'newSession.followUps' | t"
        (drop)="view.drop()?.onDrop($event)"
        (dragenter)="view.drop()?.onDragenter($event)"
        (dragleave)="view.drop()?.onDragleave($event)"
        (dragover)="view.drop()?.onDragover($event)"
      >
        @for (notice of view.notices(); track notice.tone) {
          <app-inline-alert class="creation-composer__notice" [tone]="notice.tone">
            {{ notice.message }}
            @if (notice.action; as action) {
              <button
                data-alert-action
                appButton
                type="button"
                kind="tertiary"
                [disabled]="action.disabled"
                (click)="action.run()"
              >
                {{ action.label }}
              </button>
            }
          </app-inline-alert>
        }
        <!-- Another pane is another editor with its own text. -->
        @for (paneId of [props.paneId]; track paneId) {
          <app-follow-up-composer [props]="props" />
        }
      </section>
    }
  `,
  styleUrl: "./styles/creation-composer.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "creation-composer-host" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreationComposer {
  readonly composer = input.required<CreationComposerOwner>();
  readonly openImage = input.required<(item: ImageLightboxItem) => void>();
  /** The composer of a phone, which is one line until its text gets the focus. */
  readonly mobileComposer = input<boolean>();

  private readonly followUp = viewChild(FollowUpComposer);
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly view = createCreationComposerView({
    composer: this.composer,
    input: {
      textarea: () => this.textarea(),
      // The text lives in the draft; the editor goes with its element.
      release: () => undefined,
    },
    onOpenImage: (item) => this.openImage()(item),
    mobileComposer: this.mobileComposer,
  });

  constructor() {
    registerFooterControl();
  }

  private textarea(): HTMLTextAreaElement | null {
    return this.followUp()?.composer()?.editor.options.composer.element.textarea ?? null;
  }
}
