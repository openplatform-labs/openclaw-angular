import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  InjectionToken,
  signal,
  type Type,
} from "@angular/core";
import { galleryTheme, setGalleryTheme, themeModes, themeNames } from "./gallery-theme";

export type GallerySections = Readonly<Record<string, () => Promise<{ default: Type<unknown> }>>>;

export const GALLERY_SECTIONS = new InjectionToken<GallerySections>("GallerySections");

const query = new URLSearchParams(location.search);
const pick = <T extends string>(values: readonly T[], value: string | null) =>
  values.find((candidate) => candidate === value);

const theme = pick(themeNames, query.get("theme"));
const themeMode = pick(themeModes, query.get("mode"));
if (theme || themeMode) {
  setGalleryTheme({ ...(theme && { theme }), ...(themeMode && { themeMode }) });
}

/**
 * Address: ?section=ui&theme=rose&mode=light&bare, where "bare" leaves out the navigation. The
 * attribute data-gallery-ready tells screenshots.mjs that the section has been rendered.
 */
@Component({
  selector: "gallery-root",
  imports: [NgComponentOutlet],
  template: `
    @if (!bare) {
      <header>
        <nav aria-label="Sections">
          @for (name of sectionNames; track name) {
            <a [href]="'?section=' + name" [attr.aria-current]="name === section ? 'page' : null">{{
              name
            }}</a>
          }
        </nav>
        <label>
          Theme
          <select #themeSelect (change)="setTheme(themeSelect.value)">
            @for (name of themeNames; track name) {
              <option [selected]="name === settings().theme">{{ name }}</option>
            }
          </select>
        </label>
        <label>
          Mode
          <select #modeSelect (change)="setMode(modeSelect.value)">
            @for (name of themeModes; track name) {
              <option [selected]="name === settings().themeMode">{{ name }}</option>
            }
          </select>
        </label>
      </header>
    }
    <main [attr.data-gallery-ready]="content() ? section : null">
      <h1>{{ section }}</h1>
      <ng-container [ngComponentOutlet]="content()" />
    </main>
  `,
  styles: `
    :host {
      display: block;
    }

    header {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-4);
      padding: var(--space-3) var(--space-4);
      border-bottom: 1px solid var(--border);
      background: var(--bg-elevated);
      font-size: var(--control-ui-text-sm);
    }

    nav {
      display: flex;
      flex: 1 1 100%;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-4);
    }

    a[aria-current] {
      color: var(--text);
      font-weight: 600;
    }

    main {
      padding: var(--space-4);
    }

    h1 {
      margin: 0 0 var(--space-4);
      font-size: var(--control-ui-text-lg);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Gallery {
  private readonly sections = inject(GALLERY_SECTIONS);
  protected readonly sectionNames = Object.keys(this.sections);
  protected readonly themeNames = themeNames;
  protected readonly themeModes = themeModes;
  protected readonly bare = query.has("bare");
  protected readonly section =
    pick(this.sectionNames, query.get("section")) ?? this.sectionNames[0] ?? "";
  protected readonly content = signal<Type<unknown> | null>(null);
  protected readonly settings = signal(galleryTheme.settings);

  constructor() {
    galleryTheme.subscribe(() => this.settings.set(galleryTheme.settings));
    void this.sections[this.section]?.().then((file) => this.content.set(file.default));
  }

  protected setTheme(value: string): void {
    setGalleryTheme({ theme: pick(themeNames, value) ?? "claw" });
  }

  protected setMode(value: string): void {
    setGalleryTheme({ themeMode: pick(themeModes, value) ?? "system" });
  }
}
