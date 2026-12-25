/** For nodes that come from code: they lay out as if they stood in its place. */
export function layoutlessContainer(tag: "div" | "span" = "div"): HTMLElement {
  const container = document.createElement(tag);
  container.style.display = "contents";
  return container;
}
