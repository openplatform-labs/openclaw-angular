import {
  computed,
  DestroyRef,
  inject,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from "@angular/core";
import type { SetupAutoCandidate } from "@ui/pages/custodian/custodian-auto-setup.ts";
import type { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import type { CustodianMessage } from "@ui/pages/custodian/transcript.ts";

type Kind = "verification" | "wizard" | "cancellation" | "session";

export type CustodianSetupActions = {
  /** Checks a detected model. */
  readonly verifying: Signal<boolean>;
  readonly answering: Signal<boolean>;
  readonly cancelling: Signal<boolean>;
  activate(this: void, candidate: SetupAutoCandidate): void;
  retry(this: void): void;
  signIn(this: void): void;
  answer(this: void, value: unknown): void;
  cancel(this: void): void;
};

export type CustodianSessionActions = {
  readonly sending: Signal<boolean>;
  send(this: void): void;
  retry(this: void): void;
  sendEventNudge(this: void): void;
  answerQuestion(this: void, message: CustodianMessage, label: string): void;
  dismissQuestion(this: void, message: CustodianMessage): void;
  answerWizardStep(this: void, message: CustodianMessage, value: unknown): void;
  cancelWizardStep(this: void, message: CustodianMessage): void;
};

export type CustodianActions = {
  readonly setup: CustodianSetupActions;
  readonly session: CustodianSessionActions;
};

/**
 * Commands of one visible conversation. A command shows as running until it settles, its
 * session moves on, or `retire` is called for another store. Its failure is reported only
 * while it is still the current one. Call it in an injection context.
 */
export function createCustodianActions(getStore: () => CustodianSessionStore) {
  // Commands of one kind can overlap, so each keeps a count instead of a flag.
  const running: Record<Kind, WritableSignal<number>> = {
    verification: signal(0),
    wizard: signal(0),
    cancellation: signal(0),
    session: signal(0),
  };
  const isRunning = (kind: Kind) => computed(() => running[kind]() > 0);
  const lifetimes = new Set<() => void>();
  const retire = () => lifetimes.forEach((resolve) => resolve());
  inject(DestroyRef).onDestroy(retire);

  async function run(kind: Kind, command: (source: CustodianSessionStore) => Promise<unknown>) {
    const currentStore = () => untracked(getStore);
    const source = currentStore();
    const setup = source.autoSetup;
    const pending = command(source);
    const currentEpoch = () => (kind === "session" ? source.operationEpoch : setup.operationEpoch);
    const epoch = currentEpoch();
    const lifetime = Promise.withResolvers<void>();
    const isCurrent = () =>
      currentStore() === source &&
      currentEpoch() === epoch &&
      (kind === "session" || !setup.dismissed);
    const isWorking = () => {
      if (kind === "session") {
        return source.sending;
      }
      const phase = setup.wizard.state;
      if (kind === "verification") {
        return setup.pending;
      }
      if (kind === "cancellation") {
        return phase.phase !== "idle";
      }
      return setup.pending || phase.phase === "starting" || (phase.phase === "step" && phase.busy);
    };
    const release = () => {
      if (!isCurrent() || !isWorking()) {
        lifetime.resolve();
      }
    };
    lifetimes.add(lifetime.resolve);
    const stop = source.subscribe(release);
    release();
    const presented = isCurrent() && isWorking();
    if (presented) {
      running[kind].update((count) => count + 1);
    }
    try {
      await Promise.race([pending, lifetime.promise]);
    } catch (error) {
      if (isCurrent()) {
        (kind === "session" ? source : setup).reportError(error);
      }
    } finally {
      stop();
      lifetimes.delete(lifetime.resolve);
      if (presented) {
        running[kind].update((count) => count - 1);
      }
    }
  }

  const setup: CustodianSetupActions = {
    verifying: isRunning("verification"),
    answering: isRunning("wizard"),
    cancelling: isRunning("cancellation"),
    activate: (candidate) =>
      void run("verification", (source) => source.autoSetup.activate(candidate)),
    retry: () => void run("verification", (source) => source.autoSetup.retry()),
    signIn: () => void run("wizard", (source) => source.autoSetup.signIn()),
    answer: (value) => void run("wizard", (source) => source.autoSetup.answerWizard(value)),
    cancel: () => void run("cancellation", (source) => source.autoSetup.cancelWizard()),
  };
  const session: CustodianSessionActions = {
    sending: isRunning("session"),
    send: () => void run("session", (source) => source.send()),
    retry: () => void run("session", (source) => source.retry()),
    sendEventNudge: () => void run("session", (source) => source.sendEventNudge()),
    answerQuestion: (message, label) =>
      void run("session", (source) => source.answerQuestion(message, label)),
    dismissQuestion: (message) => void run("session", (source) => source.dismissQuestion(message)),
    answerWizardStep: (message, value) =>
      void run("session", (source) => source.answerWizardStep(message, value)),
    cancelWizardStep: (message) =>
      void run("session", (source) => source.cancelWizardStep(message)),
  };
  const actions: CustodianActions = { setup, session };
  return { actions, retire };
}
