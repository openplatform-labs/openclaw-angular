import type { OpenClawIdSignedIn } from "@ui/lib/openclaw-id/types.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { onTestFinished, vi } from "vitest";

const KEY = "openclaw.openclawId.account";

/** Test support only. Signs in as another tab does: through the storage. Null signs out. */
export function storeAccount(account: OpenClawIdSignedIn | null): void {
  const newValue = account && JSON.stringify(account);
  if (newValue) {
    localStorage.setItem(KEY, newValue);
  } else {
    localStorage.removeItem(KEY);
  }
  window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue }));
}

/** The same until the test ends. */
export function signedInForTest(account: OpenClawIdSignedIn): void {
  vi.stubGlobal("localStorage", createStorageMock());
  storeAccount(account);
  onTestFinished(() => storeAccount(null));
}
