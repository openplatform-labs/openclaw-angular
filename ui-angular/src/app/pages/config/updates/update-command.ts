import { computed, linkedSignal } from "@angular/core";
import type { UpdatesViewProps } from "@ui/pages/config/updates-types.ts";

type CommandInput = Pick<UpdatesViewProps, "captureCommandPresentation" | "commandScope">;

/**
 * A command of the updates page. It counts as pending until it settles, the page moves on or the
 * gateway changes. The command itself goes on.
 */
export function createUpdateCommand(input: () => CommandInput) {
  const shown = linkedSignal<object | undefined, { readonly key: string } | null>({
    source: computed(() => input().commandScope),
    computation: () => null,
  });
  return {
    /** The key of the pending command. */
    pending: () => shown()?.key ?? null,
    /** Reports only the failure of a command that is still shown. */
    async run(
      this: void,
      key: string,
      start: () => Promise<unknown>,
      onError: (error: unknown) => void = () => undefined,
    ): Promise<void> {
      const view = input().captureCommandPresentation();
      const command = { key };
      shown.set(command);
      try {
        await Promise.race([start(), view.retired]);
      } catch (error) {
        if (view.isCurrent() && shown() === command) {
          onError(error);
        }
      } finally {
        shown.update((current) => (current === command ? null : current));
      }
    },
  };
}
