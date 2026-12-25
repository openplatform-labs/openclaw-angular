import { Component, signal } from "@angular/core";
import { personActivityLink } from "@ui/components/person-activity-link.ts";
import { expect, it, vi } from "vitest";
import { renderPage } from "../floating/testing/fixture";
import { PersonAvatarLink, PersonName, type PersonLink } from "./person-link";

@Component({
  imports: [PersonAvatarLink, PersonName],
  template: `
    <openclaw-person-avatar-link id="beside" [link]="link()"><b>A</b></openclaw-person-avatar-link>
    <openclaw-person-name label="Ada" [link]="link()" />
    <openclaw-person-avatar-link id="alone" standalone [link]="link()"
      ><b>A</b></openclaw-person-avatar-link
    >
  `,
})
class Host {
  readonly link = signal<PersonLink>(null);
}

it("links a person with a profile, with one stop for the keyboard beside a name", async () => {
  const page = await renderPage(Host);
  expect(page.root.querySelector("a")).toBeNull();
  expect(page.root.querySelectorAll("b")).toHaveLength(2);
  expect(page.get("openclaw-person-name").textContent.trim()).toBe("Ada");
  const navigate = vi.fn();
  page.host.link.set(personActivityLink("profile-ada", { basePath: "/ui", navigate }, "Ada"));
  await page.settle();
  const links = [...page.root.querySelectorAll("a")];
  expect(links.map((link) => link.getAttribute("href"))).toEqual(
    Array.from({ length: 3 }, () => "/ui/activity/profile-ada"),
  );
  expect(links.map((link) => [link.tabIndex, link.getAttribute("aria-hidden")])).toEqual([
    [-1, "true"],
    [0, null],
    [0, null],
  ]);
  expect(page.root.querySelectorAll("a b")).toHaveLength(2);
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  links[1]!.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
  expect(navigate).toHaveBeenCalledOnce();
  // With a modifier key the browser opens a new tab.
  const newTab = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
  links[1]!.addEventListener("click", (event) => event.stopPropagation());
  links[1]!.dispatchEvent(newTab);
  expect(newTab.defaultPrevented).toBe(false);
  expect(navigate).toHaveBeenCalledOnce();
});
