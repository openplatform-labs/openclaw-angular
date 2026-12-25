import { registerBrowserEnglish } from "@ui/i18n/locales/en-browser.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { BrowserController } from "./browser-panel";

registerEnglishCatalog(registerBrowserEnglish);

/** The first line of an error is for people, the rest has the details. */
export function splitError(text: string): { summary: string; details: string } {
  const [summary = "", ...details] = text.split("\n");
  return { summary, details: details.join("\n") };
}

/** Without a page, the error takes its place instead of a note above it. */
export function errorFillsPanel(browser: BrowserController, mobile: boolean): boolean {
  return !mobile && !browser.native.activeTab && !browser.view && Boolean(browser.errorText);
}

export type BrowserNote =
  | { tone: "danger"; summary: string; details: string; retry: boolean }
  | { tone: "info"; summary: string };

export function readNote(browser: BrowserController, mobile: boolean): BrowserNote | null {
  if (browser.errorText) {
    return errorFillsPanel(browser, mobile)
      ? null
      : { tone: "danger", ...splitError(browser.errorText), retry: browser.tabCheckFailed };
  }
  return browser.noticeText ? { tone: "info", summary: browser.noticeText } : null;
}

export type BrowserSignIn = {
  title: string;
  hint: string | null;
  sending: boolean;
  /** The page that waits for the sign-in is on screen, so it can be handed back to the agent. */
  handBack: { disabled: boolean } | null;
};

/** The agent asks the person to sign in. Null while another tab is on screen. */
export function readSignIn(browser: BrowserController): BrowserSignIn | null {
  const { login, loginTab, activeTargetId, controlling, view } = browser;
  if (!login) {
    return null;
  }
  const here = activeTargetId === loginTab?.id || activeTargetId === login.tab.targetId;
  if (!here && loginTab) {
    return null;
  }
  const shown = view?.targetId === activeTargetId;
  const site = here && view && shown ? URL.parse(view.url)?.host : undefined;
  const sending = login.sending === true;
  return {
    title: site ? t("browser.signInTo", { site }) : t("browser.signIn"),
    hint: controlling
      ? t("browser.signInRelease")
      : login.releaseElsewhere
        ? t("browser.signInReleaseOther")
        : null,
    sending,
    handBack:
      here && loginTab && !loginTab.urlUnavailableReason
        ? { disabled: controlling || !shown || sending }
        : null,
  };
}

/** What the viewport shows. `action` names the button below an empty state. */
export type BrowserContent =
  | { kind: "native" }
  | { kind: "page" }
  | { kind: "loading" }
  | { kind: "status"; text: string }
  | {
      kind: "empty";
      heading: string;
      description: string;
      details?: string;
      action?: { kind: "retry" | "start"; label: string; disabled: boolean };
    };

export function readContent(
  browser: BrowserController,
  options: { mobile: boolean; emptyText: () => string },
): BrowserContent {
  const { mobile, emptyText } = options;
  const { view, loading, errorText, unavailableTabText } = browser;
  const native = Boolean(browser.native.activeTab);
  const empty = (description: string) =>
    ({ kind: "empty", heading: t("chat.sidePanel.browser"), description }) as const;
  if (native && browser.mode === "interact") {
    return { kind: "native" };
  }
  if (errorText && errorFillsPanel(browser, mobile)) {
    const { summary, details } = splitError(errorText);
    const label = browser.errorRetry
      ? "common.retry"
      : browser.running === false && !browser.host.fixedTab
        ? "browser.start"
        : "common.refresh";
    return {
      kind: "empty",
      heading: t("browser.loadFailed"),
      description: summary,
      details,
      action: { kind: "retry", label: t(label), disabled: loading },
    };
  }
  if (!native && browser.running === false && !loading) {
    return {
      ...empty(t("browser.notRunning")),
      action: browser.host.fixedTab
        ? undefined
        : { kind: "start", label: t("browser.start"), disabled: false },
    };
  }
  if (view) {
    return { kind: "page" };
  }
  if (unavailableTabText) {
    return mobile ? { kind: "status", text: unavailableTabText } : empty(unavailableTabText);
  }
  if (browser.screenshotUnavailable) {
    return empty(t("browser.previewUnavailable"));
  }
  return loading ? { kind: "loading" } : empty(emptyText());
}

export type BrowserToolbarView = ReturnType<typeof readToolbar>;

export function readToolbar(browser: BrowserController, mobile: boolean) {
  const { host, view, urlDraft, evaluateUnavailable, controlling, activeTargetId } = browser;
  const native = browser.native.activeTab;
  const activeTab = browser.tabs.find((tab) => tab.id === activeTargetId);
  const activeUrl = native?.url || view?.metrics?.url || view?.url || activeTab?.url || "";
  const hasView = Boolean(native || view);
  const sessionScoped = host.dashboardTarget?.sessionScoped === true;
  const stopping = native ? native.loading : browser.passkeyPending;
  /** The address is not the one of the page, so the button beside it goes there. */
  const edited = Boolean(urlDraft.trim()) && (browser.pendingNewTab || urlDraft !== activeUrl);
  const profile = !native && !host.fixedTab && !sessionScoped && browser.operations.route?.profile;
  return {
    activeUrl,
    hasView,
    edited,
    favicon: native?.favicon || activeTab?.favicon,
    addressDisabled: Boolean(host.fixedTab && !activeTargetId),
    profile: profile ? { name: profile, title: t("browser.profile", { profile }) } : null,
    backDisabled: native ? !native.canGoBack : !hasView || evaluateUnavailable,
    forwardDisabled: native ? !native.canGoForward : !hasView || evaluateUnavailable,
    load: {
      icon: edited ? "arrowRight" : stopping ? "x" : "refresh",
      label: t(edited ? "browser.go" : stopping ? "browser.stop" : "browser.reload"),
      busy: !edited && !native && browser.loading,
      disabled: !edited && !activeTargetId,
      dismissesPasskey: !native && browser.passkeyPending,
    } as const,
    control:
      controlling || (!native && activeTargetId && browser.controlAvailable && !sessionScoped)
        ? ({
            icon: controlling ? "bot" : "hand",
            label: t(controlling ? "browser.releaseControl" : "browser.takeControl"),
            hint: t(controlling ? "browser.releaseControlHint" : "browser.takeControlHint"),
          } as const)
        : null,
    canOpenTab: !host.fixedTab,
    download: sessionScoped
      ? null
      : { pending: browser.download.pending, available: browser.download.available },
    inspectUnavailable: !native && evaluateUnavailable,
    mobile,
  };
}
