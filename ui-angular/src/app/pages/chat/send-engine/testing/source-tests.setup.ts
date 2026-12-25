import "@angular/compiler";
import { getTestBed, TestBed } from "@angular/core/testing";
import { BrowserTestingModule, platformBrowserTesting } from "@angular/platform-browser/testing";
import { installSafeLocalStorageForTesting } from "@ui/test-helpers/storage.ts";
import { afterEach } from "vitest";

// Files marked "@vitest-environment node" have no document.
if (typeof document !== "undefined") {
  getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  afterEach(() => TestBed.resetTestingModule());
}
installSafeLocalStorageForTesting(typeof window === "undefined" ? undefined : window);
