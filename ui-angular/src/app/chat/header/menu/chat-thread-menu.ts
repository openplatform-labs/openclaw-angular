import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  createComponent,
  DestroyRef,
  type ElementRef,
  EnvironmentInjector,
  type EnvironmentProviders,
  inject,
  input,
  provideEnvironmentInitializer,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import {
  type MountedThreadMenu,
  registerThreadMenuView,
  type ThreadMenuAction,
  type ThreadMenuRequest,
} from "../../transcript/view/thread-menu";

/** The menu of a message, at a point of the window. Source: chat-thread-menu.tsx. */
@Component({
  selector: "app-chat-thread-menu",
  imports: [Tooltip],
  template: `
    <div
      #menu
      class="chat-reply-context-menu"
      role="menu"
      [attr.aria-label]="request().ariaLabel"
      [style.left.px]="request().x"
      [style.top.px]="request().y"
    >
      @for (action of request().actions; track $index) {
        @if (action.tooltip) {
          <span
            role="none"
            [class]="'chat-reply-context-menu__item ' + (action.className ?? '')"
            [appTooltip]="action.tooltip"
          >
            <button
              type="button"
              role="menuitem"
              [attr.aria-label]="action.ariaLabel"
              [disabled]="action.disabled ?? false"
              (click)="run(action, $event, label)"
            >
              <span #label data-copy-label="">{{ action.label }}</span>
            </button>
          </span>
        } @else {
          <button
            type="button"
            role="menuitem"
            [attr.aria-label]="action.ariaLabel"
            [disabled]="action.disabled ?? false"
            (click)="run(action, $event)"
          >
            {{ action.label }}
          </button>
        }
      }
    </div>
  `,
  styleUrl: "./styles/thread-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatThreadMenu {
  readonly request = input.required<ThreadMenuRequest>();
  readonly menu = viewChild.required<ElementRef<HTMLElement>>("menu");

  protected run(action: ThreadMenuAction, event: Event, label?: HTMLSpanElement): void {
    action.onClick(event, label);
  }
}

function mount(
  application: ApplicationRef,
  environmentInjector: EnvironmentInjector,
  request: ThreadMenuRequest,
): MountedThreadMenu {
  const reference = createComponent(ChatThreadMenu, { environmentInjector });
  reference.setInput("request", request);
  application.attachView(reference.hostView);
  reference.changeDetectorRef.detectChanges();
  // The callers measure and move the menu itself, and compare its parent.
  const element = reference.instance.menu().nativeElement;
  request.parent.append(element);
  return {
    element,
    firstButton: element.querySelector<HTMLElement>("button:not(:disabled)") ?? undefined,
    dispose: () => {
      reference.destroy();
      element.remove();
    },
  };
}

/** For the providers of the chat routes: messages open their menu through it. */
export const provideChatThreadMenu = (): EnvironmentProviders =>
  provideEnvironmentInitializer(() => {
    const application = inject(ApplicationRef);
    const environment = inject(EnvironmentInjector);
    inject(DestroyRef).onDestroy(
      registerThreadMenuView((request) => mount(application, environment, request)),
    );
  });
