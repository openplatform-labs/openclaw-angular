import type { BoardWidget } from "@ui/lib/board/types.ts";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import { isLoopbackHostname } from "@ui/lib/gateway-locality.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerBoardEnglish);

/** Nobody configured where widgets run, and the address made up for it is on another computer. */
export function derivedRemoteSandboxOrigin(
  widget: Pick<BoardWidget, "sandboxOrigin">,
  resolvedSandboxOrigin: string,
): boolean {
  return (
    !widget.sandboxOrigin &&
    Boolean(resolvedSandboxOrigin) &&
    !isLoopbackHostname(new URL(resolvedSandboxOrigin).hostname)
  );
}

export function resolveBoardFrameFailureMessage(
  widget: Pick<BoardWidget, "sandboxOrigin">,
  resolvedSandboxOrigin: string,
): string {
  return derivedRemoteSandboxOrigin(widget, resolvedSandboxOrigin)
    ? t("board.widget.sandboxOriginRequired")
    : t("board.widget.frameAuthorizationFailed");
}

/** The gateway sent no usable address for the sandbox. Asking for the frame again may help. */
export class BoardWidgetSandboxUnavailableError extends Error {}
