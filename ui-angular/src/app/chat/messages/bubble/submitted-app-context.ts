import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { readChatAppContext } from "@openclaw/gateway-protocol/chat-app-context";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerMcpAppEnglish);

export function submittedAppContext(message: unknown) {
  return readChatAppContext(
    asNullableRecord(asNullableRecord(message)?.["__openclaw"])?.["appContext"],
  );
}

/** The things from MCP apps that were sent along with a message. */
@Component({
  selector: "app-submitted-app-context",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (items(); as items) {
      <section
        class="mcp-app-context mcp-app-context--submitted"
        [attr.aria-label]="'mcpApp.contextTitle' | t"
      >
        <div class="mcp-app-context__items">
          @for (item of items; track $index) {
            <div
              class="mcp-app-context__item"
              [attr.title]="item.description || item.uri || item.title"
            >
              @if (item.icon) {
                <img
                  class="mcp-app-context__icon"
                  alt=""
                  referrerpolicy="no-referrer"
                  loading="lazy"
                  [src]="item.icon"
                />
              } @else {
                <svg [appIcon]="file"></svg>
              }
              <span class="mcp-app-context__label">{{ item.title }}</span>
            </div>
          }
        </div>
      </section>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubmittedAppContext {
  readonly message = input.required<unknown>();

  protected readonly file = iconFor("fileText");
  protected readonly items = computed(() => submittedAppContext(this.message()));
}
