import { ChangeDetectionStrategy, Component, input, type TemplateRef } from "@angular/core";
import type { CuratedConfigSection } from "../../../shared/config-form/config-section";
import type { ConfigEditor } from "./config-editor";
import { ConfigEditorForm } from "./config-editor-form";
import { SetupView } from "./setup-view";

/** The generated form with the setup below it. Loads on its own, because the raw file and some sections do without. */
@Component({
  selector: "app-config-form-section",
  imports: [ConfigEditorForm, SetupView],
  template: `
    <app-config-editor-form
      [editor]="editor()"
      [prelude]="prelude()"
      [curatedSections]="curatedSections()"
    />
    @if (editor().setup(); as setup) {
      <app-config-setup [editor]="editor()" [setup]="setup" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormSection {
  readonly editor = input.required<ConfigEditor>();
  readonly prelude = input<TemplateRef<unknown>>();
  readonly curatedSections = input<Readonly<Record<string, CuratedConfigSection>>>();
}
