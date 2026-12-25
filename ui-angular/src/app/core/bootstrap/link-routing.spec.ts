import { patchSettings } from "@ui/app/settings.ts";
import { BROWSER_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { startApp } from "./testing/startup-app";

/** True when the application took the click over from the browser. */
function click(href: string): boolean {
  const anchor = document.createElement("a");
  anchor.href = href;
  document.body.append(anchor);
  let handled = false;
  const observe = (event: Event) => {
    handled = event.defaultPrevented;
    // jsdom cannot navigate.
    event.preventDefault();
  };
  window.addEventListener("click", observe, { once: true });
  anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  anchor.remove();
  return handled;
}

function openedPanels(): string[] {
  const opened: string[] = [];
  const record = (event: Event) => {
    if (event instanceof CustomEvent) {
      opened.push(String(event.detail?.url ?? ""));
    }
  };
  window.addEventListener(BROWSER_PANEL_TOGGLE_EVENT, record);
  onTestFinished(() => window.removeEventListener(BROWSER_PANEL_TOGGLE_EVENT, record));
  return opened;
}

it("opens links in the browser panel only where the reader wants and the shell shows it", async () => {
  const { connect, context, owner } = startApp("/chat", {
    handlers: { "browser.request": () => ({}) },
  });
  const opened = openedPanels();
  await connect();
  await context.navigateAndWait("chat");
  patchSettings({ openLinksInControlUiBrowser: true });
  expect(click("https://example.com/a")).toBe(false);

  owner.setShell({ element: document.body });
  expect(click("https://example.com/b")).toBe(true);
  expect(opened).toEqual(["https://example.com/b"]);
  patchSettings({ openLinksExternally: true });
  expect(click("https://example.com/c")).toBe(false);
  patchSettings({ openLinksExternally: false, openLinksInControlUiBrowser: false });
  expect(click("https://example.com/d")).toBe(false);
  expect(opened).toHaveLength(1);
});

it("opens the page of an MCP app, and nothing after the application ended", async () => {
  const { context, runtime } = startApp("/chat");
  const navigate = vi.spyOn(context, "navigate").mockReturnValue(undefined);
  expect(click("https://chatgpt.com/plugins/demo/app/board")).toBe(true);
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());
  runtime.dispose();
  expect(click("https://chatgpt.com/plugins/demo/app/board")).toBe(false);
});

it("opens links to this application in place", () => {
  const { context, owner } = startApp("/chat");
  const navigate = vi.spyOn(context, "navigate").mockReturnValue(undefined);
  const url = (path: string) => new URL(path, window.location.href);
  expect(owner.navigateAppLink(url("/automations?job=a"))).toBe(true);
  expect(navigate).toHaveBeenCalledExactlyOnceWith("cron", url("/automations?job=a"));
  expect(owner.navigateAppLink(url("/automations#token=secret"))).toBe(false);
  expect(owner.navigateAppLink(new URL("https://example.com/automations"))).toBe(false);
});
