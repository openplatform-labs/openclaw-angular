/** A level of the effort menu without the note that it comes from the default. */
export function formatEffortLabel(label: string): string {
  return label.replace(/^Inherited:\s*/u, "");
}
