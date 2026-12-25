// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/resizer/index.js";
import { Directive, Input } from "@angular/core";
import type CDSResizerGrid from "@carbon/web-components/es/components/resizer/resizer-grid.js";
import type CDSResizerHandle from "@carbon/web-components/es/components/resizer/resizer-handle.js";
import type CDSResizerHandlePivot from "@carbon/web-components/es/components/resizer/resizer-handle-pivot.js";
import type CDSResizerPanel from "@carbon/web-components/es/components/resizer/resizer-panel.js";
import { CarbonElement } from "../carbon-element";

@Directive({
  selector: "cds-resizer-grid",
})
export class CdsResizerGrid extends CarbonElement<CDSResizerGrid> {}

@Directive({
  selector: "cds-resizer-handle",
})
export class CdsResizerHandle extends CarbonElement<CDSResizerHandle> {
  @Input() set axis(value: "x" | "y") {
    this.set("axis", value);
  }
  @Input() set resetSizes(value: unknown) {
    this.set("resetSizes", value);
  }
  @Input() set startDrag(value: unknown) {
    this.set("startDrag", value);
  }
}

@Directive({
  selector: "cds-resizer-handle-pivot",
})
export class CdsResizerHandlePivot extends CarbonElement<CDSResizerHandlePivot> {}

@Directive({
  selector: "cds-resizer-panel",
})
export class CdsResizerPanel extends CarbonElement<CDSResizerPanel> {}
