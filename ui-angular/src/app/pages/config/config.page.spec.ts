import type { RoutePageStatus } from "../../shell/outlet/route-page";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { waitForSettled } from "../agents/state/testing/page-root";
import { CONFIG_SECTIONS } from "./shell/config-sections";
import { renderConfigPage } from "./shell/testing/config-section-fixture";

beforeEach(() => vi.stubGlobal("localStorage", createStorageMock()));
afterEach(() => vi.unstubAllGlobals());

const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, " ").trim();

it("shows the header and the editor of the page, and follows the route", async () => {
  const { element, navigate, source } = renderConfigPage({
    pageId: "communications",
    address: "?section=messages",
  });
  expect(text(element.querySelector("h1"))).toBe("Communications");
  expect(source()?.status()).toEqual({ kind: "ready" } satisfies RoutePageStatus);
  await waitForSettled(() => expect(text(element)).toContain("Advanced settings"));
  navigate("security");
  expect(text(element.querySelector("h1"))).toBe("Privacy & security");
  await waitForSettled(() => expect(element.querySelector("app-security-section")).not.toBeNull());
  expect(element.querySelector(".learn-more-link")).not.toBeNull();
});

it("loads the code of every section from its own file", async () => {
  for (const load of Object.values(CONFIG_SECTIONS)) {
    expect(await load()).toBeTypeOf("function");
  }
});

it("leaves Memory its own header", () => {
  const { element } = renderConfigPage({ pageId: "memory" });
  expect(element.querySelectorAll("app-settings-page-header").length).toBeLessThanOrEqual(1);
});

it("puts the tool workflows above the form of the tools", async () => {
  const config = { tools: { codeMode: { enabled: false, executor: "quickjs" } } };
  const patchForm = vi.fn();
  const { element } = renderConfigPage({
    pageId: "ai-agents",
    address: "?section=tools",
    context: {
      gateway: {
        snapshot: {
          phase: "connected",
          client: {},
          hello: { auth: { role: "operator", scopes: ["operator.admin"] } },
        },
      },
      runtimeConfig: {
        canSet: true,
        patchForm,
        state: {
          connected: true,
          configSnapshot: { config, runtimeConfig: config, hash: "synthetic" },
          configForm: config,
          configFormOriginal: config,
          configSchema: {
            type: "object",
            properties: {
              tools: { type: "object", properties: { profile: { type: "string" } } },
            },
          },
        },
      },
    },
  });
  const row = await waitForSettled(() => {
    const found = element.querySelector<HTMLElement>('[id="tools.codeMode.enabled"]');
    expect(found).not.toBeNull();
    return found;
  });
  expect(text(element.querySelector('[id="tools.codeMode.executor"]'))).toContain(
    "Choose QuickJS to let invited guests use Code Mode.",
  );
  expect(element.querySelector('[id="tools.toolSearch.enabled"]')).not.toBeNull();
  row?.click();
  expect(patchForm).toHaveBeenCalledExactlyOnceWith(["tools", "codeMode"], {
    enabled: "auto",
    executor: "quickjs",
  });
});
