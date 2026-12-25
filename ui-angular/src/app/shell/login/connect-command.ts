import { ChangeDetectionStrategy, Component, ElementRef, input, viewChild } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CopyButton } from "../../shared/ui/copy-button";

/**
 * A command for a terminal. A click anywhere on it copies, as do Enter and Space, and the button in
 * it shows the result.
 *
 *     <app-connect-command command="openclaw dashboard" />
 */
@Component({
  selector: "app-connect-command",
  imports: [CopyButton, TranslatePipe],
  template: `
    <div
      class="login-gate__command"
      role="button"
      tabindex="0"
      [class.login-gate__command--hero]="variant() === 'hero'"
      [class.login-gate__command--text]="variant() === 'text'"
      [attr.aria-label]="'connection.help.copyCommandAria' | t: { command: command() }"
      [attr.title]="'connection.help.copyCommand' | t"
      (click)="copy($event)"
      (keydown)="copyWithKey($event)"
    >
      <code translate="no">{{ command() }}</code>
      <app-copy-button
        #copyButton
        bare
        [text]="command()"
        [label]="'connection.help.copyCommand' | t"
      />
    </div>
  `,
  styleUrl: "./connect-command.css",
  host: { "[class.text]": "variant() === 'text'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectCommand {
  readonly command = input.required<string>();
  /** "hero" is the one command a page is about. "text" stands within a sentence. */
  readonly variant = input<"block" | "hero" | "text">("block");

  private readonly copyButton = viewChild.required("copyButton", {
    read: ElementRef<HTMLElement>,
  });

  protected copy(event: Event): void {
    if (!(event.target instanceof Element && event.target.closest("app-copy-button"))) {
      this.pressCopyButton();
    }
  }

  protected copyWithKey(event: KeyboardEvent): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.pressCopyButton();
    }
  }

  private pressCopyButton(): void {
    this.copyButton().nativeElement.querySelector("button")?.click();
  }
}
