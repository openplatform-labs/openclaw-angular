import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  InjectionToken,
} from "@angular/core";
import type { DockView } from "../../../shared/panel/dock";
import { BROWSER_PANEL, type BrowserController, type BrowserPanelParts } from "../browser-panel";
import { BrowserPanelView } from "../browser-panel-view";

/** The props of BrowserPanelChrome in browser-panel-render.tsx. */
export type TestChromeProps = BrowserPanelParts["inputs"] & {
  readonly controller: BrowserController;
  readonly dock: "bottom" | "right";
  readonly height: number;
  readonly width: number;
  onDockChange(dock: "bottom" | "right"): void;
  onClose(): void;
};

export const CHROME_PROPS = new InjectionToken<TestChromeProps>("TestChromeProps");

/** Test support only: the view of a panel around a controller that a test made. */
@Component({
  selector: "app-test-chrome",
  imports: [BrowserPanelView],
  template: "<app-browser-panel-view />",
  providers: [{ provide: BROWSER_PANEL, useFactory: () => inject(TestChrome).parts() }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestChrome {
  private readonly props = inject(CHROME_PROPS);

  parts(): BrowserPanelParts {
    const { props } = this;
    return {
      inputs: props,
      browser: computed(() => props.controller, { equal: () => false }),
      dock: computed((): DockView => {
        const { dock, height, width } = props;
        return {
          // SAFETY: without a resizer the view does not use it.
          controller: undefined as unknown as DockView["controller"],
          open: true,
          placement: dock,
          size: `${dock === "bottom" ? height : width}px`,
          rightOnly: false,
          resizer: null,
        };
      }),
      setDock: (dock) => props.onDockChange(dock),
      close: () => props.onClose(),
    };
  }
}
