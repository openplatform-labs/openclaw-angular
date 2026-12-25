import { iconData } from "@ui/components/icon-data.ts";
import { templateCategories } from "@ui/lib/template-categories.ts";
import { categoryIcon, registryCategoryIcon, templateCategoryIcon } from "./category-icons";

it("knows the icon of every template category and of no other one", () => {
  for (const [slug] of templateCategories) {
    expect(templateCategoryIcon(slug), slug).toBeDefined();
  }
  expect(templateCategoryIcon("no-such-category")).toBeUndefined();
});

it("draws the names of the plugin registry and gives a box to unknown ones", () => {
  expect(registryCategoryIcon("zap")).toBe(iconData.zap);
  expect(registryCategoryIcon("package")).toBe(iconData.box);
  for (const name of [undefined, "", "from-a-newer-registry", "constructor"]) {
    expect(registryCategoryIcon(name)).toBe(iconData.box);
  }
  expect(registryCategoryIcon("database")).not.toBe(iconData.box);
});

it("prefers the icon that templates use for the same category", () => {
  const slug = templateCategories.at(-1)![0];
  expect(categoryIcon({ slug, icon: "zap" })).toBe(templateCategoryIcon(slug));
  expect(categoryIcon({ slug: "no-such-category", icon: "zap" })).toBe(iconData.zap);
  expect(categoryIcon({ slug: "no-such-category" })).toBe(iconData.box);
});
