import { DestroyRef, Directive, inject } from "@angular/core";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";

/** Empties a field with a secret when it goes away, so that no element keeps it. */
@Directive({ selector: "cds-text-input[appClearSecret]" })
export class ClearSecret {
  constructor() {
    const { element } = inject(CdsTextInput);
    inject(DestroyRef).onDestroy(() => {
      element.value = "";
      const native = element.shadowRoot?.querySelector("input");
      if (native) {
        native.value = "";
        native.defaultValue = "";
      }
    });
  }
}
