import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import document from "@carbon/icons/es/document/16.js";
import eye from "@carbon/icons/es/view/16.js";
import eyeOff from "@carbon/icons/es/view--off/16.js";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ConfigEditor, RawEditorCommand } from "./config-editor";

/** The configuration file as text, with its unsaved changes. */
@Component({
  selector: "app-raw-editor",
  imports: [
    Button,
    IconButton,
    IconDirective,
    InlineAlert,
    SettingsGroup,
    SettingsPage,
    TranslatePipe,
  ],
  templateUrl: "./raw-editor-view.html",
  styleUrl: "./raw-editor-view.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RawEditorView {
  readonly editor = input.required<ConfigEditor>();

  protected readonly icons = { chevronRight, document, eye, eyeOff };
  private readonly injector = inject(Injector);
  private readonly field = viewChild<ElementRef<HTMLElement>>("field");
  private readonly reveal = viewChild<unknown, ElementRef<HTMLElement>>("reveal", {
    read: ElementRef,
  });

  /**
   * Going back to the saved text drops the draft and shows the newest text of the gateway, which
   * the next input, before the page is drawn again, must not take for a new draft.
   */
  protected write(field: HTMLTextAreaElement): void {
    const editor = this.editor();
    const before = editor.raw().visibleText;
    editor.setRaw(field.value);
    const { visibleText } = editor.raw();
    if (visibleText !== null && visibleText !== before && visibleText !== field.value) {
      field.value = visibleText;
    }
  }

  /**
   * The button that was pressed is off afterwards, so the focus goes on to the text, or to the
   * button that shows it.
   */
  protected async run(command: RawEditorCommand, event: Event): Promise<void> {
    const button = event.currentTarget;
    if (!(button instanceof HTMLButtonElement)) return;
    const focused = button.ownerDocument.activeElement === button;
    await this.editor().run(command);
    if (!focused) return;
    afterNextRender(
      () => {
        const { activeElement, body } = button.ownerDocument;
        if (button.disabled && (activeElement === button || activeElement === body)) {
          (this.field() ?? this.reveal())?.nativeElement.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }
}
