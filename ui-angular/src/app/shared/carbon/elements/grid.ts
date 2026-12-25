// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/grid/index.js";
import { Directive, Input } from "@angular/core";
import type CDSColumn from "@carbon/web-components/es/components/grid/column.js";
import type CDSColumnHang from "@carbon/web-components/es/components/grid/column-hang.js";
import type CDSGrid from "@carbon/web-components/es/components/grid/grid.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-column",
})
export class CdsColumn extends CarbonElement<CDSColumn> {
  @Input() set lg(
    value:
      | undefined
      | `${number}`
      | `${number}%`
      | `span:${number} start:${number}`
      | `span:${number} end:${number}`
      | `start:${number} end:${number}`,
  ) {
    this.set("lg", value);
  }
  @Input() set max(
    value:
      | undefined
      | `${number}`
      | `${number}%`
      | `span:${number} start:${number}`
      | `span:${number} end:${number}`
      | `start:${number} end:${number}`,
  ) {
    this.set("max", value);
  }
  @Input() set md(
    value:
      | undefined
      | `${number}`
      | `${number}%`
      | `span:${number} start:${number}`
      | `span:${number} end:${number}`
      | `start:${number} end:${number}`,
  ) {
    this.set("md", value);
  }
  @Input() set sm(
    value:
      | undefined
      | `${number}`
      | `${number}%`
      | `span:${number} start:${number}`
      | `span:${number} end:${number}`
      | `start:${number} end:${number}`,
  ) {
    this.set("sm", value);
  }
  @Input() set span(value: undefined | `${number}` | `${number}%`) {
    this.set("span", value);
  }
  @Input() set xlg(
    value:
      | undefined
      | `${number}`
      | `${number}%`
      | `span:${number} start:${number}`
      | `span:${number} end:${number}`
      | `start:${number} end:${number}`,
  ) {
    this.set("xlg", value);
  }
}

@Directive({
  selector: "cds-column-hang",
})
export class CdsColumnHang extends CarbonElement<CDSColumnHang> {}

@Directive({
  selector: "cds-grid",
})
export class CdsGrid extends CarbonElement<CDSGrid> {
  @Input() set align(value: unknown) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set condensed(value: boolean) {
    this.set("condensed", value);
  }
  @Input({ transform: flag }) set fullWidth(value: boolean) {
    this.set("fullWidth", value);
  }
  @Input() set gridContext(value: unknown) {
    this.set("gridContext", value);
  }
  @Input() set gridContextIn(value: unknown) {
    this.set("gridContextIn", value);
  }
  @Input({ transform: flag }) set narrow(value: boolean) {
    this.set("narrow", value);
  }
  @Input({ transform: flag }) set withRowGap(value: boolean) {
    this.set("withRowGap", value);
  }
}

interface CdsColumnDom extends CDSColumn {
  addEventListener: KnownEvents;
}
interface CdsColumnHangDom extends CDSColumnHang {
  addEventListener: KnownEvents;
}
interface CdsGridDom extends CDSGrid {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-column": CdsColumnDom;
    "cds-column-hang": CdsColumnHangDom;
    "cds-grid": CdsGridDom;
  }
}
