import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";

/** Whether the model of the session hears recordings itself, and which version of it says so. */
export type RecordingSupport = { readonly supported: boolean; readonly revision: string };

/**
 * What the model can do with a recording. Undefined while that is not certain, and for a session
 * whose files are on another machine. Port of `recording` in
 * ui/src/pages/chat/components/chat-composer-view.tsx.
 */
export function recordingSupport(
  controls: ChatComposerProps["composerControls"],
): RecordingSupport | undefined {
  const model = controls?.model;
  const catalog = model?.modelCatalogState;
  const session = model?.selectedSession;
  if (
    !model ||
    model.snapshot ||
    model.sessionRowCurrent === false ||
    model.modelSwitching ||
    model.modelSettingsPending ||
    !catalog?.hasSnapshot ||
    catalog.status !== "ready" ||
    session?.deviceFolder ||
    (session?.placement && session.placement.state !== "local")
  ) {
    return undefined;
  }
  return catalog.recording;
}
