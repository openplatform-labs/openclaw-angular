import { computed, type Signal } from "@angular/core";
import type { BackgroundPreference } from "@openclaw/gateway-protocol/schema/background-preferences";
import type { ApplicationContext } from "@ui/app/context.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";

export type SessionBackgroundSurface = "new-session" | "session" | "preview";

/** What is to be painted there. Undefined while the preference is not known. */
export function backgroundSourceForSurface(
  preference: BackgroundPreference | undefined,
  surface: SessionBackgroundSurface,
): BackgroundPreference["source"] | undefined {
  if (!preference) {
    return undefined;
  }
  const enabled =
    surface === "preview" ||
    (surface === "new-session" ? preference.showOnNewSession : preference.showInSessions);
  return enabled && preference.visibility > 0 ? preference.source : { kind: "none" };
}

/** Whether the user wants a background on this surface. Call it in an injection context. */
export function createBackgroundActivation(props: {
  context: () => ApplicationContext | null | undefined;
  surface: () => SessionBackgroundSurface;
  presented?: () => boolean;
  preferenceOverride?: () => BackgroundPreference | undefined;
}): Signal<boolean> {
  const background = subscribableSignal(
    () => props.context()?.theme,
    (theme) => theme.settings.background,
  );
  return computed(() => {
    const surface = props.surface();
    const preference =
      (surface === "preview" ? props.preferenceOverride?.() : undefined) ?? background();
    const source = backgroundSourceForSurface(preference, surface);
    return props.presented?.() !== false && source !== undefined && source.kind !== "none";
  });
}
