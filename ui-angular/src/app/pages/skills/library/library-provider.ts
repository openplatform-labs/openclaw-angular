import { inject, Injectable, InjectionToken, type Provider } from "@angular/core";
import { SKILL_LIBRARY, type SkillLibraryFactory } from "../state/skill-library";
import { SkillsPageService } from "../state/skills-page.service";
import { createSkillLibrary, type SkillLibraryModel } from "./library-state";

@Injectable()
class SkillLibraryHolder {
  model: SkillLibraryModel | undefined;
  readonly create: SkillLibraryFactory = (gateway, config) =>
    (this.model = createSkillLibrary(gateway, config));
}

/** The library that the state of the page uses, with everything that its views need. */
export const SKILL_LIBRARY_MODEL = new InjectionToken<SkillLibraryModel>("SKILL_LIBRARY_MODEL");

/** For the page component. */
export function provideSkillsPage(): Provider[] {
  return [
    SkillsPageService,
    SkillLibraryHolder,
    { provide: SKILL_LIBRARY, useFactory: () => inject(SkillLibraryHolder).create },
    {
      provide: SKILL_LIBRARY_MODEL,
      useFactory: () => {
        const holder = inject(SkillLibraryHolder);
        inject(SkillsPageService);
        if (!holder.model) {
          throw new Error("The skills page has not created its library.");
        }
        return holder.model;
      },
    },
  ];
}
