/** Focuses a Carbon control. One that is new or was just enabled takes the focus only once drawn. */
export async function focusWhenDrawn(
  control: (HTMLElement & { updateComplete?: Promise<unknown> }) | null | undefined,
): Promise<void> {
  await control?.updateComplete;
  control?.focus();
}
