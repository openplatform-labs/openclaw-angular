import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  input,
  output,
  type Signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { createPhoneSheetLayout } from "@ui/components/solid/phone-sheet-layout.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconButton } from "../ui/icon-button";

/** Whether the window is that of a phone, where menus and pickers come up as sheets. */
@Injectable({ providedIn: "root" })
export class PhoneSheetLayout {
  readonly active = createPhoneSheetLayout() as Signal<boolean>;
}

/** The top of a sheet: handle to swipe it away, title and close button. */
@Component({
  selector: "app-phone-sheet-chrome",
  imports: [IconButton, TranslatePipe],
  template: `
    <div #grabber class="oc-sheet__grabber" aria-hidden="true"></div>
    <div class="oc-sheet__bar">
      <span class="oc-sheet__label" aria-hidden="true">{{ label() }}</span>
      <button
        appIconButton
        data-menu-chrome
        [label]="'common.close' | t"
        [tooltip]="false"
        [icon]="close"
        (click)="dismiss.emit()"
      ></button>
    </div>
  `,
  styleUrl: "./styles/phone-sheet.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhoneSheetChrome {
  readonly label = input.required<string>();
  readonly surface = input.required<HTMLElement>();
  readonly dismiss = output();

  protected readonly close = iconData.x;
  private readonly grabber = viewChild.required<ElementRef<HTMLElement>>("grabber");

  constructor() {
    const stops: (() => void)[] = [];
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      stops.splice(0).forEach((stop) => stop());
    });
    afterNextRender(async () => {
      const { bindPickerSheetSwipe } = await import("@ui/components/select-picker-sheet-swipe.ts");
      if (destroyed) {
        return;
      }
      const surface = this.surface();
      const bind = () =>
        bindPickerSheetSwipe(surface, this.grabber().nativeElement, () => {
          if (!destroyed) {
            this.dismiss.emit();
          }
        });
      let release = bind();
      stops.push(
        () => release(),
        // A swipe leaves the sheet below the window. Releasing it puts it back.
        listen(surface, "overlay-after-hide", (event) => {
          if (event.target === surface) {
            release();
            release = bind();
          }
        }),
      );
    });
  }
}
