import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  type ComponentRef,
  createComponent,
  EnvironmentInjector,
  type EnvironmentProviders,
  Injector,
  type Provider,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { startOpenClawIdFeatureLifetime } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import { expect, onTestFinished } from "vitest";
import { ToastService } from "../../../../core/toasts/toast.service";
import { button, installDialogDom } from "../../../../shared/dialogs/testing/dialog-dom";
import { renderDialogPage } from "../../../../shared/dialogs/testing/dialog-page";
import { ToastHost } from "../../../../shared/dialogs/toast-host";
import { connectOpenClawIdDialogs } from "../dialogs/open-dialog";

@Component({
  imports: [ToastHost],
  template: "<openclaw-toast-host />",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ToastPage {}

/** Adds a component to the page. A second TestBed fixture would remove the first one. */
export function attach(component: Type<unknown>): ComponentRef<unknown> {
  const attached = createComponent(component, {
    environmentInjector: TestBed.inject(EnvironmentInjector),
  });
  document.body.append(attached.location.nativeElement);
  TestBed.inject(ApplicationRef).attachView(attached.hostView);
  TestBed.tick();
  onTestFinished(() => attached.destroy());
  return attached;
}

/** Shows the toasts of the test. Returns those on screen. */
export function renderToasts() {
  attach(ToastPage);
  const toasts = TestBed.inject(ToastService);
  // Toasts of tests without a host have waited for this one.
  toasts.dismissAll();
  return () =>
    toasts
      .entries()
      .filter(({ active }) => active)
      .map(({ options }) => options);
}

/** Test support only. A page that can show the dialogs of the OpenClaw ID, with the feature on. */
export async function openClawIdPage({
  providers = [],
  feature = true,
}: { providers?: (Provider | EnvironmentProviders)[]; feature?: boolean } = {}) {
  const dom = installDialogDom();
  onTestFinished(() => dom.restore());
  TestBed.configureTestingModule({ providers });
  const page = await renderDialogPage(dom);
  connectOpenClawIdDialogs(TestBed.inject(Injector));
  const toasts = renderToasts();
  const endFeature = feature ? startOpenClawIdFeatureLifetime() : () => {};
  onTestFinished(endFeature);

  /** Repeats the assertion while requests and Carbon elements settle. */
  const settled = async (assertion: () => void) => {
    for (let round = 0; ; round += 1) {
      await page.settle();
      try {
        assertion();
        return;
      } catch (error) {
        if (round === 20) {
          throw error;
        }
      }
    }
  };
  return {
    ...page,
    endFeature,
    settled,
    toasts,
    shows: (text: string) => settled(() => expect(document.body.textContent).toContain(text)),
    async click(label: string) {
      const control = button(label);
      expect(isDisabled(control)).toBe(false);
      control.click();
      await page.settle();
    },
  };
}

/** Also of a Carbon button, which takes it as a property. */
export function isDisabled(control: HTMLElement): boolean {
  return "disabled" in control && control.disabled === true;
}

export function hasButton(label: string): boolean {
  return [...document.querySelectorAll("cds-button, button")].some(
    (candidate) => candidate.textContent?.trim() === label,
  );
}

/** Takes the clipboard of the browser. Returns what was copied. */
export function watchClipboard(copies = true): string[] {
  const previous = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const copied: string[] = [];
  // What the source falls back to, which jsdom lacks.
  Object.defineProperty(document, "execCommand", { configurable: true, value: () => copies });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        if (!copies) {
          throw new Error("The clipboard is not available.");
        }
        copied.push(text);
      },
    },
  });
  onTestFinished(() => {
    Reflect.deleteProperty(document, "execCommand");
    if (previous) {
      Object.defineProperty(navigator, "clipboard", previous);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
  return copied;
}
