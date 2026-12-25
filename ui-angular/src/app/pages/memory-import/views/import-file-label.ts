import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

/** The name of a file above its folder. Both keep their end when they are too long. */
@Component({
  selector: "app-memory-import-file-label",
  template: `
    <code class="memory-import__file-label" [title]="source() ?? path()">
      @if (parts().folder; as folder) {
        <span class="memory-import__folder"
          ><bdi>{{ folder }}</bdi></span
        >
      }
      <span class="memory-import__filename"
        ><bdi>{{ parts().name }}</bdi></span
      >
    </code>
  `,
  // Text from right to left puts the ellipsis at the start, and `bdi` keeps the path itself as it is.
  styles: `
    :host {
      min-width: 0;
    }

    .memory-import__file-label {
      display: grid;
      min-width: 0;
      color: var(--text);
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);

      > span {
        min-width: 0;
        overflow: hidden;
        direction: rtl;
        text-align: left;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    :host:dir(rtl) .memory-import__file-label > span {
      text-align: right;
    }

    .memory-import__filename {
      grid-row: 1;
    }

    .memory-import__folder {
      grid-row: 2;
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportFileLabel {
  readonly path = input.required<string>();
  /** Where the file is now, shown when the pointer rests on it. */
  readonly source = input<string>();
  protected readonly parts = computed(() => {
    const path = this.path();
    const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1;
    return { folder: path.slice(0, cut), name: path.slice(cut) };
  });
}
