import { readInlineToolExpansion } from "@ui/pages/chat/chat-activity-segments.ts";

/**
 * Substitute for ui/src/pages/chat/chat-inline-command-presentation.ts. The Solid module also
 * carries the tool-card views; Angular views import those components themselves, so only the
 * disclosure policy that the engine reads is left.
 */
export type InlineCommandPresentation = {
  readInlineToolExpansion: typeof readInlineToolExpansion;
};

export type InlineCommandDisclosurePolicy = InlineCommandPresentation;

export async function inlineCommandPresentation(): Promise<InlineCommandPresentation> {
  return { readInlineToolExpansion };
}
