import { Directive, ElementRef, effect, inject, input } from "@angular/core";
import type { IconData, IconNode } from "@ui/components/icon-data-types.ts";

type Attributes = Readonly<Record<string, string | number | undefined>>;

type CarbonIconNode = {
  readonly elem: string;
  readonly attrs: Attributes;
  readonly content?: readonly CarbonIconNode[];
};

/** The default export of "@carbon/icons/es/<name>/<size>.js". */
export type CarbonIcon = CarbonIconNode & { readonly name: string; readonly size: number };

type Shape = readonly [tag: string, attributes: Attributes, children: readonly Shape[]];

const fromCarbon = ({ elem, attrs, content = [] }: CarbonIconNode): Shape => [
  elem,
  attrs,
  content.map(fromCarbon),
];
const fromOriginal = ([tag, attributes, children = []]: IconNode): Shape => [
  tag,
  attributes,
  children.map(fromOriginal),
];

const SVG = "http://www.w3.org/2000/svg";
let instances = 0;

/**
 * Draws an icon of @carbon/icons or of the original set into an `<svg>`:
 *
 *     <svg [appIcon]="add"></svg>
 *     <svg [appIcon]="icons.pencil" iconLabel="Edited"></svg>
 *
 * Without a label the icon is decoration and hidden from assistive technology. Attributes and
 * classes in the template win over those of the icon. The shapes come from code, never from data
 * that a user or the gateway supplies, and no HTML is parsed.
 */
@Directive({
  selector: "svg[appIcon]",
  host: {
    "[attr.aria-hidden]": 'iconLabel() ? null : "true"',
    "[attr.aria-label]": "iconLabel() || null",
    "[attr.role]": 'iconLabel() ? "img" : null',
    focusable: "false",
  },
})
export class IconDirective {
  readonly appIcon = input.required<CarbonIcon | IconData>();
  readonly iconLabel = input("");

  constructor() {
    const svg = inject<ElementRef<SVGSVGElement>>(ElementRef).nativeElement;
    const authored = new Set(svg.getAttributeNames());
    const scope = `icon-${(instances += 1)}`;
    let applied: string[] = [];
    let classes: string[] = [];

    const create = ([tag, attributes, children]: Shape): SVGElement => {
      const element = document.createElementNS(SVG, tag) as SVGElement;
      for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, scoped(name, String(value), scope));
      }
      element.append(...children.map(create));
      return element;
    };

    effect(() => {
      const icon = this.appIcon();
      const root: Shape =
        "elem" in icon
          ? fromCarbon(icon)
          : ["svg", icon.attributes, icon.children.map(fromOriginal)];
      const [, attributes, shapes] = root;
      applied.forEach((name) => svg.removeAttribute(name));
      applied = Object.keys(attributes).filter(
        (name) => name !== "class" && name !== "xmlns" && !authored.has(name),
      );
      applied.forEach((name) => svg.setAttribute(name, String(attributes[name])));
      svg.classList.remove(...classes);
      classes = String(attributes["class"] ?? "")
        .split(" ")
        .filter(Boolean);
      svg.classList.add(...classes);
      // Carbon's styles fill what is in a button's icon slot. An outline must stay one.
      svg.style.setProperty("fill", svg.slot && attributes["fill"] === "none" ? "none" : null);
      svg.replaceChildren(...shapes.map(create));
    });
  }
}

// Two copies of an icon on one page must not share a mask or a gradient.
function scoped(name: string, value: string, scope: string): string {
  return name === "id"
    ? `${value}-${scope}`
    : value.replace(/^url\(#(.+)\)$/u, `url(#$1-${scope})`);
}
