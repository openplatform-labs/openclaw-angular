import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  createComponent,
  type EnvironmentInjector,
  input,
  inputBinding,
  ViewEncapsulation,
} from "@angular/core";
import type { SelectionToolbarRequest } from "../../transcript/view/selection-toolbar";

/**
 * What can be done with selected text of a message. A press does not end the selection.
 *
 * Port of the view in ui/src/pages/chat/components/chat-selection-popup-view.tsx.
 */
@Component({
  selector: "app-chat-selection-toolbar",
  template: `
    @for (action of request().actions; track action.id) {
      <button type="button" [attr.aria-label]="action.ariaLabel" (click)="action.run()">
        {{ action.label }}
      </button>
    }
  `,
  host: {
    class: "chat-selection-popup",
    role: "toolbar",
    "[attr.aria-label]": "request().ariaLabel",
    "(pointerdown)": "$event.preventDefault()",
  },
  styleUrl: "./styles/selection-toolbar.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSelectionToolbar {
  readonly request = input.required<SelectionToolbarRequest>();
}

export function mountChatSelectionToolbar(
  request: SelectionToolbarRequest,
  environmentInjector: EnvironmentInjector,
): { readonly element: HTMLElement; dispose(): void } {
  const toolbar = createComponent(ChatSelectionToolbar, {
    environmentInjector,
    bindings: [inputBinding("request", () => request)],
  });
  const element: HTMLElement = toolbar.location.nativeElement;
  environmentInjector.get(ApplicationRef).attachView(toolbar.hostView);
  request.container.append(element);
  toolbar.changeDetectorRef.detectChanges();
  return { element, dispose: () => toolbar.destroy() };
}
