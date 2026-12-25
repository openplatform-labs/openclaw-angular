/** A shape as [tag, attributes, children], or a text. generate-artwork.mjs writes them. */
export type ArtNode =
  | string
  | readonly [
      tag: string,
      attributes: Readonly<Record<string, string>>,
      children?: readonly ArtNode[],
    ];

export type Art = readonly ArtNode[];

const SVG = "http://www.w3.org/2000/svg";
const XML = "http://www.w3.org/XML/1998/namespace";

export function drawShape(tag: string, attributes: Readonly<Record<string, string>>): SVGElement {
  const element = document.createElementNS(SVG, tag) as SVGElement;
  for (const [name, value] of Object.entries(attributes)) {
    if (name === "style") {
      element.style.cssText = value;
    } else {
      element.setAttributeNS(name.startsWith("xml:") ? XML : null, name, value);
    }
  }
  return element;
}

/** New nodes for the art. */
export function drawArt(art: Art): (SVGElement | Text)[] {
  return art.map((node) => {
    if (typeof node === "string") {
      return document.createTextNode(node);
    }
    const [tag, attributes, children = []] = node;
    const element = drawShape(tag, attributes);
    element.append(...drawArt(children));
    return element;
  });
}
