import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
} from "@angular/core";
import type { McpAppViewElement } from "@ui/components/mcp-app-view-types.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { MCP_APP_VIEWS } from "./mcp-app-views";

registerEnglishCatalog(registerMcpAppEnglish);

/** The place where a running MCP app of the conversation is shown while it is a tab of the panel. */
@Component({
  selector: "div[appMcpAppSidebarTarget]",
  template: "",
  host: { class: "mcp-app-sidebar-target" },
  styles: `
    :host {
      width: 100%;
      height: 100%;
      min-height: 160px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppSidebarTarget {
  readonly view = input.required<McpAppViewElement>({ alias: "appMcpAppSidebarTarget" });

  constructor() {
    const target = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => onCleanup(this.view().presentInSidebar(target)));
  }
}

/** An MCP app that was opened in the panel itself. */
@Component({
  selector: "app-sidebar-mcp-app",
  imports: [ChatImportBoundary, InlineAlert],
  template: `
    @if (apps) {
      <app-chat-import-boundary [source]="apps.panel" [inputs]="inputs()" />
    } @else {
      <app-inline-alert tone="danger" role="alert">{{ unavailable() }}</app-inline-alert>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarMcpApp {
  readonly content = input.required<Extract<SidebarContent, { kind: "mcp-app" }>>();

  protected readonly apps = inject(MCP_APP_VIEWS, { optional: true });
  protected readonly inputs = computed(() => {
    const { launch, observeRetirement } = this.content();
    return { launch, observeRetirement };
  });
  protected readonly unavailable = computed(() =>
    t("mcpApp.unavailable", { error: "MCP app views are not provided (MCP_APP_VIEWS)." }),
  );
}
