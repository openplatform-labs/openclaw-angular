/** The last row that has a place on the page. Components around a row have no box of their own. */
export function lastRow(container: Element): HTMLElement | undefined {
  for (const child of [...container.children].toReversed()) {
    const { display } = getComputedStyle(child);
    const row = display === "contents" ? lastRow(child) : display === "none" ? undefined : child;
    if (row instanceof HTMLElement) {
      return row;
    }
  }
  return undefined;
}
