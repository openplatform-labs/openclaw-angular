import { dismissSelectionOutside } from "./selection-dismissal";

function setup(selected = ["a"]) {
  document.body.innerHTML = `
    <aside>
      <a id="a" data-session-key="a"><b id="inside">A</b></a>
      <a id="b" data-session-key="b" data-session-select>B</a>
      <p id="gap"></p>
      <div role="menu" id="menu"></div>
    </aside>
    <main id="page"></main>`;
  const keys = new Set(selected);
  const clear = vi.fn(() => keys.clear());
  const host = document.querySelector("aside");
  if (!host) {
    throw new Error("The host is missing.");
  }
  const stop = dismissSelectionOutside(host, { selectedKeys: () => keys, clear });
  onTestFinished(() => {
    stop();
    document.body.replaceChildren();
  });
  const click = (id: string, init: MouseEventInit = {}, type = "click") =>
    document
      .getElementById(id)
      ?.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, ...init }));
  return { clear, click, stop };
}

const key = (init: KeyboardEventInit) =>
  document.dispatchEvent(new KeyboardEvent("keydown", { cancelable: true, ...init }));

it("keeps the selection for its own rows, menus and an extending click", () => {
  const { clear, click } = setup();
  click("inside");
  click("inside", {}, "contextmenu");
  click("menu");
  click("b", { shiftKey: true });
  click("b", { altKey: true });
  expect(clear).not.toHaveBeenCalled();
});

it.each([
  ["another row", "b", {}, "click"],
  ["the context menu of another row", "b", { shiftKey: true }, "contextmenu"],
  ["free space", "gap", {}, "click"],
  ["the page", "page", { shiftKey: true }, "click"],
] as const)("clears it on %s", (_label, id, init, type) => {
  const { clear, click } = setup();
  click(id, init, type);
  expect(clear).toHaveBeenCalledOnce();
});

it("clears it on Escape unless something else used the key", () => {
  const { clear } = setup();
  const used = (event: Event) => event.preventDefault();
  document.addEventListener("keydown", used, { capture: true, once: true });
  key({ key: "Escape" });
  key({ key: "Escape", isComposing: true });
  key({ key: "a" });
  expect(clear).not.toHaveBeenCalled();
  key({ key: "Escape" });
  expect(clear).toHaveBeenCalledOnce();
  key({ key: "Escape" });
  expect(clear).toHaveBeenCalledOnce();
});

it("stops listening", () => {
  const { clear, click, stop } = setup();
  stop();
  click("page");
  key({ key: "Escape" });
  expect(clear).not.toHaveBeenCalled();
});
