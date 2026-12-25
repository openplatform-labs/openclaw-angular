import {
  ChangeDetectionStrategy,
  Component,
  createComponent,
  EnvironmentInjector,
  inject,
  Injectable,
  ViewEncapsulation,
} from "@angular/core";
import { createFileEditorView } from "@ui/pages/chat/components/file-editor-view.ts";
import { useToolCardStyles } from "../../tools/cards/tool-card-styles";
import type { CreateFileEditor } from "../viewers/file-editor";

/** CodeMirror makes its own elements, so the styles are not encapsulated. */
@Component({
  selector: "app-code-editor-styles",
  template: "",
  styleUrl: "./styles/code-editor.css",
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CodeEditorStyles {}

/** The code editor of the source, CodeMirror, with its styles. Load this file on demand. */
@Injectable({ providedIn: "root" })
export class CodeEditor {
  readonly create: CreateFileEditor = createFileEditorView;

  constructor() {
    // The colours of code are among the styles of the tool cards, which show diffs.
    useToolCardStyles();
    // Never destroyed: the styles stay for the files that open later.
    createComponent(CodeEditorStyles, { environmentInjector: inject(EnvironmentInjector) });
  }
}
