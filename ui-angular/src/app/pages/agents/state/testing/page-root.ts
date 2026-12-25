import {
  ApplicationRef,
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ToastOptions } from "@ui/lib/toast.ts";
import { onTestFinished, vi } from "vitest";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import {
  provideUiDialogs,
  type ConfirmDialogChoice,
  type ConfirmDialogChoiceOptions,
  type ConfirmDialogOptions,
} from "../../../../core/dialogs/ui-dialogs";
import { TOAST_HOST_TAG, ToastHostElement } from "../../../../core/toasts/toast-host.element";

/** Test support only. Runs a factory with the lifetime of a page, ended by the given function. */
export function createRoot<T>(create: (dispose: () => void) => T): T {
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  let disposed = false;
  return runInInjectionContext(injector, () =>
    create(() => {
      if (!disposed) {
        disposed = true;
        injector.destroy();
      }
    }),
  );
}

export function onCleanup(cleanup: () => void): void {
  inject(DestroyRef).onDestroy(cleanup);
}

/** Runs pending effects and after-render callbacks. */
export function flush(): void {
  TestBed.inject(ApplicationRef).tick();
}

export function waitForSettled<T>(assertion: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(
    () => {
      flush();
      return assertion();
    },
    { interval: 1 },
  );
}

/** Replaces the confirmation dialogs. Call it before the test injects anything. */
export function installDialogs(dialogs: {
  confirm?: (options: ConfirmDialogOptions) => Promise<boolean>;
  choice?: (options: ConfirmDialogChoiceOptions) => Promise<ConfirmDialogChoice>;
}): void {
  TestBed.configureTestingModule({
    providers: [{ provide: DialogService, useValue: dialogs }, provideUiDialogs()],
  });
  TestBed.inject(EnvironmentInjector);
}

/** Shows toasts in a bare host. Returns what is on screen, newest last. */
export function installToasts(): () => readonly ToastOptions[] {
  if (!customElements.get(TOAST_HOST_TAG)) {
    customElements.define(TOAST_HOST_TAG, ToastHostElement);
  }
  const host = document.createElement(TOAST_HOST_TAG);
  if (!(host instanceof ToastHostElement)) {
    throw new Error("Another toast host is registered");
  }
  host.showPopover = () => {};
  host.hidePopover = () => {};
  document.body.append(host);
  onTestFinished(() => host.remove());
  return () => host.toasts.map((toast) => toast.options);
}
