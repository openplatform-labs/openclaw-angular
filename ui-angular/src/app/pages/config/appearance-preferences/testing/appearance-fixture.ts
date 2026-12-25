import { NgComponentOutlet } from "@angular/common";
import { Component, input, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { UI_APPEARANCE_DEFAULTS } from "@ui/app/settings.ts";
import { onTestFinished, vi } from "vitest";
import { SettingsService } from "../../../../core/settings/settings.service";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { flush } from "../../../agents/state/testing/page-root";
import { ConfigPageService } from "../../shell/config-page.service";
import type { ConfigPageProps } from "../config-props";

type LitElement = HTMLElement & { readonly updateComplete: Promise<unknown> };
const CARBON = "cds-radio-button-group, cds-radio-button, cds-select, cds-toggle";

type Overrides = Partial<ConfigPageProps>;

const activePresentation = Promise.withResolvers<void>().promise;

export const mediaDevice = () => ({
  devices: [],
  permissionRequired: false,
  selectedDeviceId: "",
  discovery: null,
  selection: null,
  loaded: true,
  requestsPermission: false,
  activeDiscovery: null,
});

function baseProps(): Overrides {
  return {
    connected: true,
    configLoaded: true,
    configRead: null,
    configReadAccess: undefined,
    configRecoveryError: null,
    onRetryConfig: vi.fn(),
    loading: false,
    saving: false,
    applying: false,
    updating: false,
    mutationAllowed: true,
    rawDraftPending: false,
    schema: { type: "object", properties: {} },
    schemaLoading: false,
    schemaRead: null,
    onRetrySchema: vi.fn(),
    formValue: {},
    onFormPatch: vi.fn(),
    presentationRetired: () => activePresentation,
    theme: "claw",
    themeOverridden: false,
    themeProvenance: "default",
    themeResetValue: "claw",
    themeCatalog: undefined,
    onRetryThemeCatalog: vi.fn(),
    themeMode: "system",
    themeModeOverridden: false,
    themeModeProvenance: "default",
    themeModeResetValue: "system",
    accent: undefined,
    accentProvenance: "default",
    accentResetValue: undefined,
    setTheme: vi.fn(),
    setThemeMode: vi.fn(),
    setAccent: vi.fn(),
    fontUi: undefined,
    fontChat: undefined,
    fontUiProvenance: "default",
    fontChatProvenance: "default",
    setFontUi: vi.fn(),
    setFontChat: vi.fn(),
    terminalFontFamily: undefined,
    setTerminalFontFamily: vi.fn(),
    textScale: 100,
    setTextScale: vi.fn(),
    systemLocale: "en",
    localeOverride: undefined,
    localeOverridden: false,
    localeProvenance: "default",
    localeResetValue: undefined,
    onLocaleChange: vi.fn(),
    hasCustomTheme: false,
    customThemeLabel: null,
    customThemeSourceUrl: null,
    customThemeImportUrl: "",
    customThemeImportCompletion: undefined,
    customThemeImportMessage: null,
    customThemeImportExpanded: false,
    onCustomThemeImportFocus: vi.fn(),
    onCustomThemeImportUrlChange: vi.fn(),
    onImportCustomTheme: vi.fn(() => undefined),
    onClearCustomTheme: vi.fn(),
    onOpenCustomThemeImport: vi.fn(),
    tabIcon: undefined,
    tabIconAgentAvatar: null,
    tabIconLobsters: [],
    setTabIconMode: vi.fn(),
    appearanceDataRequested: true,
    onAppearanceDataNeeded: vi.fn(),
    onAppearanceChange: vi.fn(),
    chatSendShortcut: "enter",
    chatSendShortcutOverridden: false,
    chatSendShortcutProvenance: "default",
    chatSendShortcutResetValue: "enter",
    chatFollowUpMode: undefined,
    chatFollowUpModeOverridden: false,
    chatFollowUpModeProvenance: "default",
    resetChatFollowUpMode: vi.fn(),
    serverQueueMode: "steer",
    chatMessageMaxWidth: undefined,
    chatShowTaskProgress: true,
    chatCollapseTaskProgress: false,
    catalogOpenTarget: "viewer",
    openGitHubLinksExternally: false,
    openLinksExternally: false,
    microphone: mediaDevice(),
    camera: mediaDevice(),
    onMicrophoneRefresh: vi.fn(),
    onMicrophoneSelect: vi.fn(),
    onCameraRefresh: vi.fn(),
    onCameraSelect: vi.fn(async () => undefined),
    sidebarLiveActivity: true,
    sessionDeleteConfirm: true,
    hiddenSessionCatalogIds: new Set(),
    hiddenSessionCatalogLabels: { pending: false, value: new Map(), error: undefined },
    setSessionCatalogHidden: vi.fn(),
    sessionObserverEnabled: true,
    sessionObserverUtilityModel: undefined,
    sessionObserverResolvedModel: undefined,
    sessionObserverModels: { pending: false, models: [], error: undefined },
    sessionObserverModelsUnavailable: false,
    sessionObserverDisabled: false,
    setSessionObserverEnabled: vi.fn(async () => true),
    setSessionObserverUtilityModel: vi.fn(async () => true),
    sessionSourcePlugins: { pending: false, value: new Set(), error: undefined },
    pluginsHref: "/plugins",
    lobsterPetVisits: true,
    lobsterPetSounds: false,
    onOpenLobsterdex: vi.fn(),
  };
}

@Component({
  imports: [NgComponentOutlet],
  template: `<ng-container [ngComponentOutlet]="component()" />`,
})
class Host {
  readonly component = input.required<Type<unknown>>();
}

/**
 * Test support only. One part of the appearance page, with the values that a page would pass. What
 * a test uses beyond the defaults it has to give.
 */
export function renderAppearancePart(component: Type<unknown>, overrides: Overrides = {}) {
  prepareJsdomForCarbon();
  prepareJsdomForPopovers();
  // SAFETY: every member that the appearance page reads has a value above or in the test.
  const initial = { ...baseProps(), ...overrides } as ConfigPageProps;
  const props = signal(initial);
  const settings = signal<Partial<typeof UI_APPEARANCE_DEFAULTS>>({});
  const patch = vi.fn((change: object) =>
    settings.update((current) => ({ ...current, ...change })),
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ConfigPageService, useValue: { state: { configProps: props } } },
      { provide: SettingsService, useValue: { settings, patch } },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput("component", component);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
  });
  flush();
  return {
    element,
    fixture,
    props,
    patch,
    settings,
    /** What the page passes after a change. */
    update(changes: Overrides): void {
      props.update((current) => ({ ...current, ...changes }));
      flush();
    },
    /** Carbon draws its radio buttons and lists a moment later. */
    async settled(): Promise<void> {
      await fixture.whenStable();
      for (const control of element.querySelectorAll<LitElement>(CARBON)) {
        await control.updateComplete;
      }
      flush();
    },
    row: (setting: string) => required(element, `[id="${setting}"]`),
    title: (text: string) => settingsRow(element, text),
  };
}

export function required<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing element: ${selector}`);
  }
  return element;
}

export function settingsRow(root: ParentNode, title: string): HTMLElement {
  const row = [...root.querySelectorAll<HTMLElement>(".settings-row")].find(
    (candidate) => candidate.querySelector(".settings-row__title")?.textContent?.trim() === title,
  );
  if (!row) {
    throw new Error(`Missing settings row: ${title}`);
  }
  return row;
}

/** The button with this text, a native one or one of Carbon. */
export function button(root: ParentNode, text: string): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>("button, a, cds-button")].find(
    (candidate) => text === candidate.textContent?.replace(/\s+/gu, " ").trim(),
  );
  if (!found) {
    throw new Error(`Missing button: ${text}`);
  }
  return found;
}

/** Opens a picker and returns its options. */
export function openPicker(root: ParentNode): HTMLElement[] {
  const picker = required(root, "openclaw-select-picker");
  const trigger = required(picker, "button");
  if (trigger.getAttribute("aria-expanded") !== "true") {
    trigger.click();
    flush();
  }
  return [...picker.querySelectorAll<HTMLElement>('[role="option"]')];
}

export function choose(root: ParentNode, value: string): void {
  const option = openPicker(root).find((candidate) => candidate.dataset["value"] === value);
  if (!option) {
    throw new Error(`Missing option: ${value}`);
  }
  option.click();
  flush();
}

/** What a person types into a text field of Carbon, and leaves. */
export function enterText(field: HTMLElement, text: string, leave = true): void {
  Object.assign(field, { value: text });
  field.dispatchEvent(new Event("input", { bubbles: true }));
  if (leave) {
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
  flush();
}

const listOf = (host: Element) => {
  const list = required<HTMLElementTagNameMap["cds-select"]>(host, "cds-select");
  return { list, items: [...list.querySelectorAll("cds-select-item")] };
};

/** What a person chooses in a select. */
export function selectValue(host: Element, value: string): void {
  const { list, items } = listOf(host);
  const item = items.find(({ dataset }) => dataset["value"] === value);
  if (!item) {
    throw new Error(`Missing item: ${value}`);
  }
  list.value = item.value;
  list.dispatchEvent(
    new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: item.value } }),
  );
  flush();
}

export function selectedValue(host: Element): string | undefined {
  const { list, items } = listOf(host);
  return items.find(({ value }) => value === list.value)?.dataset["value"];
}
