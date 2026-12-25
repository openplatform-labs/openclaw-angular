import { expect } from "vitest";
import { waitFor } from "../../cards/testing/settle";

const TAGS: Readonly<Record<string, string>> = {
  button: "button",
  link: "a[href]",
  heading: "h1, h2, h3, h4, h5, h6",
  listitem: "li",
};

const nameOf = (element: Element): string =>
  (element.getAttribute("aria-label") ?? element.textContent ?? "").replace(/\s+/gu, " ").trim();

/** The elements with a role, by the native tag or the attribute. */
export function allByRole(root: ParentNode, role: string, name?: string | RegExp): HTMLElement[] {
  const tags = TAGS[role];
  const selector = `[role="${role}"]${tags ? `, ${tags}` : ""}`;
  return [...root.querySelectorAll<HTMLElement>(selector)].filter((element) => {
    const native = element.getAttribute("role");
    return (
      (native === null || native === role) &&
      (name === undefined ||
        (typeof name === "string" ? nameOf(element) === name : name.test(nameOf(element))))
    );
  });
}

export function byRole(root: ParentNode, role: string, name?: string | RegExp): HTMLElement {
  const found = allByRole(root, role, name);
  expect(found, `${role} ${String(name ?? "")}`).toHaveLength(1);
  return found[0]!;
}

/** Waits until `read` returns something without a failed expectation. */
export async function waitForValue<T>(read: () => T): Promise<T> {
  let value: T | undefined;
  await waitFor(() => {
    value = read();
  });
  return value as T;
}
