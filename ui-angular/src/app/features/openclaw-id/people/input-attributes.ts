import { DestroyRef, Directive, effect, inject, input } from "@angular/core";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";

/**
 * Attributes for the native input of a `cds-text-input` that Carbon has no property for, such as
 * `inputmode` for the keyboard of a phone:
 *
 *     <cds-text-input [appInputAttributes]="{ inputmode: 'numeric' }" />
 */
@Directive({ selector: "cds-text-input[appInputAttributes]" })
export class InputAttributes {
  readonly attributes = input.required<Readonly<Record<string, string>>>({
    alias: "appInputAttributes",
  });

  constructor() {
    const { element } = inject(CdsTextInput);
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
    });
    effect(() => {
      const attributes = Object.entries(this.attributes());
      void element.updateComplete.then(() => {
        const native = element.shadowRoot?.querySelector("input");
        if (native && !destroyed) {
          for (const [name, value] of attributes) {
            native.setAttribute(name, value);
          }
        }
      });
    });
  }
}
