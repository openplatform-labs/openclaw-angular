import { registryFor } from "@ui/components/overlay-registry.ts";

/** Closes the menus in a part of the page that is about to change or to leave. */
export function closeMenusWithin(root: Pick<Node, "contains"> & { ownerDocument: Document }): void {
  for (const overlay of registryFor(root.ownerDocument).members.keys()) {
    const { surface, trigger } = overlay;
    if (
      overlay.open &&
      surface.getAttribute("role") === "menu" &&
      (root.contains(surface) || (trigger && root.contains(trigger)))
    ) {
      overlay.request(false);
    }
  }
}
