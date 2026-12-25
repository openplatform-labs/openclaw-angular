import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import type { TemplatePluginRow } from "../template-detail";
import { createTemplatePluginIcon } from "../template-plugin";
import type { TemplatePluginPresentation } from "../template-plugin-presentation";

/** The picture of a plugin that a template names, in the tile around it. */
@Component({
  selector: "app-template-plugin-icon",
  imports: [IconDirective],
  template: `
    @if (icon.url(); as url) {
      <img alt="" [src]="url" (error)="icon.fail()" />
    } @else {
      <svg [appIcon]="plug"></svg>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    svg {
      width: 16px;
      height: 16px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePluginIcon {
  readonly plugin = input<TemplatePluginPresentation>();
  protected readonly plug = iconFor("plug");
  protected readonly icon = createTemplatePluginIcon({
    context: inject(APPLICATION_CONTEXT),
    plugin: () => this.plugin(),
  });
}

/** The name of a plugin. Until its listing is known, only screen readers get the package name. */
@Component({
  selector: "app-template-plugin-name",
  template: `
    @if (row().loading) {
      <span class="skeleton" aria-hidden="true"></span>
      <span class="sr-only">{{ row().packageName }}</span>
    } @else {
      <span class="name" [title]="row().name">{{ row().name }}</span>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .name {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .skeleton {
      --skeleton-base: var(--skeleton-base-raised);

      display: inline-block;
      width: 100%;
      max-width: 7rem;
      height: 0.8em;
      border-radius: var(--radius-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePluginName {
  readonly row = input.required<TemplatePluginRow>();
}
