import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  type OnInit,
  viewChild,
} from "@angular/core";
import arrowLeft from "@carbon/icons/es/arrow--left/16.js";
import close from "@carbon/icons/es/close/16.js";
import folder from "@carbon/icons/es/folder/16.js";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { recordCompositionEnd } from "@ui/lib/ime.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { PlaceBrowser } from "../../../pages/new-session/places/place-browser";
import { CdsButton } from "../../carbon/elements/button";
import { IconDirective } from "../../carbon/icon.directive";
import { PickerState } from "../../select/picker-state";
import { IconButton } from "../../ui/icon-button";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** Lets the arrow keys of the path field bring this folder into view. */
@Directive({ selector: "[appFolderEntry]" })
class FolderEntry implements OnInit {
  readonly path = input.required<string>({ alias: "appFolderEntry" });
  readonly model = input.required<PlaceBrowser>({ alias: "appFolderEntryOf" });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.destroyRef.onDestroy(this.model().attachEntry(this.path(), this.element));
  }
}

/**
 * Walks through the folders of a computer, on the state of createPlaceBrowser:
 *
 *     <openclaw-place-browser [model]="browser" [placeholder]="'newSession.gateway' | t" />
 */
@Component({
  selector: "openclaw-place-browser",
  imports: [CdsButton, FolderEntry, IconButton, IconDirective, PickerState, TranslatePipe],
  template: `
    @let view = model().view();
    <div class="head">
      <button
        appIconButton
        [size]="28"
        [icon]="icons.arrowLeft"
        [label]="'newSession.browserUp' | t"
        (click)="model().up()"
      ></button>
      <input
        #path
        type="text"
        role="combobox"
        autocomplete="off"
        spellcheck="false"
        aria-expanded="true"
        aria-autocomplete="list"
        [attr.aria-controls]="view.listId"
        [attr.aria-activedescendant]="view.activeId"
        [attr.aria-label]="'newSession.folder' | t"
        [placeholder]="placeholder()"
        [value]="view.draft"
        (input)="model().setDraft(path.value)"
        (compositionend)="recordCompositionEnd($event)"
        (keydown)="model().keydown($event)"
      />
      <button
        appIconButton
        [size]="28"
        [icon]="icons.close"
        [label]="'common.close' | t"
        (click)="model().close()"
      ></button>
    </div>
    <p class="error" role="alert">{{ view.error }}</p>
    <div
      class="list"
      role="listbox"
      [id]="view.listId"
      [attr.aria-label]="'newSession.folder' | t"
      [attr.aria-busy]="view.loading ? 'true' : null"
    >
      @for (entry of view.entries; track entry.path) {
        <button
          type="button"
          role="option"
          tabindex="-1"
          [appFolderEntry]="entry.path"
          [appFolderEntryOf]="model()"
          [id]="entry.id"
          [class.active]="entry.active"
          [class.hidden-folder]="entry.hidden"
          [attr.aria-selected]="entry.active"
          [attr.title]="entry.hidden ? ('newSession.hiddenFolder' | t) : null"
          (mousedown)="$event.preventDefault()"
          (click)="model().openEntry(entry.path)"
        >
          <svg [appIcon]="icons.folder"></svg>
          <span>{{ entry.name }}</span>
        </button>
      }
      @if (view.entries.length === 0) {
        <app-picker-state
          [state]="view.loading ? 'loading' : view.empty ? 'empty' : undefined"
          [emptyText]="view.empty ?? ''"
        />
      }
    </div>
    <div class="actions">
      @if (registrable()) {
        <cds-button
          kind="tertiary"
          size="sm"
          [disabled]="!view.canRegister"
          (click)="model().register()"
          >{{ "newSession.registerProject" | t }}</cds-button
        >
      }
      <cds-button size="sm" [disabled]="!view.canUse" (click)="model().use()">{{
        "newSession.browserUse" | t
      }}</cds-button>
    </div>
  `,
  host: { "(keydown)": "model().escape($event)" },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      color: var(--cds-text-primary);
      font-size: calc(13px * var(--control-ui-text-scale));
    }

    .head,
    .actions {
      display: flex;
      flex: none;
      gap: 8px;
      align-items: center;
      padding: 8px;
    }

    .actions {
      justify-content: flex-end;
    }

    input {
      flex: 1;
      min-width: 0;
      height: 28px;
      padding: 0 8px;
      border: 1px solid var(--cds-border-subtle);
      border-radius: var(--radius-sm);
      background: var(--cds-field);
      color: inherit;
      font: inherit;
      text-overflow: ellipsis;

      &:focus-visible {
        outline: var(--control-ui-focus-ring);
        outline-offset: -1px;
      }
    }

    .error {
      margin: 0;
      padding: 0 8px 8px;
      color: var(--cds-text-error);
      font-size: calc(12px * var(--control-ui-text-scale));
      overflow-wrap: anywhere;

      &:empty {
        display: none;
      }
    }

    /* One height for every folder, so that the buttons stay under the mouse. */
    .list {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      gap: var(--menu-item-gap);
      height: min(240px, 40dvh);
      min-height: 0;
      padding: 0 8px;
      overflow-y: auto;
      overscroll-behavior: contain;

      > button {
        display: flex;
        flex: none;
        gap: 8px;
        align-items: center;
        min-height: 30px;
        padding: 4px 8px;
        border: 0;
        border-radius: var(--menu-item-radius);
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: start;
        cursor: var(--cursor-action);

        &:is(:hover, .active) {
          background: var(--bg-hover);
        }

        &.hidden-folder {
          color: var(--cds-text-secondary);
        }

        > svg {
          flex: none;
          color: var(--cds-icon-secondary);
        }

        > span {
          min-width: 0;
          overflow-wrap: anywhere;
        }

        @media (pointer: coarse) {
          min-height: 44px;
        }

        @media (forced-colors: active) {
          &.active {
            outline: 2px solid Highlight;
            outline-offset: -2px;
          }
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlaceBrowserPanel {
  readonly model = input.required<PlaceBrowser>();
  readonly placeholder = input("");
  /** Offers to save the folder as a project. */
  readonly registrable = input(false);

  protected readonly icons = { arrowLeft, close, folder };
  protected readonly recordCompositionEnd = recordCompositionEnd;
  private readonly path = viewChild.required<ElementRef<HTMLInputElement>>("path");

  focus(options?: FocusOptions): void {
    this.path().nativeElement.focus(options);
  }
}
