import { computed, DestroyRef, effect, inject, linkedSignal, type Signal } from "@angular/core";
import {
  readAvatarGatewayContext,
  registerAvatarGatewayReset,
} from "@ui/lib/identity-avatar-context.ts";
import { recordAvatarImageError, retainAvatarImageUrl } from "@ui/lib/identity-avatar-loader.ts";
import {
  resolveIdentityAvatarView,
  type IdentityAvatarView,
} from "@ui/lib/identity-avatar-view.ts";
import type { IdentityAvatarInput } from "@ui/lib/identity-avatar.ts";
import { profileDirectory } from "@ui/lib/profile-directory.ts";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import { createSharedOwnerProjection } from "@ui/lib/reactive/shared-owner-projection.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";

/** The gateway and the sign-in that pictures come from. Read it where a picture is resolved. */
export const avatarGateway = projectSource(null, {
  read: readAvatarGatewayContext,
  subscribe: (_source, notify) => registerAvatarGatewayReset(notify),
  equality: "revision",
});

const projectDirectory = createSharedOwnerProjection(
  (directory: ReturnType<typeof profileDirectory>) => directory,
);

/**
 * The picture and the initials of a person. A profile that arrives without a picture gets the one
 * from the profile directory. Call it in an injection context.
 */
export function identityAvatarView(
  identity: () => IdentityAvatarInput,
  cachedOnly: () => boolean = () => false,
): Signal<IdentityAvatarView> {
  const gateway = inject(APPLICATION_CONTEXT, { optional: true })?.gateway;
  return computed(() => {
    avatarGateway.read();
    const input = identity();
    const known =
      gateway && input.identity?.type === "profile" && !input.profileAvatarUrl?.trim()
        ? projectDirectory(profileDirectory(gateway)).read().avatarIdentity(input)
        : input;
    return resolveIdentityAvatarView(known, cachedOnly());
  });
}

type Source = string | Promise<string | null>;
type Picture = {
  readonly source: Source;
  readonly url: string | null;
  readonly state: "pending" | "loaded" | "failed";
};

export type AvatarState = Picture["state"] | "none";

/**
 * What an avatar shows of its picture:
 *
 *     @if (picture.shown()) {
 *       <img alt="" decoding="async" referrerpolicy="no-referrer" [attr.src]="picture.src()"
 *         (load)="picture.loaded()" (error)="picture.failed()" />
 *     }
 *
 * The `<img>` stays while its address changes. Call it in an injection context.
 */
export function avatarPicture(view: () => { imageUrl: Source | null; pending: boolean }) {
  const source = computed(() => view().imageUrl || null);
  const picture = linkedSignal<Source | null, Picture | null>({
    source,
    computation: (next, previous) => {
      const current = previous?.value;
      if (next === null || current?.source === next) {
        return next === null ? null : (current ?? null);
      }
      if (typeof next !== "string") {
        return { source: next, url: null, state: "pending" };
      }
      // The same image, now by its address instead of by the load that led to it.
      return current?.url === next
        ? { ...current, source: next }
        : { source: next, url: next, state: "loaded" };
    },
  });

  let release: (() => void) | undefined;
  effect((onCleanup) => {
    const current = source();
    // First the new image, because both may be the same one.
    const retained = retainAvatarImageUrl(current);
    release?.();
    release = retained;
    if (current === null || typeof current === "string") {
      return;
    }
    let active = true;
    onCleanup(() => (active = false));
    void current.then((url) => {
      if (active) {
        picture.set({ source: current, url, state: url ? "loaded" : "failed" });
      }
    });
  });
  inject(DestroyRef).onDestroy(() => release?.());

  const finish = (state: "loaded" | "failed") =>
    picture.update((current) => current && { ...current, state });
  return {
    shown: computed(() => picture() !== null),
    src: computed(() => picture()?.url ?? null),
    state: computed((): AvatarState => picture()?.state ?? (view().pending ? "pending" : "none")),
    loaded: () => finish("loaded"),
    failed: () => {
      recordAvatarImageError(source());
      finish("failed");
    },
  };
}
