import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { isHttpUrl } from "@openclaw/net-policy/url-protocol";
import { resolveEmbedSandbox } from "@ui/lib/chat/canvas-embed-policy.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { PluginPageOwner } from "@ui/pages/plugin/plugin-page-lifecycle.ts";
import { reportShellLayout } from "../../../shell/frame/page-layout";

/** Only web pages: `javascript:` would run in this document when the gateway trusts its frames. */
export function isFramePath(path: string | undefined): path is string {
  const url = path && URL.parse(path, window.location.href);
  return Boolean(url && isHttpUrl(url));
}

/**
 * The web page that a plugin offers for its tab. The owner decides when the page may load, and
 * checks later that the frame still has exactly the address of the descriptor. This is the only
 * place that sets that address, and always after the sandbox.
 */
@Component({
  selector: "app-plugin-frame",
  template: "",
  host: { class: "plugin-tab-embed" },
  styles: `
    .plugin-tab-embed {
      display: flex;
      flex: 1;
      min-width: 0;
      min-height: 0;
    }

    .plugin-tab-embed__frame {
      flex: 1;
      width: 100%;
      min-height: 0;
      background: var(--card);
      border: none;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginFrame {
  readonly owner = input.required<PluginPageOwner>();
  readonly path = input.required<string>();
  readonly label = input.required<string>();
  /** Another object asks for a new frame at the same address. */
  readonly generation = input.required<object>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let frame: HTMLIFrameElement | undefined;
    reportShellLayout(() => ({ pluginEmbed: true }));
    effect((onCleanup) => {
      this.generation();
      const path = this.path();
      const owner = this.owner();
      const { config } = owner.context;
      const created = document.createElement("iframe");
      created.className = "plugin-tab-embed__frame";
      created.setAttribute("sandbox", resolveEmbedSandbox(config.current.embedSandboxMode));
      created.title = untracked(this.label);
      if (isFramePath(path)) {
        created.setAttribute("src", path);
      }
      const stopLoad = listen(created, "load", owner.handlePluginThemeLoad);
      host.append(created);
      owner.syncPluginThemeFrame(created);
      frame = created;
      onCleanup(() => {
        stopLoad();
        owner.syncPluginThemeFrame(null);
        created.remove();
      });
    });
    effect(() => {
      const label = this.label();
      if (frame) {
        frame.title = label;
      }
    });
  }
}
