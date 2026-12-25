import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import type { CatalogSessionMenuRequest } from "@ui/components/app-sidebar-session-catalogs.ts";
import type { AppSidebarSessionNavigationElement } from "@ui/components/app-sidebar-session-navigation.ts";
import type { SidebarCatalogSessionMutationScope } from "@ui/components/app-sidebar-session-types.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { showConfirmDialog } from "@ui/components/confirm-dialog.ts";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { registerSessionOrganizationSharedEnglish } from "@ui/i18n/locales/en-session-organization-shared.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { openExternalUrlSafe } from "@ui/lib/open-external-url.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodScopeAccess } from "@ui/lib/session-method-access.ts";
import { buildCatalogSessionKey, parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { resolveCatalogOriginalUrl } from "@ui/lib/sessions/catalog-original-url.ts";
import { openCatalogSessionInTerminal } from "@ui/lib/sessions/catalog-terminal.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { showToast } from "@ui/lib/toast.ts";
import { sameCatalogSession } from "./catalog-menu-state";

registerEnglishCatalog(registerSessionNavigationEnglish);
registerEnglishCatalog(registerSessionOrganizationSharedEnglish);

/** Replaces the logic of ui/src/components/app-sidebar-catalog-menu.runtime.tsx. */

export type CatalogSessionAction = "viewer" | "original" | "import" | "terminal" | "delete";

export type CatalogSessionActionItem = {
  id: CatalogSessionAction;
  label: string;
  danger: boolean;
  /** Why the action cannot run now. The menu shows it. */
  disabledReason: string | undefined;
};

export type CatalogSessionHost = Pick<
  AppSidebarSessionNavigationElement,
  | "activeRouteId"
  | "basePath"
  | "getRouteSessionKey"
  | "onNavigate"
  | "prepareSessionNavigation"
  | "sessionDataContext"
  | "terminalAvailable"
> & {
  readonly sessionData: Pick<
    AppSidebarSessionNavigationElement["sessionData"],
    | "beginSessionMutation"
    | "isSessionMutationScopeCurrent"
    | "archiveSessionCatalog"
    | "importSessionCatalog"
    | "sessionScopeGeneration"
  >;
};

/** The actions a catalog session offers now, in menu order. */
export function catalogSessionActions(
  host: CatalogSessionHost,
  menu: CatalogSessionMenuRequest,
): CatalogSessionActionItem[] {
  const items: CatalogSessionActionItem[] = [item("viewer", t("chat.catalog.openInOpenClaw"))];
  if (menu.key.catalogId === "openclaw") {
    items.push(
      item(
        "original",
        t("chat.catalog.openOriginal"),
        resolveCatalogOriginalUrl(menu.originalUrl)
          ? undefined
          : t("chat.catalog.originalUnavailable"),
      ),
    );
  }
  if (canImportCatalogSession(host)) {
    items.push(item("import", t("chat.catalog.importToOpenClaw")));
  }
  items.push(
    item(
      "terminal",
      t("chat.catalog.openInTerminal"),
      menu.canOpenTerminal && host.terminalAvailable
        ? undefined
        : t("chat.catalog.terminalUnavailable"),
    ),
  );
  if (menu.canDelete) {
    items.push({ ...item("delete", t("chat.catalog.deleteSession")), danger: true });
  }
  return items;
}

/** Runs an action after checking again whether it is allowed. */
export async function runCatalogSessionAction(
  host: CatalogSessionHost,
  action: CatalogSessionAction,
  menu: CatalogSessionMenuRequest,
): Promise<void> {
  switch (action) {
    case "viewer":
      openCatalogSessionInViewer(host, menu);
      return;
    case "original": {
      const url = resolveCatalogOriginalUrl(menu.originalUrl);
      if (url) {
        openExternalUrlSafe(url);
      }
      return;
    }
    case "terminal":
      if (menu.canOpenTerminal && host.terminalAvailable) {
        openCatalogSessionInTerminal(host, menu.key, menu.agentId);
      }
      return;
    case "import":
      if (canImportCatalogSession(host)) {
        await importSession(host, menu);
      }
      return;
    case "delete":
      if (menu.canDelete) {
        await deleteSession(host, menu);
      }
  }
}

export function openCatalogSessionInViewer(
  host: CatalogSessionHost,
  menu: Pick<
    CatalogSessionMenuRequest,
    "key" | "agentId" | "navigation" | "profileRelation" | "routeId"
  >,
): void {
  const { pathname } = menu.navigation;
  if (pathname) {
    host.prepareSessionNavigation(
      buildCatalogSessionKey(menu.key, menu.agentId),
      pathname,
      menu.profileRelation,
    );
  }
  host.onNavigate?.(menu.routeId, menu.navigation);
}

export function canImportCatalogSession(host: CatalogSessionHost): boolean {
  const { snapshot } = host.sessionDataContext.gateway;
  return (
    snapshot.phase === "connected" &&
    readSessionMethodScopeAccess(snapshot.hello?.auth, {
      method: "sessions.catalog.import",
      requiredScope: "operator.write",
    }).allowed
  );
}

async function importSession(
  host: CatalogSessionHost,
  menu: CatalogSessionMenuRequest,
): Promise<void> {
  const scope = beginCatalogMutation(host);
  if (!scope) {
    return;
  }
  const displayName = truncateUtf16Safe(menu.displayName?.trim() ?? "", 500);
  try {
    const result = await host.sessionData.importSessionCatalog(scope, {
      ...menu.key,
      agentId: menu.agentId,
      ...(displayName ? { displayName } : {}),
      ...(menu.profileRelation ? { profileRelation: menu.profileRelation } : {}),
    });
    if (!result || !isCurrent(host, scope)) {
      return;
    }
    const { complete, importedItems, sessionKey } = result;
    showToast({
      severity: complete && importedItems > 0 ? "success" : undefined,
      message: t(
        !complete
          ? "chat.catalog.importIncomplete"
          : importedItems === 0
            ? "chat.catalog.importUnchanged"
            : "chat.catalog.importComplete",
        { count: String(importedItems) },
      ),
      actionLabel: t("chat.catalog.openImportedSession"),
      onAction: () => {
        if (!isCurrent(host, scope)) {
          return;
        }
        const target = sessionNavigationTarget({
          context: scope.context,
          face: "chat",
          sessionKey,
          agentId: menu.agentId,
          exactKey: true,
        });
        host.onNavigate?.("chat", { ...target.options, search: "", hash: "" });
      },
    });
  } catch (error) {
    if (isCurrent(host, scope)) {
      showToast({ severity: "error", message: formatUiError(error) });
    }
  }
}

async function deleteSession(
  host: CatalogSessionHost,
  menu: CatalogSessionMenuRequest,
): Promise<void> {
  const scope = beginCatalogMutation(host);
  if (!scope) {
    return;
  }
  try {
    const confirmed = await showConfirmDialog({
      title: t("chat.catalog.deleteSessionTitle"),
      message: t("chat.catalog.deleteSessionConfirm"),
      details: menu.name,
      confirmLabel: t("chat.catalog.deleteSession"),
      danger: true,
      signal: scope.signal,
    });
    if (!isCurrent(host, scope)) {
      showToast({
        severity: "error",
        message: t("sessionsView.deleteSessionStale", { session: menu.name }),
      });
      return;
    }
    if (!confirmed) {
      return;
    }
    await host.sessionData.archiveSessionCatalog(scope, {
      ...menu.key,
      agentId: menu.agentId,
      confirmNoOtherRunner: true,
    });
    if (isCurrent(host, scope)) {
      leaveDeletedSession(host, menu);
    }
  } catch (error) {
    showToast({ severity: "error", message: formatUiError(error) });
  }
}

function leaveDeletedSession(host: CatalogSessionHost, menu: CatalogSessionMenuRequest): void {
  const open = parseCatalogSessionKey(host.getRouteSessionKey());
  if (host.activeRouteId === "chat" && open && sameCatalogSession(open, menu.key)) {
    host.onNavigate?.("chat", {
      pathname: pathForRoute("chat", host.basePath),
      search: "",
      hash: "",
    });
  }
}

function beginCatalogMutation(host: CatalogSessionHost): SidebarCatalogSessionMutationScope | null {
  const scope = host.sessionData.beginSessionMutation();
  return scope && { ...scope, catalogGeneration: host.sessionData.sessionScopeGeneration };
}

/** Another connection, agent or catalog scope retires what was started before it. */
function isCurrent(host: CatalogSessionHost, scope: SidebarCatalogSessionMutationScope): boolean {
  return (
    host.sessionData.isSessionMutationScopeCurrent(scope) &&
    scope.catalogGeneration === host.sessionData.sessionScopeGeneration
  );
}

function item(
  id: CatalogSessionAction,
  label: string,
  disabledReason?: string,
): CatalogSessionActionItem {
  return { id, label, danger: false, disabledReason };
}
