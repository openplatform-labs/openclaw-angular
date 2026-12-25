import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
} from "@angular/core";
import type { McpAppOpenDetail, McpAppPanelRetirement } from "@ui/components/mcp-app-launch.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { Button } from "../../ui/button";
import { promiseState } from "../promise-state";
import { LazyMcpAppView } from "../view/lazy-mcp-app-view";
import { createMcpAppRetirement } from "../view/mcp-app-retirement";
import { MCP_APP_VIEW } from "../view/mcp-app-view.token";
import { createMcpAppPanel } from "./create-mcp-app-panel";
import { McpAppSettingsForm } from "./mcp-app-settings-form";

registerEnglishCatalog(registerMcpAppEnglish);

/**
 * An app that was opened from a catalog, a link or a file, or its settings. It starts the app of
 * `launch` as soon as it is shown. Port of ui/src/components/solid/mcp-app-panel.tsx.
 */
@Component({
  selector: "openclaw-mcp-app-panel",
  imports: [Button, LazyMcpAppView, McpAppSettingsForm, TranslatePipe],
  templateUrl: "./mcp-app-panel.html",
  styleUrl: "./mcp-app-panel.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppPanel {
  readonly launch = input<McpAppOpenDetail>();
  /** Calls back when the panel is closed, so that what still runs is dropped. */
  readonly observeRetirement = input.required<McpAppPanelRetirement>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly describe = formatUiError;
  protected readonly panel = createMcpAppPanel(inject(APPLICATION_CONTEXT), {
    host: this.host,
    launch: this.launch,
    observeRetirement: this.observeRetirement,
    preloadView: inject(MCP_APP_VIEW).preload,
  });
  private readonly outcome = promiseState(() => this.panel.operation()?.result);
  protected readonly operationError = computed(() => {
    const outcome = this.outcome();
    return outcome?.status === "error" ? formatUiError(outcome.error) : undefined;
  });
  /** The running app, or the one before it until that has saved its state. */
  protected readonly content = createMcpAppRetirement(this.panel.viewId, () => [this.host]);
  /** An app that is about to go keeps the launch that it was started with. */
  private readonly shown = linkedSignal<
    { content: object; launch: McpAppOpenDetail | undefined; identity: string },
    { content: object; launch: McpAppOpenDetail | undefined; identity: string }
  >({
    source: () => ({
      content: this.content(),
      launch: this.launch(),
      identity: this.panel.launchIdentity(),
    }),
    computation: (next, previous) => {
      const before = previous?.value;
      const same =
        before?.content !== next.content ||
        (before.identity === next.identity && before.launch?.owner === next.launch?.owner);
      return same ? next : before;
    },
  });
  protected readonly view = computed(() => {
    const { launch } = this.shown();
    return {
      sessionKey: launch?.sessionKey ?? "",
      agentId: launch?.agentId ?? "",
      viewId: this.content().identity,
      title: launch?.entrypoint.title ?? "",
      deepLink: launch?.deepLink,
      onRelaunch: this.relaunch,
      relaunching: this.panel.busy(),
    };
  });

  private readonly relaunch = () => void this.panel.open();
}
