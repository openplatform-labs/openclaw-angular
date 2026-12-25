import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import { connectNativeHost } from "./connect-native-host";

const EMBED = "__OPENCLAW_NATIVE_EMBED__";

afterEach(() => Reflect.deleteProperty(window, EMBED));

const connect = () => connectNativeHost(TestBed.inject(EnvironmentInjector));
const embedStyles = () =>
  [...document.head.querySelectorAll("style")].filter((style) =>
    style.textContent.includes(".shell--embed"),
  );

it("adds the look of an embedded page only inside a native app", async () => {
  connect();
  // Long enough for the import that a wrong decision would start.
  await vi.dynamicImportSettled();
  expect(embedStyles()).toHaveLength(0);

  Reflect.set(window, EMBED, { platform: "ios", formFactor: "phone" });
  connect();
  await vi.waitFor(() => expect(embedStyles()).toHaveLength(1));
});
