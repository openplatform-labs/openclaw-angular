import type { SaveIndicatorInput } from "../../../pages/config/shell/save-indicator";
import { vi } from "vitest";

const activePresentation = new Promise<void>(() => {});

/** Test support only. Nothing to save, unless a test says otherwise. */
export function saveState({
  run,
  ...overrides
}: Partial<Omit<SaveIndicatorInput, "run">> & {
  run?: Partial<SaveIndicatorInput["run"]>;
} = {}) {
  return {
    status: "idle",
    lastError: null,
    needsApply: false,
    pending: false,
    savedNotice: false,
    saving: false,
    applying: false,
    applyDisabled: false,
    presentationRetired: () => activePresentation,
    retryBlockedByGateway: false,
    ...overrides,
    run: {
      retry: vi.fn(async () => false),
      save: vi.fn(async () => false),
      reload: vi.fn(async () => undefined),
      refresh: vi.fn(async () => undefined),
      apply: vi.fn(async () => false),
      ...run,
    },
  } satisfies SaveIndicatorInput;
}
