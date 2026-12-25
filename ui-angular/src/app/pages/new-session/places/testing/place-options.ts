import { signal } from "@angular/core";
import { createDraftFixture } from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { onTestFinished, vi } from "vitest";

/** Test support only: a draft whose changes are tracked, as through the page owner. */
export function createPlaceOptions(options: Parameters<typeof createDraftFixture>[0] = {}) {
  const revision = signal(0);
  const fixture = createDraftFixture({
    ...options,
    onChange: () => revision.update((count) => count + 1),
  });
  onTestFinished(() => {
    fixture.place.modelControl.invalidate(true);
    fixture.place.browser.disconnect();
    fixture.gateway.disconnect();
  });
  const callbacks = {
    onConnectMachine: vi.fn(),
    onNavigate: vi.fn(),
    onFocusComposer: vi.fn(),
    onChange: vi.fn(),
  };
  const overrides = signal<Partial<NewSessionPlaceControlsOptions>>({});
  const params = (): NewSessionPlaceControlsOptions => {
    revision();
    return {
      context: fixture.context,
      data: options.data,
      gateway: fixture.gateway,
      place: fixture.place,
      submitting: false,
      pendingPlacement: false,
      ...callbacks,
      ...overrides(),
    };
  };
  return {
    ...fixture,
    params,
    set: (next: Partial<NewSessionPlaceControlsOptions>) => overrides.set(next),
  };
}
