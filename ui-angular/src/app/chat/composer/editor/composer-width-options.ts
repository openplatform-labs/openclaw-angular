export type ComposerWidthOptions = {
  chatMessageMaxWidth?: string | null;
  /** Without it the width is fixed. Undefined goes back to the setting. */
  onComposerWidthChange?: (value: string | undefined) => void;
  getTranscriptElement?: () => HTMLElement | null;
};

// Registered, so that its computed value is in pixels.
try {
  CSS.registerProperty({
    name: "--chat-thread-inline-inset",
    syntax: "<length>",
    inherits: true,
    initialValue: "0px",
  });
} catch {
  // Already registered, or not supported.
}

const pixels = (style: CSSStyleDeclaration, property: string) =>
  Number.parseFloat(style.getPropertyValue(property)) || 0;

/** The width for messages, without the details beside them. */
export function transcriptColumnWidth(transcript: HTMLElement): number {
  const style = getComputedStyle(transcript);
  const column = transcript.clientWidth - pixels(style, "--chat-details-space");
  return column - 2 * pixels(style, "--chat-thread-inline-inset");
}
