import { APP_BASE_HREF } from "@angular/common";
import { provideBrowserGlobalErrorListeners, provideZonelessChangeDetection } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { provideUiDialogs } from "../app/core/dialogs/ui-dialogs";
import { Gallery, GALLERY_SECTIONS, type GallerySections } from "./gallery";

/** Called by main.ts with all sections, and by the entry that screenshots.mjs writes with one. */
export function startGallery(sections: GallerySections): void {
  bootstrapApplication(Gallery, {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideZonelessChangeDetection(),
      provideRouter([{ path: "**", children: [] }]),
      { provide: APP_BASE_HREF, useValue: "/" },
      provideUiDialogs(),
      { provide: GALLERY_SECTIONS, useValue: sections },
    ],
  }).catch((error: unknown) => console.error(error));
}
