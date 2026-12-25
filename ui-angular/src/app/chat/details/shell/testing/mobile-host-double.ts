import { vi } from "vitest";
import type { PaneMobileDestination, PaneMobileHost } from "../../../contracts/pane-panels";

/** Test support only: the sheet of a phone that stays where the test puts it. */
export function mobileHostDouble(overrides: Partial<PaneMobileHost> = {}) {
  const navigate = vi.fn<(destination: PaneMobileDestination, source?: HTMLElement) => void>();
  const host: PaneMobileHost = {
    scopeKey: "mobile-session",
    open: false,
    exiting: false,
    suspended: false,
    mode: "dock",
    height: undefined,
    reservedHeight: 0,
    destination: { area: "panels" },
    detailsMount: null,
    setDetailsMount: vi.fn(),
    navigate,
    reveal: vi.fn(),
    close: vi.fn(),
    back: vi.fn(),
    toggleExpanded: vi.fn(),
    resize: vi.fn(),
    keyboardVisible: false,
    onComposerEditingChange: vi.fn(),
    ...overrides,
  };
  return { host, navigate };
}
