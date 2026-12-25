import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";

/** Keeps the place of the header while the person is not known. */
@Component({
  selector: "app-activity-profile-skeleton",
  template: `
    <header class="activity-profile__header" aria-hidden="true">
      <span class="activity-profile__avatar skeleton"></span>
      <div class="activity-profile__identity">
        <div class="activity-profile__name"><span class="skeleton"></span></div>
        <div class="activity-profile__presence"><span class="skeleton skeleton-line"></span></div>
      </div>
    </header>
  `,
  styleUrl: "../styles/profile.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityProfileSkeleton {}
