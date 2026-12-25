import { waitForSettled } from "../../agents/state/testing/page-root";
import type { ConfigPageProps } from "./config-props";
import { SessionSources } from "./session-sources";
import { button, renderAppearancePart, required } from "./testing/appearance-fixture";

const installed = (...ids: string[]) => ({
  pending: false,
  value: new Set(ids),
  error: undefined,
});
const SOURCE = "appearance.sessionSources.codex";

/** The part of a schema that the plugin "codex" brings along. */
function codexSchema(enabled: object = { type: "boolean", default: true }) {
  const object = (properties: object) => ({ type: "object", properties });
  const config = object({ sessionCatalog: object({ enabled }) });
  return object({ plugins: object({ entries: object({ codex: object({ config }) }) }) });
}
const codexConfig = (enabled: boolean) => ({
  plugins: { entries: { codex: { config: { sessionCatalog: { enabled } } } } },
});
const toggle = (row: HTMLElement) =>
  required<HTMLElementTagNameMap["cds-toggle"]>(row, "cds-toggle");

it("offers a switch for each installed source and writes its setting", () => {
  const { element, props, row } = renderAppearancePart(SessionSources, {
    schema: codexSchema(),
    sessionSourcePlugins: installed("codex", "unrelated"),
  });
  expect(element.querySelectorAll(".settings-row")).toHaveLength(1);
  expect(row(SOURCE).textContent).toContain("Show Codex sessions");
  expect(toggle(row(SOURCE)).toggled).toBe(true);
  row(SOURCE).click();
  expect(props().onFormPatch).toHaveBeenCalledExactlyOnceWith(
    ["plugins", "entries", "codex", "config", "sessionCatalog", "enabled"],
    false,
  );
  expect(button(element, "Manage plugins").getAttribute("href")).toBe("/plugins");
});

it("shows what is stored rather than the default of the schema", () => {
  const { row } = renderAppearancePart(SessionSources, {
    schema: codexSchema(),
    formValue: codexConfig(false),
    sessionSourcePlugins: installed("codex"),
  });
  expect(toggle(row(SOURCE)).toggled).toBe(false);
});

it.each([
  ["offline", { connected: false }],
  ["without the permission", { mutationAllowed: false }],
  ["during another save", { saving: true }],
  ["with a raw draft", { rawDraftPending: true }],
] satisfies [string, Partial<ConfigPageProps>][])("refuses changes %s", (_name, state) => {
  const { row } = renderAppearancePart(SessionSources, {
    schema: codexSchema(),
    sessionSourcePlugins: installed("codex"),
    ...state,
  });
  expect(toggle(row(SOURCE)).disabled).toBe(true);
});

it("has no switch for a source without schema and value, and offers to load the schema again", async () => {
  const { element, props } = renderAppearancePart(SessionSources, {
    schema: null,
    schemaRead: Promise.resolve({ ok: false, error: "Synthetic schema failure" } as const),
    sessionSourcePlugins: installed("codex"),
  });
  expect(element.querySelector("cds-toggle")).toBeNull();
  expect(element.textContent).toContain("Couldn’t load session sources.");
  const alert = await waitForSettled(() => required(element, "app-inline-alert"));
  expect(alert.textContent).toContain("Synthetic schema failure");
  button(alert, "Retry").click();
  expect(props().onRetrySchema).toHaveBeenCalledOnce();
});

it("says that there are no sources, that they load, or that they cannot be shown", () => {
  const { element, update } = renderAppearancePart(SessionSources);
  expect(element.textContent).toContain("No session source plugins yet.");
  update({ sessionSourcePlugins: { pending: true, value: null, error: undefined } });
  expect(element.querySelector("app-settings-skeleton")).not.toBeNull();
  update({ sessionSourcePlugins: { pending: false, value: null, error: new Error("Offline") } });
  expect(element.textContent).toContain("Couldn’t load session sources. Reconnect or reload");
});

it("tells a person without access why nothing is here", () => {
  const { element } = renderAppearancePart(SessionSources, {
    configReadAccess: "denied",
    appearanceDataRequested: false,
  });
  expect(element.textContent).not.toContain("Manage plugins");
  expect(required(element, "app-settings-empty").textContent?.trim()).not.toBe("");
});
