import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, vi } from "vitest";

/** Draws what changed, once. Also works while the test controls the time. */
export function flush(): void {
  TestBed.inject(ApplicationRef).tick();
}

/** Waits for code that loads on request, too. */
export async function settle(): Promise<void> {
  for (let round = 0; round < 3; round += 1) {
    flush();
    await vi.dynamicImportSettled();
    await new Promise((resolve) => setTimeout(resolve));
  }
  flush();
}

export async function waitFor(check: () => void): Promise<void> {
  await vi.waitFor(() => {
    flush();
    check();
  });
}

export function button(root: ParentNode, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll("button")].find(
    (item) => item.getAttribute("aria-label") === label || item.textContent?.trim() === label,
  );
  expect(found, label).toBeDefined();
  return found as HTMLButtonElement;
}

/** What a screen reader says for an element, without the white space between its parts. */
export function spokenText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\s+/gu, "");
  }
  if (!(node instanceof Element) || node.ariaHidden === "true" || node.hasAttribute("hidden")) {
    return "";
  }
  const label = node.getAttribute("aria-label");
  return label === null
    ? Array.from(node.childNodes, spokenText).join("")
    : label.replace(/\s+/gu, "");
}
