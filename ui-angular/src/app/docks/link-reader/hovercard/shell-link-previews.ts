import { computed, Directive, ElementRef, inject } from "@angular/core";
import { availableLinkPreviewReaders, availableLinkReaders } from "@ui/app/link-reader-routing.ts";
import type { HovercardProperties } from "@ui/components/link-reader-hovercard.types.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { ShellFrame } from "../../../shell/frame/shell-frame";
import { connectLinkHovercards } from "./link-hovercard-provider";

/**
 * Around the whole shell, once:
 *
 *     <openclaw-link-reader-hovercard-provider appShellLinks>…</openclaw-link-reader-…>
 */
@Directive({
  selector: "openclaw-link-reader-hovercard-provider[appShellLinks]",
  host: { "[style.display]": "'contents'" },
})
export class ShellLinkPreviews {
  constructor() {
    const shell = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // A dock or the navigation that opens or closes moves the links. An open card looks for its link
    // when the window says that it has scrolled.
    createResizeObserver(
      () => [...shell.querySelectorAll("main")],
      () => {
        if (document.querySelector(".link-reader-hovercard")) {
          window.dispatchEvent(new Event("scroll"));
        }
      },
    );
    const { view } = inject(ShellFrame);
    connectLinkHovercards(
      computed((): HovercardProperties => {
        const { gatewaySnapshot: snapshot, context } = view();
        return {
          client: snapshot.client,
          readers: availableLinkPreviewReaders(snapshot),
          claimedReaders: availableLinkReaders(snapshot),
          pagePreviewContext: context,
          agentId:
            context.agentSelection.state.selectedId ?? snapshot.assistantAgentId ?? undefined,
          sessionKey: undefined,
          previewSeeds: [],
        };
      }),
    );
  }
}
