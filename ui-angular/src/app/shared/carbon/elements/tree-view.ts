// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/tree-view/index.js";
import { Directive, Input } from "@angular/core";
import type CDSTreeNode from "@carbon/web-components/es/components/tree-view/tree-node.js";
import type CDSTreeView from "@carbon/web-components/es/components/tree-view/tree-view.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-tree-node-selected, cds-tree-node-toggled. */
@Directive({
  selector: "cds-tree-node",
})
export class CdsTreeNode extends CarbonElement<CDSTreeNode> {
  @Input({ transform: flag }) set active(value: boolean) {
    this.set("active", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input({ transform: flag }) set isExpanded(value: boolean) {
    this.set("isExpanded", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set onClick(value: unknown) {
    this.set("onClick", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
}

@Directive({
  selector: "cds-tree-view",
})
export class CdsTreeView extends CarbonElement<CDSTreeView> {
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set size(value: "sm" | "xs") {
    this.set("size", value);
  }
}

interface CdsTreeNodeDom extends CDSTreeNode {
  addEventListener: KnownEvents;
}
interface CdsTreeViewDom extends CDSTreeView {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-tree-node": CdsTreeNodeDom;
    "cds-tree-view": CdsTreeViewDom;
  }
  interface HTMLElementEventMap {
    "cds-tree-node-selected": CustomEvent<unknown>;
    "cds-tree-node-toggled": CustomEvent<unknown>;
  }
}
