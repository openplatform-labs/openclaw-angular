import type {} from "@ui/components/overlay-registry.ts";

/**
 * Tells the shell and the native apps that a modal is open. ui/src code reads
 * document.openClawModalLayers to suspend shortcuts and swipes. Returns the release function.
 */
export function openModalLayer(host: HTMLElement): () => void {
  setModalLayer(host, true);
  return () => setModalLayer(host, false);
}

function setModalLayer(host: HTMLElement, open: boolean): void {
  const doc = host.ownerDocument;
  const layers = (doc.openClawModalLayers ??= new Set<HTMLElement>());
  const wasOpen = layers.size > 0;
  layers.delete(host);
  if (open) {
    layers.add(host);
  }
  if (wasOpen !== layers.size > 0) {
    doc.defaultView?.dispatchEvent(
      new CustomEvent("openclaw:native-modal-state", { detail: { open: layers.size > 0 } }),
    );
  }
}
