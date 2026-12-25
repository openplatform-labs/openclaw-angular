import styles from "@ui/styles/lobster-pet.css";

/**
 * Adds the styles of the lobster to the page once. They go first in <head>, so that a page that
 * places a lobster wins over them. They are too large for the styles of a component, and drawings
 * outside Angular (lobster-pet-look.ts) need them as well.
 */
export function useLobsterStyles(): void {
  const id = "openclaw-lobster-styles";
  if (document.getElementById(id)) {
    return;
  }
  const element = document.createElement("style");
  element.id = id;
  element.textContent = styles;
  document.head.prepend(element);
}
