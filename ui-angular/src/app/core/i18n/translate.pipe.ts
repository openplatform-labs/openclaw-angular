import { inject, Pipe, type PipeTransform } from "@angular/core";
import { I18nService, type TranslateParams } from "./i18n.service";

/** Impure because a pure pipe only re-runs on new arguments. The signal read inside t() marks the view. */
@Pipe({ name: "t", pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(key: string, params?: TranslateParams): string {
    return this.i18n.t(key, params);
  }
}
