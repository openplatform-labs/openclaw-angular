import { computed, type Signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createSettledRead } from "../../agents/state/settled-read";
import type { ConfigPageProps } from "./config-page-state";

export type ConfigReadInput = Pick<
  ConfigPageProps,
  | "configRead"
  | "configLoaded"
  | "configRecoveryError"
  | "onRetryConfig"
  | "configReadAccess"
  | "connected"
  | "loading"
>;

export type ConfigReadState =
  | { readonly kind: "ready" }
  | { readonly kind: "restricted" | "disconnected" | "loading"; readonly message: string }
  /** `retry` is null when the gateway refused the read: asking again cannot help. */
  | { readonly kind: "error"; readonly message: string; readonly retry: (() => void) | null };

/**
 * Whether the settings of a page can be shown. `displayReady` is true for sections that also work
 * without the configuration, such as appearance.
 */
export function createConfigReadState(
  input: () => ConfigReadInput,
  displayReady: () => boolean = () => false,
): Signal<ConfigReadState> {
  const read = createSettledRead(() => input().configRead);
  return computed((): ConfigReadState => {
    const config = input();
    if (displayReady()) {
      return { kind: "ready" };
    }
    if (config.configReadAccess === "denied") {
      return { kind: "restricted", message: t("configView.readRestricted") };
    }
    if (!config.connected && !config.configLoaded) {
      return { kind: "disconnected", message: t("configView.readDisconnected") };
    }
    if (config.configLoaded || config.configRecoveryError) {
      return { kind: "ready" };
    }
    const { pending, value, error } = read();
    if (pending) {
      return { kind: "loading", message: t("common.loading") };
    }
    const failure = error ?? (value?.ok === false ? new Error(value.error) : null);
    return failure
      ? {
          kind: "error",
          message: formatUiError(failure),
          retry: value?.ok === false && value.denied ? null : config.onRetryConfig,
        }
      : { kind: "ready" };
  });
}

/** For a part of a page that shows only how the read is going, such as the sidebar preferences. */
export function createConfigReadStatus(input: () => ConfigReadInput): Signal<ConfigReadState> {
  const state = createConfigReadState(input);
  return computed((): ConfigReadState => {
    const current = state();
    const { configLoaded, loading, configRead } = input();
    return current.kind === "ready" && !configLoaded && loading && !configRead
      ? { kind: "loading", message: t("common.loading") }
      : current;
  });
}

/**
 * Focus while a read is retried: the region holds it when the Retry button disappears, and gives it
 * to the next Retry button, unless the user moved on.
 */
export function createRetryFocus() {
  let held: { region: HTMLElement; href: string } | undefined;
  return {
    hold(this: void, region: HTMLElement): void {
      held = { region, href: region.ownerDocument.URL };
      region.focus({ preventScroll: true });
    },
    restore(this: void, retryButton: HTMLElement): void {
      requestAnimationFrame(() => {
        const focus = held;
        if (!focus || !retryButton.isConnected) {
          return;
        }
        held = undefined;
        const { ownerDocument } = focus.region;
        if (focus.href === ownerDocument.URL && ownerDocument.activeElement === focus.region) {
          retryButton.focus({ preventScroll: true });
        }
      });
    },
  };
}
