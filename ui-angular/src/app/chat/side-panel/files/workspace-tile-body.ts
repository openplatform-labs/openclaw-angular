import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { AttachmentFileIcon } from "../../media/attachments/attachment-file-icon";
import { useWorkspaceStyles } from "./side-file-styles";
import { WorkspaceFilename } from "./workspace-filename";

/** What the agent did with a file, as a dot beside its name. */
@Component({
  selector: "app-workspace-activity",
  template: "",
  host: {
    class: "workspace-desktop__activity",
    role: "img",
    "[class.is-changed]": "changed()",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceActivity {
  readonly label = input.required<string>();
  readonly changed = input(false);
}

/** The picture of a file with its name below, for the grid of session files. */
@Component({
  selector: "app-workspace-tile-body",
  imports: [AttachmentFileIcon, WorkspaceActivity, WorkspaceFilename],
  template: `
    @if (shownPreview(); as url) {
      <img
        class="workspace-desktop__tile-media"
        alt=""
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        [src]="url"
        (error)="failedUrl.set(url)"
      />
    } @else {
      <span class="workspace-desktop__tile-media">
        <app-attachment-file-icon
          mode="large-placeholder"
          [filename]="name()"
          [mimeType]="mimeType()"
          [loading]="pending()"
        />
      </span>
    }
    @if (caption()) {
      <span class="workspace-desktop__name-line">
        <app-workspace-filename [name]="name()" />
        @if (activity(); as label) {
          <app-workspace-activity [label]="label" [changed]="changed()" />
        }
      </span>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceTileBody {
  readonly name = input.required<string>();
  readonly caption = input.required<boolean>();
  readonly mimeType = input<string>();
  readonly previewUrl = input<string>();
  readonly pending = input<boolean>();
  readonly activity = input<string>();
  readonly changed = input(false);

  protected readonly failedUrl = signal<string | undefined>(undefined);
  protected readonly shownPreview = computed(() => {
    const url = this.previewUrl();
    return url !== this.failedUrl() ? url : undefined;
  });

  constructor() {
    useWorkspaceStyles();
  }
}
