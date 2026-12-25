import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { brandIconData, type BrandIconName } from "@ui/components/icon-data-brand.ts";
import { keyboardIconData, type KeyboardIconSymbol } from "@ui/components/icon-data-tools.ts";
import { strokeIconData, type IconData, type IconNode } from "@ui/components/icon-data-types.ts";
import { filledIconNames, iconData, type IconName } from "@ui/components/icon-data.ts";

export type { BrandIconName, IconName, KeyboardIconSymbol };
export type { CarbonIcon } from "../carbon/icon.directive";
export type { IconData };

/** Looks an original icon up by a name that arrives as data. Draw it with `svg[appIcon]`. */
export function iconFor(name: IconName, options?: { filled?: boolean }): IconData {
  return iconData[(options?.filled && filledIconNames[name]) || name];
}

export function brandIcon(name: BrandIconName): IconData {
  return brandIconData[name];
}

const keyboardIcons = new Map<KeyboardIconSymbol, IconData>();
export function keyboardIcon(symbol: KeyboardIconSymbol): IconData {
  let icon = keyboardIcons.get(symbol);
  if (!icon) {
    icon = strokeIconData(keyboardIconData[symbol]);
    keyboardIcons.set(symbol, icon);
  }
  return icon;
}

const masks = new Map<string, string>();
/** The icon as a CSS `mask-image`, for long lists where one element for each icon is enough. */
export function iconMask(name: IconName, stroke = 2): string {
  const key = `${name}:${stroke}`;
  let mask = masks.get(key);
  if (!mask) {
    const attributes = (values: IconData["attributes"]) =>
      Object.entries(values)
        .map(([attribute, value]) => ` ${attribute}="${value}"`)
        .join("");
    const node = ([tag, values, children]: IconNode): string =>
      `<${tag}${attributes(values)}>${children?.map(node).join("") ?? ""}</${tag}>`;
    const data = iconData[name];
    const root = attributes({ ...data.attributes, stroke: "black", "stroke-width": stroke });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"${root}>${data.children.map(node).join("")}</svg>`;
    mask = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    masks.set(key, mask);
  }
  return mask;
}

/** `<i [appMaskIcon]="'pin'" [size]="14"></i>`: decoration in the colour of the text around it. */
@Component({
  selector: "i[appMaskIcon]",
  template: "",
  host: {
    "aria-hidden": "true",
    "[style.width.px]": "size()",
    "[style.height.px]": "size()",
    "[style.mask-image]": "mask()",
  },
  styles: `
    :host {
      display: inline-block;
      flex: none;
      background: currentColor;
      mask: center / contain no-repeat;
    }

    @media (forced-colors: active) {
      :host {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MaskIcon {
  readonly appMaskIcon = input.required<IconName>();
  readonly size = input(12);
  readonly stroke = input(2);
  protected readonly mask = computed(() => iconMask(this.appMaskIcon(), this.stroke()));
}
