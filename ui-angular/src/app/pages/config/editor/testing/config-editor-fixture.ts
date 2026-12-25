import { signal } from "@angular/core";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { createConfigViewState } from "@ui/pages/config/view-state.ts";
import { onTestFinished, vi } from "vitest";
import { createRoot, flush } from "../../../agents/state/testing/page-root";
import { createConfigEditor, type ConfigEditorInput } from "../config-editor";

const activePresentation = Promise.withResolvers<void>().promise;

/** Test support only. */
export const objectSchema = (
  properties: Record<string, JsonSchema>,
  title?: string,
): JsonSchema => ({ type: "object", properties, ...(title ? { title } : {}) });

const editorInput = () =>
  ({
    raw: "{\n}\n",
    originalRaw: "{\n}\n",
    rawAvailable: true,
    rawDraftPending: false,
    valid: true,
    issues: [],
    connected: true,
    loading: false,
    saving: false,
    applying: false,
    updating: false,
    mutationAllowed: true,
    openFileAllowed: true,
    configLoaded: true,
    configRecoveryError: null,
    configRead: null,
    configReadAccess: "available",
    onRetryConfig: vi.fn(),
    schema: objectSchema({}),
    schemaLoading: false,
    schemaRead: null,
    onRetrySchema: vi.fn(),
    uiHints: {},
    formMode: "form",
    formValue: {},
    viewState: createConfigViewState(),
    secretFields: undefined,
    configPath: null,
    gatewayUrl: "",
    activeSection: null,
    activeSubsection: null,
    includeSections: undefined,
    excludeSections: undefined,
    includeVirtualSections: true,
    showModeToggle: true,
    showRootTab: true,
    showSectionDocs: true,
    navRootLabel: undefined,
    showAdvancedSettings: false,
    forceShowAdvanced: false,
    forceAdvancedSection: null,
    onRawChange: vi.fn(),
    onRawDiscard: vi.fn(),
    onSave: vi.fn(),
    onOpenFile: vi.fn(),
    onFormPatch: vi.fn(),
    onFormRemove: vi.fn(),
    onFormModeChange: vi.fn(),
    onSectionChange: vi.fn(),
    onSubsectionChange: vi.fn(),
    onAppearanceChange: vi.fn(),
    onViewStateChange: vi.fn(),
    presentationRetired: () => activePresentation,
  }) satisfies { [Key in keyof ConfigEditorInput]: unknown };

/**
 * The editor with its commands recorded. `update` replaces parts of its input and draws them,
 * `patch` only replaces them.
 */
export function mountConfigEditor(overrides: Partial<ConfigEditorInput> = {}) {
  // SAFETY: the mocks stand in for the commands; the state above has the types of the page.
  const input = signal({ ...editorInput(), ...overrides } as unknown as ConfigEditorInput);
  const scrollToTop = vi.fn();
  const editor = createRoot((dispose) => {
    onTestFinished(dispose);
    return createConfigEditor(input.asReadonly(), scrollToTop);
  });
  flush();
  return {
    editor,
    scrollToTop,
    get props() {
      return input();
    },
    patch(this: void, next: Partial<ConfigEditorInput>) {
      input.update((current) => ({ ...current, ...next }));
    },
    update(this: void, next: Partial<ConfigEditorInput>) {
      input.update((current) => ({ ...current, ...next }));
      flush();
    },
  };
}
