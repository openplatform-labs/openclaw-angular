import {
  ChangeDetectionStrategy,
  Component,
  createComponent,
  EnvironmentInjector,
  inject,
  Injectable,
  ViewEncapsulation,
} from "@angular/core";
import { MarkdownStyles } from "../../../shared/content-views/markdown-styles";

@Component({
  selector: "app-message-styles",
  template: "",
  // In the order of the source, because many rules have the same specificity.
  styleUrls: [
    "./styles/group.css",
    "./styles/bubble.css",
    "./styles/bubble-text.css",
    "./styles/bubble-tables.css",
    "./styles/bubble-content.css",
    "./styles/disclosure.css",
    "./styles/rhythm.css",
    "./styles/footer.css",
    "./styles/footer-reveal.css",
    "./styles/actions.css",
    "./styles/reactions.css",
    "./styles/confirm.css",
    "./styles/attribution.css",
    "./styles/reply.css",
    "./styles/context.css",
    "./styles/footer-touch.css",
    "./styles/footer-phone.css",
    "./styles/bubble-mode.css",
  ],
  // Groups, bubbles and footers are nested in several components that share these class names.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageStyles {}

@Injectable({ providedIn: "root" })
class MessageStylesHost {
  constructor() {
    // Never destroyed: the styles stay for the rows that the transcript adds and removes.
    const environmentInjector = inject(EnvironmentInjector);
    // First the text itself: the rules for text in a bubble change some of its rules.
    createComponent(MarkdownStyles, { environmentInjector });
    createComponent(MessageStyles, { environmentInjector });
  }
}

/**
 * Adds the styles of `chat-text`, `chat-group*`, `chat-bubble*`, `chat-message*` and
 * `chat-reply-attribution*` to the page. Call it in the constructor of a component that uses those
 * classes itself and holds no component of this folder.
 */
export function useMessageStyles(): void {
  inject(MessageStylesHost);
}
