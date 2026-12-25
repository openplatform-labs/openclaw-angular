import { computed, DestroyRef, effect, inject, untracked, type Signal } from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { GatewayConnectionSnapshot } from "@ui/lib/gateway-connection-lifecycle.ts";
import { subscribeCiGatewayUpdates } from "@ui/pages/chat/components/chat-ci-gateway-updates.ts";
import { createDocumentVisibility } from "../../../../shared/content/platform";

/** Which pull request a CI panel is about, and whether it is on screen. */
export interface CiSource {
  readonly gateway: Signal<ApplicationGateway | undefined>;
  readonly pullRequest: Signal<ControlUiSessionPullRequest | undefined>;
  readonly sessionKey: Signal<string>;
  /** `shown` of a checks disclosure, or a page of the pull request menu. */
  readonly visible: Signal<boolean>;
  /** Closes the panel, because the row belongs to another session now. */
  readonly close?: () => void;
}

const STOPPED: GatewayConnectionSnapshot = { client: null, phase: "stopped" };

/** The part of the two CI panels that decides when to read and when an answer is out of date. */
export interface CiSourceOwner {
  readonly kind: "details" | "automation";
  readonly target: () => string;
  /** Closes the panel when one of these names something else. */
  readonly session: () => readonly string[];
  /** True when what was read belongs to an earlier connection. */
  transition(
    snapshot: GatewayConnectionSnapshot | ApplicationGatewaySnapshot,
    gateway: ApplicationGateway | undefined,
  ): boolean;
  reset(): void;
  show(): void;
  hide(): void;
  dispose(): void;
  bind?(gateway: ApplicationGateway): () => void;
}

export interface CiSourceBinding {
  readonly visible: Signal<boolean>;
  readonly isActive: () => boolean;
  /** Applies inputs that changed since the last effect, before the user acts on what is shown. */
  sync(): void;
}

/** Port of ui/src/pages/chat/components/chat-ci-disclosure.ts and of what both panels repeat. */
export function bindCiSource(source: CiSource, owner: CiSourceOwner): CiSourceBinding {
  const documentVisible = createDocumentVisibility();
  const visible = computed(() => source.visible() && documentVisible());
  const target = computed(owner.target);
  let bound: { gateway: ApplicationGateway | undefined } | undefined;
  let boundTarget: string | undefined;
  let boundSession: readonly string[] = [];
  let stop = () => {};
  let active = true;

  const readSoon = () =>
    queueMicrotask(() => {
      if (active && untracked(visible)) {
        owner.show();
      }
    });
  const bind = (gateway: ApplicationGateway | undefined) => {
    stop();
    bound = { gateway };
    owner.transition(gateway?.snapshot ?? STOPPED, gateway);
    owner.reset();
    const stopUpdates =
      gateway &&
      subscribeCiGatewayUpdates(gateway, owner.kind, (snapshot) => {
        if (owner.transition(snapshot, gateway)) {
          owner.reset();
          readSoon();
        }
      });
    const stopOwner = gateway && owner.bind?.(gateway);
    stop = () => {
      stopUpdates?.();
      stopOwner?.();
    };
  };
  const sync = () =>
    untracked(() => {
      const gateway = source.gateway();
      if (!bound || bound.gateway !== gateway) {
        bind(gateway);
      }
      const nextTarget = target();
      if (nextTarget === boundTarget) {
        return;
      }
      const nextSession = owner.session();
      if (boundSession.some((part, index) => part && part !== nextSession[index])) {
        source.close?.();
      }
      boundTarget = nextTarget;
      boundSession = nextSession;
      owner.reset();
    });

  effect(() => {
    source.gateway();
    target();
    visible();
    untracked(() => {
      sync();
      if (visible()) {
        owner.show();
      } else {
        owner.hide();
      }
    });
  });
  inject(DestroyRef).onDestroy(() => {
    active = false;
    stop();
    owner.dispose();
  });
  return { visible, isActive: () => active, sync };
}
