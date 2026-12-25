import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { ComposerStatusTone } from "./composer-status-band";

export type ComposerStatusLineProps = Pick<
  ChatComposerProps,
  | "disabledReason"
  | "disabledReasonAction"
  | "disabledReasonBusy"
  | "disabledReasonExpandable"
  | "disabledReasonTone"
>;

/** The one line above the composer that says what is wrong with it. */
export interface ComposerStatusLine {
  readonly text: string;
  readonly tone: ComposerStatusTone;
  readonly busy: boolean;
  readonly expandable: boolean;
  readonly dismissible: boolean;
  /** It says why nothing can be sent, so the text field refers to it. */
  readonly describesField: boolean;
  readonly action: ChatComposerProps["disabledReasonAction"];
}

/**
 * Why nothing can be sent comes first, then people that cannot be mentioned here, then what went
 * wrong with the dictation. Port of the status in
 * ui/src/pages/chat/components/chat-composer-view.tsx.
 */
export function resolveComposerStatusLine(
  props: ComposerStatusLineProps,
  errors: { readonly mention: string | null; readonly dictation: string | null },
): ComposerStatusLine | null {
  const { disabledReason } = props;
  if (disabledReason) {
    return {
      text: disabledReason,
      tone: props.disabledReasonTone ?? "danger",
      busy: props.disabledReasonBusy === true,
      expandable: props.disabledReasonExpandable === true,
      dismissible: false,
      describesField: true,
      action: props.disabledReasonAction,
    };
  }
  const text = errors.mention ?? errors.dictation;
  return text
    ? {
        text,
        tone: "danger",
        busy: false,
        expandable: false,
        dismissible: !errors.mention,
        describesField: false,
        action: undefined,
      }
    : null;
}
