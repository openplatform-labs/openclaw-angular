import { computed, signal } from "@angular/core";
import type { LogbookModel } from "./logbook-state";

type Kind = "capture" | "standup" | "ask";
type Presentation = { readonly kind: Kind; readonly paused?: boolean };

/**
 * How the actions of a Logbook look while they run, from ui/src/pages/plugin/logbook-actions.ts. An
 * action stops showing when it ends, when another day is shown or when the reader leaves, whichever
 * comes first. The model itself still waits for the answer.
 */
export function createLogbookActions(model: LogbookModel, getRetired: () => Promise<void>) {
  const presentations = signal<readonly Presentation[]>([]);
  const pending = (kind: Kind) =>
    computed(() => presentations().some((presentation) => presentation.kind === kind));

  async function perform(
    kind: Kind,
    run: () => Promise<void> | undefined,
    paused?: boolean,
  ): Promise<void> {
    const routeLifetime = getRetired();
    const dayLifetime = model.dayRetired;
    const running = run();
    if (!running) {
      return;
    }
    const presentation = { kind, paused };
    presentations.update((shown) => [...shown, presentation]);
    try {
      await Promise.race([running, routeLifetime, dayLifetime]);
    } catch (error) {
      if (getRetired() === routeLifetime && model.dayRetired === dayLifetime) {
        model.reportError(error);
      }
    } finally {
      presentations.update((shown) => shown.filter((entry) => entry !== presentation));
    }
  }

  return {
    /** The status, with a capture change shown before the gateway has confirmed it. */
    status: computed(() => {
      const { status } = model.state;
      const paused = presentations().find((entry) => entry.paused !== undefined)?.paused;
      return status && paused !== undefined ? { ...status, capturePaused: paused } : status;
    }),
    capturePending: pending("capture"),
    standupPending: pending("standup"),
    askPending: pending("ask"),
    setCapturePaused: (paused: boolean) =>
      perform("capture", () => model.setCapturePaused(paused), paused),
    createStandup: (refresh: boolean) => perform("standup", () => model.standup(refresh)),
    ask: (question: string) => perform("ask", () => model.ask(question)),
  };
}

export type LogbookActions = ReturnType<typeof createLogbookActions>;
