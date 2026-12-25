// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/tile/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSClickableTile from "@carbon/web-components/es/components/tile/clickable-tile.js";
import type CDSExpandableTile from "@carbon/web-components/es/components/tile/expandable-tile.js";
import type CDSRadioTile from "@carbon/web-components/es/components/tile/radio-tile.js";
import type CDSSelectableTile from "@carbon/web-components/es/components/tile/selectable-tile.js";
import type CDSTile from "@carbon/web-components/es/components/tile/tile.js";
import type CDSTileGroup from "@carbon/web-components/es/components/tile/tile-group.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-clickable-tile",
})
export class CdsClickableTile extends CarbonElement<CDSClickableTile> {
  @Input({ transform: flag }) set aiLabel(value: boolean) {
    this.set("aiLabel", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set download(value: string) {
    this.set("download", value);
  }
  @Input({ transform: flag }) set hasRoundedCorners(value: boolean) {
    this.set("hasRoundedCorners", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input() set hreflang(value: string) {
    this.set("hreflang", value);
  }
  @Input({ transform: flag }) set inline(value: boolean) {
    this.set("inline", value);
  }
  @Input() set linkRole(value: string) {
    this.set("linkRole", value);
  }
  @Input() set ping(value: string) {
    this.set("ping", value);
  }
  @Input() set rel(value: string) {
    this.set("rel", value);
  }
  @Input() set size(value: string) {
    this.set("size", value);
  }
  @Input({ transform: flag }) set slug(value: boolean) {
    this.set("slug", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
  @Input() set type(value: string) {
    this.set("type", value);
  }
  @Input({ transform: flag }) set visited(value: boolean) {
    this.set("visited", value);
  }
}

/** Events: cds-expandable-tile-beingtoggled, cds-expandable-tile-toggled. */
@Directive({
  selector: "cds-expandable-tile",
  host: { "(cds-expandable-tile-toggled)": "expandedChange.emit(element.expanded)" },
})
export class CdsExpandableTile extends CarbonElement<CDSExpandableTile> {
  readonly expandedChange = output<boolean>();
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
  @Input({ transform: flag }) set hasRoundedCorners(value: boolean) {
    this.set("hasRoundedCorners", value);
  }
  @Input({ transform: flag }) set withInteractive(value: boolean) {
    this.set("withInteractive", value);
  }
}

/** Events: cds-radio-tile-selected, cds-selectable-tile-changed. */
@Directive({
  selector: "cds-radio-tile",
})
export class CdsRadioTile extends CarbonElement<CDSRadioTile> {
  @Input() set checkmarkLabel(value: string) {
    this.set("checkmarkLabel", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set hasRoundedCorners(value: boolean) {
    this.set("hasRoundedCorners", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
}

/** Events: cds-selectable-tile-changed. */
@Directive({
  selector: "cds-selectable-tile",
  host: { "(cds-selectable-tile-changed)": "selectedChange.emit(element.selected)" },
})
export class CdsSelectableTile extends CarbonElement<CDSSelectableTile> {
  readonly selectedChange = output<boolean>();
  @Input() set checkmarkLabel(value: string) {
    this.set("checkmarkLabel", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set hasRoundedCorners(value: boolean) {
    this.set("hasRoundedCorners", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
}

@Directive({
  selector: "cds-tile",
})
export class CdsTile extends CarbonElement<CDSTile> {
  @Input({ transform: flag }) set hasRoundedCorners(value: boolean) {
    this.set("hasRoundedCorners", value);
  }
}

/** Events: cds-current-radio-tile-selection, cds-current-selectable-tile-selections. */
@Directive({
  selector: "cds-tile-group",
})
export class CdsTileGroup extends CarbonElement<CDSTileGroup> {
  @Input() set currentRadioSelection(value: unknown) {
    this.set("currentRadioSelection", value);
  }
  @Input() set currentSelections(value: unknown) {
    this.set("currentSelections", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set fieldsetClassName(value: unknown) {
    this.set("fieldsetClassName", value);
  }
  @Input() set radioTiles(value: unknown) {
    this.set("radioTiles", value);
  }
  @Input() set selectableTiles(value: unknown) {
    this.set("selectableTiles", value);
  }
}

interface CdsClickableTileDom extends CDSClickableTile {
  addEventListener: KnownEvents;
}
interface CdsExpandableTileDom extends CDSExpandableTile {
  addEventListener: KnownEvents;
}
interface CdsRadioTileDom extends CDSRadioTile {
  addEventListener: KnownEvents;
}
interface CdsSelectableTileDom extends CDSSelectableTile {
  addEventListener: KnownEvents;
}
interface CdsTileDom extends CDSTile {
  addEventListener: KnownEvents;
}
interface CdsTileGroupDom extends CDSTileGroup {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-clickable-tile": CdsClickableTileDom;
    "cds-expandable-tile": CdsExpandableTileDom;
    "cds-radio-tile": CdsRadioTileDom;
    "cds-selectable-tile": CdsSelectableTileDom;
    "cds-tile": CdsTileDom;
    "cds-tile-group": CdsTileGroupDom;
  }
  interface HTMLElementEventMap {
    "cds-current-radio-tile-selection": CustomEvent<unknown>;
    "cds-current-selectable-tile-selections": CustomEvent<unknown>;
    "cds-expandable-tile-beingtoggled": CustomEvent<{ expanded: boolean }>;
    "cds-expandable-tile-toggled": CustomEvent<{ expanded: boolean }>;
    "cds-radio-tile-selected": CustomEvent<unknown>;
    "cds-selectable-tile-changed": CustomEvent<{ selected: boolean }>;
  }
}
