import { DestroyRef } from "@angular/core";
import { createPageInjector } from "../../core/adapters/testing/gateway-fixture";
import { connectRootDocument } from "./root-document";

const EMBED = "__OPENCLAW_NATIVE_EMBED__";

afterEach(() => {
  Reflect.deleteProperty(window, EMBED);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function connect() {
  const component = createPageInjector();
  const host = document.createElement("div");
  connectRootDocument(host, component.get(DestroyRef), component);
  return { component, host };
}

it("follows the keyboard until the root component is destroyed", () => {
  vi.stubGlobal(
    "visualViewport",
    Object.assign(new EventTarget(), { height: 300, offsetTop: 0, scale: 1 }),
  );
  document.body.appendChild(document.createElement("input")).focus();
  const { style } = document.documentElement;
  const { component } = connect();
  expect(style.getPropertyValue("--shell-viewport-height")).toBe("300px");
  component.destroy();
  expect(style.getPropertyValue("--shell-viewport-height")).toBe("");
});

it("announces itself and marks the window of a native app", () => {
  const rendered = vi.fn();
  window.addEventListener("openclaw-control-ui-rendered", rendered, { once: true });
  const { classList } = document.documentElement;
  Reflect.set(window, EMBED, {
    platform: "macos",
    formFactor: "desktop",
    surface: "conversation",
  });
  expect(connect().host.hasAttribute("data-native-titlebar")).toBe(true);
  expect(classList.contains("openclaw-native-embed")).toBe(true);
  expect(rendered).toHaveBeenCalledOnce();
  Reflect.set(window, EMBED, { platform: "ios", formFactor: "phone" });
  expect(connect().host.hasAttribute("data-native-titlebar")).toBe(false);
  Reflect.deleteProperty(window, EMBED);
  connect();
  expect(classList.contains("openclaw-native-embed")).toBe(false);
});
