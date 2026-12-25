/**
 * Test support only: the few queries of @testing-library/dom that the browser tests of ui/src use.
 * The package is not installed here.
 */

const IMPLICIT: Readonly<Record<string, string>> = {
  alert: '[role="alert"]',
  button: 'button:not([role]), [role="button"]',
  status: '[role="status"], output',
  textbox: 'textarea, input[type="text"], input:not([type])',
};

type Name = string | RegExp;

const normalize = (text: string) => text.replace(/\s+/gu, " ").trim();
const matches = (text: string, wanted: Name) =>
  typeof wanted === "string" ? text === wanted : wanted.test(text);

function accessible(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const { display, visibility } = getComputedStyle(node);
    if (
      node.getAttribute("aria-hidden") === "true" ||
      node.hasAttribute("hidden") ||
      display === "none" ||
      (node === element && visibility === "hidden")
    ) {
      return false;
    }
  }
  return true;
}

/** The content names a button. Other roles have a name only when their author gives them one. */
function nameOf(element: Element, role: string): string {
  const label = element.getAttribute("aria-label");
  if (label !== null) {
    return normalize(label);
  }
  return role === "button" ? normalize(element.textContent) : "";
}

function only<T>(found: readonly T[], what: string): T | null {
  if (found.length > 1) {
    throw new Error(`Found ${found.length} elements for ${what}`);
  }
  return found[0] ?? null;
}

function present<T>(found: T | null, what: string): T {
  if (found === null) {
    throw new Error(`Found no element for ${what}`);
  }
  return found;
}

export function getQueriesForElement(container: HTMLElement) {
  const queryByRole = (role: string, options: { name?: Name } = {}): HTMLElement | null => {
    const { name } = options;
    const found = [...container.querySelectorAll<HTMLElement>(IMPLICIT[role] ?? `[role="${role}"]`)]
      .filter((element) => accessible(element))
      .filter((element) => name === undefined || matches(nameOf(element, role), name));
    return only(found, `the role ${role} ${String(name ?? "")}`);
  };
  const queryByText = (text: Name): HTMLElement | null => {
    const found = [...container.querySelectorAll<HTMLElement>("*")].filter((element) => {
      const own = [...element.childNodes].filter((node) => node instanceof Text);
      return own.length > 0 && matches(normalize(own.map((node) => node.data).join("")), text);
    });
    return only(found, `the text ${String(text)}`);
  };
  return {
    queryByRole,
    queryByText,
    getByRole: (role: string, options?: { name?: Name }) =>
      present(queryByRole(role, options), `the role ${role} ${String(options?.name ?? "")}`),
    getByText: (text: Name) => present(queryByText(text), `the text ${String(text)}`),
  };
}
