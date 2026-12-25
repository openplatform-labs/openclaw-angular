import {
  afterNextRender,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  createComponent,
  ElementRef,
  inject,
  input,
  inputBinding,
  output,
  outputBinding,
  viewChild,
} from "@angular/core";
import close from "@carbon/icons/es/close/20.js";
import type { ExpandedMarkdownTable } from "../content/markdown-table-dialog";
import type { MarkdownViews } from "../content/markdown-views";
import { ModalDialog } from "../dialogs/modal-dialog";
import { IconButton } from "../ui/icon-button";
import { MarkdownStyles } from "./markdown-styles";

/** One table of a text, alone and as wide as the window allows. */
@Component({
  selector: "app-markdown-table-dialog",
  imports: [IconButton, MarkdownStyles, ModalDialog],
  template: `
    @let shown = table();
    <app-markdown-styles />
    <openclaw-modal-dialog
      class="markdown-table-modal"
      [label]="shown.label"
      [returnFocusTarget]="shown.returnFocus"
      (modalCancel)="dismiss.emit()"
    >
      <header>
        <button
          appIconButton
          data-modal-primary-focus
          [size]="36"
          [label]="shown.closeLabel"
          [icon]="closeIcon"
          (click)="dismiss.emit()"
        ></button>
      </header>
      <div #content></div>
    </openclaw-modal-dialog>
  `,
  styles: `
    :host {
      display: contents;
    }

    header {
      display: flex;
      justify-content: end;
      padding: 8px 8px 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarkdownTableDialog {
  readonly table = input.required<ExpandedMarkdownTable>();
  readonly dismiss = output();

  protected readonly closeIcon = close;
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");

  constructor() {
    afterNextRender(() => this.content().nativeElement.append(this.table().content));
  }
}

/** Needs an injection context. */
export function createTableDialogView(
  application = inject(ApplicationRef),
): MarkdownViews["tableDialog"] {
  return (table) => {
    const hostElement = table.owner.appendChild(
      table.owner.ownerDocument.createElement("app-markdown-table-dialog"),
    );
    const dialog = createComponent(MarkdownTableDialog, {
      environmentInjector: application.injector,
      hostElement,
      bindings: [inputBinding("table", () => table), outputBinding("dismiss", () => table.close())],
    });
    application.attachView(dialog.hostView);
    return () => {
      dialog.destroy();
      hostElement.remove();
    };
  };
}
