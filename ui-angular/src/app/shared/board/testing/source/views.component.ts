import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { BoardWidgetFrame } from "../../frame/widget-frame";
import type { BoardWidgetFrameOwner } from "../../frame/widget-frame-owner";

/** The frame of a widget as the original has it: it asks its owner itself. */
@Component({
  selector: "app-source-frame",
  imports: [BoardWidgetFrame],
  template: `
    <app-board-widget-frame [owner]="state()()" [widget]="shown().widget" [view]="shown().view" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceFrame {
  readonly state = input.required<() => BoardWidgetFrameOwner>();
  readonly current = input.required<() => BoardWidget>();

  private readonly owner = subscribableSignal(
    () => this.state()(),
    (owner) => owner,
  );
  protected readonly shown = computed(
    () => {
      const owner = this.owner() ?? this.state()();
      const widget = this.current()();
      return { widget, view: untracked(() => owner.prepareView(widget)) };
    },
    { equal: () => false },
  );
}

type NativeApp = HTMLElement & {
  teardown(): Promise<void>;
  restartAfterTeardown(): void;
};

/** The app as the test has defined it: an element without the sandbox. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the tests look for this name
  selector: "mcp-app-view",
  template: `<div class="mount"></div>`,
  host: {
    "[viewId]": "viewId()",
    "[sessionKey]": "sessionKey()",
    "[fillContainer]": "fillContainer()",
    "[surface]": "surface()",
    "[title]": "title()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceMcpAppView {
  readonly sessionKey = input<string>();
  readonly viewId = input<string>();
  readonly title = input<string>();
  readonly surface = input<string>();
  readonly fillContainer = input<boolean>();
  readonly element = inject<ElementRef<NativeApp>>(ElementRef).nativeElement;
}
