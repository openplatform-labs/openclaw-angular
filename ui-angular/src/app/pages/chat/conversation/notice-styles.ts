import {
  ChangeDetectionStrategy,
  Component,
  createComponent,
  EnvironmentInjector,
  inject,
  Injectable,
  ViewEncapsulation,
} from "@angular/core";

@Component({
  selector: "app-chat-notice-styles",
  template: "",
  styleUrls: [
    "./styles/notice-cards.css",
    "./styles/notice-errors.css",
    "./styles/workspace-conflict.css",
    "./styles/notice-places.css",
  ],
  // The cards, the toast and the buttons in them are different components.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatNoticeStyles {}

@Injectable({ providedIn: "root" })
class NoticeStylesHost {
  constructor() {
    createComponent(ChatNoticeStyles, { environmentInjector: inject(EnvironmentInjector) });
  }
}

/** Adds the styles of the notice cards. Call it in the constructor of a component with a card. */
export function useNoticeStyles(): void {
  inject(NoticeStylesHost);
}
