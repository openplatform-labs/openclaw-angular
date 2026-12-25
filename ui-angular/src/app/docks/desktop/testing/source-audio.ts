import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { createDesktopAudio as createAudio, type DesktopAudio } from "../desktop-audio";

export type { DesktopAudio, DesktopAudioState } from "../desktop-audio";

/**
 * Test support only: takes the place of ui/src/components/desktop/desktop-audio.ts, so that its test
 * runs against the one here. That test creates it outside of any component.
 */
export function createDesktopAudio(...options: Parameters<typeof createAudio>): DesktopAudio {
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  onTestFinished(() => injector.destroy());
  return runInInjectionContext(injector, () => createAudio(...options));
}
