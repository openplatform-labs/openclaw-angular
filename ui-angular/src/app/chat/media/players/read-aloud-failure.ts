import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";

/** Rarely needed, and it names all providers. */
const status = lazyComponent(() =>
  import("./read-aloud-status").then((module) => module.ReadAloudStatus),
);

/** Loads the explanation of a failure. */
@Component({
  selector: "app-read-aloud-failure",
  imports: [ChatImportBoundary],
  template: `<app-chat-import-boundary inline [source]="status" [inputs]="inputs()" />`,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadAloudFailure {
  readonly error = input.required<unknown>();
  readonly sessionKey = input<string>();

  protected readonly status = status;
  protected readonly inputs = computed(() => ({
    error: this.error(),
    sessionKey: this.sessionKey(),
  }));
}
