/** Test support only: finds elements as their readers do. */
type Role = "alert" | "button" | "checkbox" | "img" | "link" | "listitem" | "menuitem" | "status";

const SELECTORS: Readonly<Record<Role, string>> = {
  alert: '[role="alert"]',
  button: 'button:not([role]), [role="button"]',
  checkbox: 'input[type="checkbox"], [role="checkbox"]',
  img: '[role="img"]',
  link: "a[href]",
  listitem: 'li, [role="listitem"]',
  menuitem: '[role="menuitem"]',
  status: '[role="status"]',
};

const isShown = (element: Element) => !element.closest('[hidden], [aria-hidden="true"], [inert]');

function spoken(node: Node): string {
  if (!(node instanceof Element)) {
    return node.nodeType === Node.TEXT_NODE ? (node.textContent ?? "") : "";
  }
  return node.matches('[hidden], [aria-hidden="true"]')
    ? ""
    : (node.getAttribute("aria-label") ?? Array.from(node.childNodes, spoken).join(" "));
}

/** The component of an element, to read inputs that it does not draw. */
export function componentOf<T>(element: Element): T {
  const { ng } = globalThis as unknown as { ng: { getComponent(target: Element): T | null } };
  const component = ng.getComponent(element);
  if (!component) {
    throw new Error(`<${element.localName}> is no component`);
  }
  return component;
}

/** The text of an element with single spaces. */
export const words = (element: Element | null | undefined) => compact(element?.textContent ?? "");

const compact = (text: string) => text.replaceAll(/\s+/gu, " ").trim();

const matches = (text: string, wanted: string | RegExp) =>
  typeof wanted === "string" ? text === wanted : wanted.test(text);

export function screen(root: ParentNode = document) {
  const all = (role: Role, name?: string | RegExp) =>
    [...root.querySelectorAll<HTMLElement>(SELECTORS[role])].filter(
      (element) =>
        isShown(element) && (name === undefined || matches(compact(spoken(element)), name)),
    );
  const get = (role: Role, name?: string | RegExp) => {
    const found = all(role, name);
    const [element] = found;
    if (!element || found.length > 1) {
      const names = all(role).map((item) => compact(spoken(item)));
      throw new Error(
        `${found.length} of role ${role} named ${String(name)} among ${JSON.stringify(names)}`,
      );
    }
    return element;
  };
  return {
    all,
    get,
    query: (role: Role, name?: string | RegExp) => all(role, name)[0] ?? null,
    button: (name: string | RegExp) => get("button", name) as HTMLButtonElement,
    link: (name: string | RegExp) => get("link", name) as HTMLAnchorElement,
    /** How many elements have just this text. */
    texts: (text: string) =>
      [...root.querySelectorAll("*")].filter(
        (element) =>
          compact(
            Array.from(element.childNodes, (node) =>
              node.nodeType === Node.TEXT_NODE ? node.textContent : "",
            ).join(""),
          ) === text,
      ).length,
  };
}
