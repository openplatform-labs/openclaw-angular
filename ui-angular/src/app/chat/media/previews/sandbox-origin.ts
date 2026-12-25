import { isLoopbackHostname } from "@ui/lib/gateway-locality.ts";

/**
 * True when the sandbox host was derived from a remote Gateway address instead of being configured.
 * Such a host is often unreachable, so a timeout offers routing help.
 */
export function derivedRemoteSandboxOrigin(
  document: { sandboxOrigin?: string },
  resolvedSandboxOrigin: string,
): boolean {
  return (
    !document.sandboxOrigin &&
    Boolean(resolvedSandboxOrigin) &&
    !isLoopbackHostname(new URL(resolvedSandboxOrigin).hostname)
  );
}
