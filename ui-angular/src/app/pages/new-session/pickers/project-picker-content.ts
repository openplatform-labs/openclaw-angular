import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { foldSearchCase } from "@openclaw-src/shared/search-case.js";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { findBrowsableDeviceFolderHost } from "@ui/pages/new-session/device-placement.ts";
import type { ProjectBrowserFocus } from "@ui/pages/new-session/draft-place-browser.ts";
import { isKnownWorkspacePath, parentFolderDisplayName } from "@ui/pages/new-session/path.ts";
import { disambiguate } from "@ui/pages/new-session/place-labels.ts";
import { projectCloneInput } from "@ui/pages/new-session/project-chip.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { PlaceBrowserPanel } from "../../../shared/session-actions/views/place-browser-panel";
import { Button } from "../../../shared/ui/button";
import { HeaderSearch, HeaderSearchField } from "../../../shared/ui/header-search";
import { iconFor } from "../../../shared/ui/icons";
import { injectPickerNavigation } from "../places/picker-navigation";
import { createPlaceBrowser } from "../places/place-browser";
import { createReadState } from "../places/read-state";
import { DevicePathEntry } from "./device-path-entry";
import { PickerOption } from "./picker-option.directive";
import { PickerScroll } from "./picker-scroll.directive";
import { PickerSearch } from "./picker-search.directive";
import { PickerSkeleton } from "./picker-skeleton";
import type { ProjectState } from "./project-chip";
import { ProjectFocus } from "./project-focus.directive";
import { ProjectRowIcon } from "./project-icon";
import { createProjectRegistration } from "./project-registration";
import { MenuItemIcon, SessionMenuItem, type SessionMenuItemData } from "./session-menu-item";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const fold = (text: string) => foldSearchCase(text).normalize("NFC");

/** The panel of the project picker: recent folders, projects, repositories, and a folder browser. */
@Component({
  selector: "app-project-picker-content",
  imports: [
    Button,
    DevicePathEntry,
    HeaderSearch,
    HeaderSearchField,
    IconDirective,
    MenuHeading,
    MenuItemIcon,
    PickerOption,
    PickerScroll,
    PickerSearch,
    PickerSkeleton,
    PlaceBrowserPanel,
    ProjectFocus,
    ProjectRowIcon,
    SessionMenuItem,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./project-picker-content.html",
  styleUrl: "./styles/project-picker.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectPickerContent {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  readonly state = input.required<ProjectState>();
  readonly nativeTerminal = input(false);
  readonly focus = input<ProjectBrowserFocus>();

  private readonly navigation = injectPickerNavigation();
  protected readonly formatUiError = formatUiError;
  protected readonly icons = {
    book: iconFor("book"),
    chevron: iconFor("chevronRight"),
    folder: iconFor("folder"),
    github: iconFor("github"),
  };

  protected readonly mode = computed((): "path" | "browser" | "list" => {
    const { place } = this.params();
    if (place.browser.devicePathEntryOpen || (this.nativeTerminal() && place.terminalOnNode)) {
      return "path";
    }
    return place.browser.browserOpen ? "browser" : "list";
  });
  protected readonly locked = computed(() => {
    const { pendingPlacement, submitting } = this.params();
    return submitting || pendingPlacement;
  });
  private readonly deviceBrowse = computed(() => {
    const { place } = this.params();
    return place.deviceFolderAvailable && place.isAdmin()
      ? findBrowsableDeviceFolderHost(place.deviceId, place.devices())
      : undefined;
  });

  protected readonly view = computed(() => {
    const { context, place } = this.params();
    const { browser } = place;
    const query = browser.projectQuery.trim();
    const allows = (method: "projects.searchRemote" | "sessions.create") =>
      !this.nativeTerminal() &&
      canCallGatewayMethod(context?.gateway.snapshot, method, "operator.write");
    return {
      workspace: place.workspacePath(),
      cloneInput: projectCloneInput(browser.projectQuery),
      query,
      searchable: allows("projects.searchRemote"),
      addable: allows("sessions.create"),
      isAdmin: place.isAdmin(),
      canWrite: place.canWrite(),
      canBrowse: place.browseAvailable(),
      browseNeedsAdmin: !place.browseAvailable() && !place.isAdmin(),
      adminHint:
        (this.nativeTerminal() || browser.projects.length === 0) &&
        place.canWrite() &&
        !place.isAdmin(),
      ready: browser.projectsReady,
      loading: browser.projectsLoading,
      error: browser.projectCatalogError,
      noneShared: !place.canWrite() && browser.projects.length === 0,
    };
  });
  protected readonly showWorkspace = computed(
    () => Boolean(this.view().workspace) && this.state().showWorkspace,
  );

  /** Above the lists, for a session that does not run on the Gateway. */
  protected readonly placeItems = computed((): readonly SessionMenuItemData[] => {
    const { place } = this.params();
    if (this.view().query) {
      return [];
    }
    const items: SessionMenuItemData[] = [];
    if (place.remotePlacement) {
      items.push({
        value: "new-workspace",
        label: t("newSession.newWorkspace"),
        icon: this.icons.folder,
        title: t("newSession.newWorkspaceDescription"),
        checked: place.freshWorkspace,
        onSelect: () => this.params().place.selectNewWorkspace(),
      });
    }
    if (place.deviceFolderOffered) {
      const reason = place.deviceFolderRuntimeUnsupportedReason;
      const device = place.devices().find((entry) => entry.deviceId === place.deviceId);
      items.push({
        value: "device-folder",
        label: t("newSession.deviceFolderOn", { device: device?.label ?? place.deviceId }),
        icon: this.icons.folder,
        sub: reason ? t("newSession.deviceFolderModelUnsupported") : undefined,
        disabled: Boolean(reason),
        title: reason ?? t("newSession.deviceFolderDescription"),
        checked: Boolean(place.deviceFolder),
        hasSubmenu: true,
        keepOpen: true,
        onSelect: () => this.browseDevice(),
      });
    }
    return items;
  });
  protected readonly workspaceItem = computed((): SessionMenuItemData => {
    const { workspace } = this.view();
    return {
      value: "workspace",
      label: pathDisplayName(workspace),
      icon: this.icons.folder,
      checked: this.isFolderSelected(workspace),
      onSelect: () => this.applyFolder(workspace),
    };
  });
  protected readonly recentItems = computed((): readonly SessionMenuItemData[] => {
    const { recents } = this.state();
    const { remoteProject } = this.params().place.browser;
    const suffixes = disambiguate(recents, (recent) => recent.displayName, [
      (recent) => (recent.kind === "folder" ? parentFolderDisplayName(recent.folder) : undefined),
      (recent) => (recent.kind === "folder" ? recent.folder : undefined),
      (recent) => (recent.kind === "folder" ? recent.folder : recent.url),
    ]);
    return recents.map((recent, index) =>
      recent.kind === "repository"
        ? {
            value: `repository:${recent.url}`,
            label: recent.displayName,
            icon: this.icons.github,
            sub: suffixes[index],
            checked: remoteProject?.cloneUrl === recent.url,
            title: recent.url,
            onSelect: () =>
              this.params().place.selectRemoteProject({
                identity: recent.displayName,
                cloneUrl: recent.url,
              }),
          }
        : {
            value: `recent:${recent.folder}`,
            label: recent.displayName,
            icon: this.icons.folder,
            sub: suffixes[index],
            checked: this.isFolderSelected(recent.folder),
            title: recent.folder,
            onSelect: () => this.applyFolder(recent.folder),
          },
    );
  });

  private readonly localProjects = computed(() => {
    const { browser } = this.params().place;
    const projects = !this.nativeTerminal() && browser.projectsReady ? browser.projects : [];
    const query = fold(this.view().query);
    return query
      ? projects.filter((project) =>
          [project.displayName, project.repositoryIdentity].some(
            (value) => value !== undefined && fold(value).includes(query),
          ),
        )
      : projects;
  });
  protected readonly localItems = computed(() => {
    const { place } = this.params();
    const projects = this.localProjects();
    const suffixes = disambiguate(
      projects,
      (project) => JSON.stringify([project.displayName, project.repositoryIdentity]),
      [(project) => project.repoRoot, (project) => project.id],
    );
    return projects.map((project, index) => {
      const identity = project.repositoryIdentity;
      const suffix = suffixes[index];
      const subtitle = identity && suffix ? `${identity} · ${suffix}` : (identity ?? suffix);
      return {
        id: project.id,
        item: {
          value: `project:${project.id}`,
          label: project.displayName,
          sub: subtitle,
          checked: place.browser.projectId === project.id,
          title: subtitle ?? project.repoRoot,
          onSelect: () => this.params().place.selectProjectId(project.id),
        } satisfies SessionMenuItemData,
      };
    });
  });

  protected readonly cloneItem = computed((): SessionMenuItemData | null => {
    const { addable, cloneInput } = this.view();
    return cloneInput && addable
      ? {
          value: "project-clone-url",
          label: cloneInput,
          icon: this.icons.book,
          sub: t("newSession.cloneProject"),
          checked: this.params().place.browser.remoteProject?.cloneUrl === cloneInput,
          onSelect: () => this.selectClone(cloneInput),
        }
      : null;
  });

  private readonly searchRead = createReadState(
    () => this.params().place.browser.projectSearchRead?.completed,
  );
  protected readonly searchShown = computed(() => {
    const { cloneInput, query, searchable } = this.view();
    return !cloneInput && query.length >= 2 && searchable;
  });
  protected readonly search = computed(() => {
    const read = this.searchRead();
    if (read.kind !== "done" || !read.value) {
      return {
        pending: read.kind === "pending",
        error: read.kind === "failed" ? formatUiError(read.error) : null,
        result: null,
      };
    }
    return "error" in read.value
      ? { pending: false, error: formatUiError(read.value.error), result: null }
      : { pending: false, error: null, result: read.value.result };
  });
  protected readonly remoteItems = computed((): readonly SessionMenuItemData[] => {
    const { browser } = this.params().place;
    const local = new Set(
      this.localProjects().map((project) => project.repositoryIdentity?.toLowerCase()),
    );
    return (this.search().result?.projects ?? [])
      .filter((project) => !local.has(project.fullName.toLowerCase()))
      .map((project) => ({
        value: `remote-project:${project.fullName}`,
        label: project.fullName,
        icon: this.icons.github,
        sub: project.description ?? t("newSession.cloneProject"),
        checked: browser.remoteProject?.cloneUrl === project.cloneUrl,
        title: project.webUrl,
        onSelect: () =>
          this.params().place.selectRemoteProject({
            identity: project.fullName,
            cloneUrl: project.cloneUrl,
            ...(project.defaultBranch ? { defaultBranch: project.defaultBranch } : {}),
          }),
      }));
  });

  /** What the height of the list depends on. */
  protected readonly rows = computed(() => [
    this.view(),
    this.recentItems(),
    this.localItems(),
    this.search(),
  ]);
  protected readonly projectsHref = computed(() => {
    const { context, place } = this.params();
    return context && place.isAdmin() ? pathForRoute("projects", context.basePath) : null;
  });

  private readonly registration = createProjectRegistration(this.params);
  protected readonly placeBrowser = createPlaceBrowser(() => {
    const { browser } = this.params().place;
    return {
      browser: browser.browser,
      id: "new-session-place-browser",
      label: this.browserLabel(),
      registerProjectPath: browser.browserProjectPath,
      registeringProject: this.registration.saving() || browser.browserRegistering,
      onBack: () => browser.showRoot(),
      onRegisterProject: (path) => void this.registration.register(path),
      onClose: () => browser.close(),
      onApplyFolder: (path) => this.applyFolder(path),
    };
  });
  protected readonly browserLabel = computed(() => {
    const { gateway, place } = this.params();
    const { browserNodeId } = place.browser;
    if (browserNodeId) {
      return this.deviceBrowse()?.label ?? browserNodeId;
    }
    return gateway.gatewayName
      ? t("newSession.gatewayNamed", { name: gateway.gatewayName })
      : t("newSession.gateway");
  });

  protected changeQuery(query: string): void {
    this.navigation?.clear();
    this.params().place.browser.changeProjectQuery(query);
  }

  protected searchKey(event: KeyboardEvent): void {
    const { addable, cloneInput } = this.view();
    if (event.key === "Enter" && !isComposingKeyboardEvent(event) && cloneInput && addable) {
      event.preventDefault();
      this.selectClone(cloneInput);
    }
  }

  protected manageProjects(event: MouseEvent): void {
    handleNavigationClick(event, () => this.params().context?.navigate("projects"));
  }

  protected browse(): void {
    const { place } = this.params();
    if (!place.browseAvailable() || this.locked()) {
      return;
    }
    const root =
      !this.nativeTerminal() && !place.remotePlacement
        ? place.browser.selectedProject()?.repoRoot
        : undefined;
    place.browser.selectGatewayBrowser(
      root && (place.isAdmin() || isKnownWorkspacePath(place.knownWorkspaceRoots(), root))
        ? root
        : place.folder.trim() || this.view().workspace,
    );
  }

  private browseDevice(): void {
    const { place } = this.params();
    if (this.deviceBrowse()) {
      place.browser.selectDeviceBrowser(
        place.deviceId,
        place.deviceFolder?.path.trim() || undefined,
      );
    } else {
      place.browser.enterDevicePath(place.deviceId);
    }
  }

  private isFolderSelected(folder: string): boolean {
    const { place } = this.params();
    return !place.freshWorkspace && !place.browser.projectId && place.folder.trim() === folder;
  }

  private applyFolder(folder: string): void {
    const { place } = this.params();
    if (!place.browser.browserNodeId) {
      place.applyFolder(folder);
    } else if (folder) {
      place.selectDeviceFolder(folder);
    }
  }

  private selectClone(cloneUrl: string): void {
    this.params().place.selectRemoteProject({ identity: cloneUrl, cloneUrl });
  }
}
