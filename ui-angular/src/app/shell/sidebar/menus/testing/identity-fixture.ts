import { vi } from "vitest";
import { startMenus } from "./menus-fixture";

/** Test support only. */

export const IDENTITY_MENU = ".sidebar-identity-menu";
export const identityRow = (value: string) => `[data-value="${value}"]`;

export async function openIdentity(options: Parameters<typeof startMenus>[0] = {}) {
  const onNavigate = vi.fn();
  const harness = await startMenus({
    ...options,
    inputs: { onNavigate, connected: true, ...options.inputs },
  });
  const open = async () => {
    harness.menus.toggleIdentityMenu(harness.trigger);
    await harness.settle();
  };
  await open();
  return { ...harness, onNavigate, open };
}
