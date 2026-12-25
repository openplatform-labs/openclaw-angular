import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { resolveWorkspaceIconSource } from "@ui/components/workspace-icon-source.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { WorkspaceIcon } from "../../../shared/cards/workspace-icon";
import { projectFolderIcon } from "./picker-icons";

/** The icon of a project, which the Gateway takes from its folder. */
@Component({
  selector: "app-project-icon",
  imports: [IconDirective, WorkspaceIcon],
  template: `
    @if (source(); as source) {
      <openclaw-workspace-icon [source]="source">
        <svg [appIcon]="folder"></svg>
      </openclaw-workspace-icon>
    } @else {
      <svg [appIcon]="folder"></svg>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectIcon {
  readonly context = input<ApplicationContext>();
  readonly projectId = input.required<string>();

  protected readonly folder = projectFolderIcon;
  protected readonly source = computed(() => {
    const context = this.context();
    return context
      ? resolveWorkspaceIconSource({
          route: "projectIcon",
          value: this.projectId(),
          resourceBasePath: context.resourceBasePath,
          hello: context.gateway.snapshot.hello,
          token: context.gateway.connection.token,
          password: context.gateway.connection.password,
        })
      : null;
  });
}

/** In a long list: the icon is requested when its row comes into view. */
@Component({
  selector: "app-project-row-icon",
  imports: [IconDirective, ProjectIcon],
  template: `
    @if (visible()) {
      <app-project-icon [context]="context()" [projectId]="projectId()" />
    } @else {
      <svg [appIcon]="folder"></svg>
    }
  `,
  host: { class: "project-picker-icon" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectRowIcon {
  readonly context = input<ApplicationContext>();
  readonly projectId = input.required<string>();

  protected readonly folder = projectFolderIcon;
  protected readonly visible = signal(typeof IntersectionObserver === "undefined");

  constructor() {
    if (this.visible()) {
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        this.visible.set(true);
        observer.disconnect();
      }
    });
    observer.observe(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
}
