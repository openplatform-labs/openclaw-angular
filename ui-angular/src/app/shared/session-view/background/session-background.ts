import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { BackgroundPreference } from "@openclaw/gateway-protocol/schema/background-preferences";
import type { ApplicationContext } from "@ui/app/context.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { lazyComponent } from "../../content-views/lazy-component";
import { createBackgroundActivation, type SessionBackgroundSurface } from "./background-activation";
import {
  SessionBackgroundLayout,
  type SessionBackgroundLayoutTarget,
} from "./session-background-layout";

/** For all backgrounds: when one of them loads the code after a failure, the others show too. */
const content = lazyComponent(() =>
  import("./session-background-content").then((module) => module.SessionBackgroundContent),
);

/**
 * The picture behind a session or the page for a new one, as the user chose it. Place it directly
 * in the element that it fills:
 *
 *     <section class="new-session-page" appSessionBackgroundLayout>
 *       <openclaw-session-background surface="new-session" />
 *       … <div class="agent-chat__input" appSessionBackgroundTarget="composer">
 *
 * It is hidden while there is none. With `surface="preview"` it is always there and shows
 * `preferenceOverride`.
 */
@Component({
  selector: "openclaw-session-background",
  imports: [NgComponentOutlet],
  template: `
    @if (activated() && loaded(); as component) {
      <ng-container *ngComponentOutlet="component; inputs: inputs()" />
    }
  `,
  styleUrl: "./styles/session-background.css",
  // It also restyles the page or the chat pane around it.
  encapsulation: ViewEncapsulation.None,
  host: {
    "aria-hidden": "true",
    "[hidden]": 'surface() !== "preview" && !active()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionBackground {
  private readonly inherited = inject(APPLICATION_CONTEXT);
  private readonly layout = inject(SessionBackgroundLayout, { optional: true });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly context = input<ApplicationContext>();
  readonly surface = input<SessionBackgroundSurface>("session");
  readonly presented = input(true, { transform: (value: boolean | undefined) => value !== false });
  readonly preferenceOverride = input<BackgroundPreference>();
  /** Defaults to those of the SessionBackgroundLayoutScope around it. */
  readonly layoutTargets = input<readonly SessionBackgroundLayoutTarget[]>();

  private readonly application = computed(() => this.context() ?? this.inherited);
  protected readonly active = createBackgroundActivation({
    context: this.application,
    surface: this.surface,
    presented: this.presented,
    preferenceOverride: this.preferenceOverride,
  });
  /** The code stays when the user turns the background off for a moment. */
  protected readonly activated = linkedSignal<boolean, boolean>({
    source: this.active,
    computation: (active, previous) => active || previous?.value === true,
  });
  protected readonly loaded = content.component;
  protected readonly inputs = computed(() => ({
    host: this.element,
    context: this.application(),
    surface: this.surface(),
    presented: this.presented(),
    preferenceOverride: this.preferenceOverride(),
    layoutTargets: this.layoutTargets() ?? this.layout?.targets(),
  }));

  constructor() {
    effect(() => {
      if (this.active()) {
        untracked(content.load);
      }
    });
  }
}
