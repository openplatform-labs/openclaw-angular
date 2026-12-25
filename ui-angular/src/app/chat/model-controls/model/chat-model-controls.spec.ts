import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { createSessionsListResult } from "@ui/test-helpers/chat-model.ts";
import { expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountView } from "../testing/picker-page";
import { ChatModelControls } from "./chat-model-controls";
import type { ModelControlsOptions } from "./model-controls";
import { createPickerContext } from "./testing/model-picker-page";

prepareJsdomForPopovers();

const MODEL = "[data-chat-model-select]";
const EFFORT = "[data-chat-thinking-select]";

async function mountControls(overrides: Partial<ModelControlsOptions> = {}, showEffort = true) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: createPickerContext().context }],
  });
  const sessions = createSessionsListResult({ model: "primary", modelProvider: "example" });
  const session: GatewaySessionRow = {
    key: "main",
    kind: "direct",
    updatedAt: 0,
    ...sessions.sessions[0],
    thinkingLevel: "high",
    thinkingLevels: [
      { id: "low", label: "Low" },
      { id: "high", label: "High" },
    ],
  };
  const props: ModelControlsOptions = {
    activeRunId: null,
    connected: true,
    gatewayAvailable: true,
    loading: false,
    modelSwitching: false,
    modelCatalogState: { hasSnapshot: true, status: "ready" },
    sending: false,
    stream: null,
    sessionKey: "main",
    modelCatalog: [{ id: "primary", name: "Primary", provider: "example" }],
    selectedSession: session,
    thinkingSession: session,
    sessionsResult: sessions,
    onModelSelect: vi.fn(async () => true),
    onThinkingSelect: vi.fn(async () => true),
    onFastModeSelect: vi.fn(async () => true),
    ...overrides,
  };
  return { props, view: await mountView(ChatModelControls, { props, showEffort }) };
}

it("shows the model with its effort, or the model alone", async () => {
  const { view } = await mountControls();
  expect(view.get(MODEL).textContent).toContain("Primary");
  expect(view.get(EFFORT).textContent).toContain("High");
  expect(view.root.hasAttribute("data-model-pending")).toBe(false);

  await view.update({ showEffort: false });
  expect(view.find(EFFORT)).toBeNull();
  expect(view.get(MODEL).textContent).toContain("Primary");
});

it("keeps the space of the model until it is known", async () => {
  const { props, view } = await mountControls({
    initialDefaultsPending: true,
    modelCatalog: [],
    modelCatalogState: { hasSnapshot: false, status: "loading" },
    selectedSession: undefined,
    thinkingSession: undefined,
    sessionsResult: null,
  });
  expect(view.root.dataset["modelPending"]).toBe("true");

  const known = createSessionsListResult({ model: "primary", modelProvider: "example" });
  const session: GatewaySessionRow = {
    key: "main",
    kind: "direct",
    updatedAt: 0,
    ...known.sessions[0],
  };
  await view.update({
    props: {
      ...props,
      initialDefaultsPending: false,
      modelCatalog: [{ id: "primary", name: "Primary", provider: "example" }],
      modelCatalogState: { hasSnapshot: true, status: "ready" },
      selectedSession: session,
      thinkingSession: session,
      sessionsResult: known,
    },
  });
  expect(view.root.hasAttribute("data-model-pending")).toBe(false);
});
