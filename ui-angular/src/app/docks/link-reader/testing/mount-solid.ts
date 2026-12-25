import { onTestFinished } from "vitest";

/**
 * Test support only: takes the place of ui/src/test-helpers/mount-solid.ts for tests that hand it
 * elements. It cannot draw Solid components.
 */
export function mountSolid(ui: () => Node | readonly Node[]) {
  const container = document.body.appendChild(document.createElement("div"));
  const unmount = () => {
    container.replaceChildren();
    container.remove();
  };
  container.append(...[ui()].flat());
  onTestFinished(unmount);
  return { container, baseElement: document.body, unmount };
}
