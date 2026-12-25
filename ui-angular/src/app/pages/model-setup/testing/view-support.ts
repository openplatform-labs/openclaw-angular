import {
  ApplicationRef,
  type ComponentRef,
  createComponent,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SystemAgentSetupDetectResult } from "@ui/api/types.ts";
import { vi } from "vitest";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { ModelSetupView } from "../view/model-setup-view";

/**
 * Test support only: substitute for ui/src/pages/model-setup/test-helpers/view.test-support.tsx,
 * with the same models. Call `disposeViews()` after each test.
 */
const provider = (id: string, label: string) => ({ id, brandId: id, label });

const ollama = {
  ...provider("ollama", "Ollama"),
  icon: "https://cdn.simpleicons.org/ollama",
  website: "https://ollama.com/download",
};

export const detected: SystemAgentSetupDetectResult = {
  candidates: [
    {
      kind: "codex-cli",
      brandId: "openai",
      label: "Codex CLI",
      detail: "Signed in locally",
      modelRef: "openai/gpt-5",
      recommended: true,
      credentials: true,
    },
  ],
  manualProviders: [
    {
      ...provider("gemini-api-key", "Google AI Studio API key"),
      brandId: "google",
      groupLabel: "Google",
      hint: "Supported API-key access from aistudio.google.com/apikey",
    },
    provider("openai", "OpenAI"),
  ],
  authOptions: [
    { id: "openai-oauth", label: "OpenAI", kind: "oauth", featured: true },
    { id: "other-device", label: "Other provider", kind: "device-code", featured: false },
  ],
  prepareOptions: (
    [
      ["ollama", "Ollama", "Choose connection"],
      ["lmstudio", "LM Studio", "Connect server"],
      ["llama-cpp", "llama.cpp", "Set up model"],
    ] as const
  ).map(([id, label, actionLabel]) => ({
    ...provider(id, label),
    actionLabel,
    hint: "Local model",
  })),
  recommendedInstalls: [{ ...ollama, hint: "Run open models locally" }],
  workspace: "/tmp/workspace",
  setupComplete: false,
};

export function props(overrides: Partial<ModelSetupModel> = {}): ModelSetupModel {
  return {
    firstRun: false,
    embedded: false,
    discoveryOpen: true,
    resultsBelow: false,
    agentLabel: "",
    credentialChoices: [],
    canAdmin: true,
    gatewayTooOld: false,
    canVerify: true,
    canPrepare: true,
    page: { phase: "ready", result: detected },
    detecting: false,
    searchError: null,
    activation: { phase: "idle" },
    verify: { phase: "idle" },
    activationUnresolved: false,
    actionsDisabled: false,
    refreshWarning: null,
    iconUrls: {},
    manualProviderId: "openai",
    manualApiKey: "",
    manualError: null,
    moreSignInOpen: false,
    wizard: { phase: "idle" },
    wizardMode: "auth",
    wizardValue: undefined,
    wizardBusy: false,
    cancellationNotice: null,
    onDetect: vi.fn(),
    onVerify: vi.fn(),
    onUseCurrentModel: undefined,
    onActivateCandidate: vi.fn(),
    onStartAuth: vi.fn(),
    onStartPrepare: vi.fn(),
    onManualProviderChange: vi.fn(),
    onManualApiKeyChange: vi.fn(),
    onManualConnect: vi.fn(),
    onMoreSignInToggle: vi.fn(),
    onIconError: vi.fn(),
    onOpenChat: vi.fn(),
    onOpenSetupAssistant: vi.fn(),
    onSuccessClose: vi.fn(),
    onClose: vi.fn(),
    onDiscoveryShown: vi.fn(),
    onWizardValueChange: vi.fn(),
    onWizardAnswer: vi.fn(),
    onWizardCancel: vi.fn(),
    onWizardClose: vi.fn(),
    ...overrides,
  };
}

const views = new Map<HTMLElement, ComponentRef<ModelSetupView>>();

export function renderSetup(view: ModelSetupModel, container: HTMLElement): void {
  let component = views.get(container);
  if (!component) {
    component = createComponent(ModelSetupView, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
      hostElement: container.appendChild(document.createElement("app-model-setup-view")),
    });
    views.set(container, component);
    component.setInput("view", { ...view });
    TestBed.inject(ApplicationRef).attachView(component.hostView);
  } else {
    component.setInput("view", { ...view });
  }
  TestBed.tick();
}

export function disposeViews(): void {
  for (const component of views.values()) {
    component.destroy();
  }
  views.clear();
}

export function mount(view: ModelSetupModel): HTMLDivElement {
  const container = document.body.appendChild(document.createElement("div"));
  renderSetup(view, container);
  return container;
}

export function text(container: Element): string {
  return container.textContent.replace(/\s+/gu, " ").trim();
}
