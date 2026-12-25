import { ApplicationInitStatus } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { bootComposerElement, retireBootComposer } from "@ui/app/boot-composer.ts";
import { bootStylesReady, provideBootFrame } from "./boot-frame";
import { startApp, type StartupAppOptions } from "./testing/startup-app";

const root = document.documentElement;

function add<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, id: string) {
  const element = document.createElement(tag);
  element.id = id;
  document.body.append(element);
  onTestFinished(() => element.remove());
  return element;
}

describe("bootStylesReady", () => {
  const settled = async (promise: Promise<void>) => {
    let done = false;
    void promise.then(() => (done = true));
    await Promise.resolve();
    await Promise.resolve();
    return done;
  };

  it("puts the style sheet to use once it is there", async () => {
    vi.spyOn(document, "readyState", "get").mockReturnValue("interactive");
    const styles = add("link", "openclaw-boot-styles");
    styles.media = "print";
    const ready = bootStylesReady();
    expect(await settled(ready)).toBe(false);
    expect(styles.media).toBe("print");
    styles.dispatchEvent(new Event("load"));
    await ready;
    expect(styles.media).toBe("all");
  });

  it("starts without a style sheet that cannot be loaded", async () => {
    vi.spyOn(document, "readyState", "get").mockReturnValue("interactive");
    const styles = add("link", "openclaw-boot-styles");
    styles.media = "print";
    const ready = bootStylesReady();
    styles.dispatchEvent(new Event("error"));
    await ready;
    expect(styles.media).toBe("all");
  });

  it("waits for the colours of a chosen theme, or for the news that they are missing", async () => {
    for (const outcome of ["load", "error"]) {
      const palette = add("script", "openclaw-boot-theme");
      const ready = bootStylesReady();
      expect(await settled(ready)).toBe(false);
      palette.dispatchEvent(new Event(outcome));
      await ready;
      palette.remove();
    }
  });

  it("does not hold up a page that has both", async () => {
    expect(await settled(bootStylesReady())).toBe(true);
  });
});

describe("the message box of the frame", () => {
  async function start(url: string, options: StartupAppOptions = {}) {
    const draft = add("textarea", "openclaw-boot-composer");
    draft.value = "Hello";
    root.setAttribute("data-openclaw-boot-chat", "");
    root.setAttribute("data-openclaw-warm-frame", "holding");
    onTestFinished(() => {
      retireBootComposer();
      root.removeAttribute("data-openclaw-boot-chat");
      root.removeAttribute("data-openclaw-warm-frame");
    });
    TestBed.configureTestingModule({ providers: [provideBootFrame()] });
    startApp(url, options);
    await TestBed.inject(ApplicationInitStatus).donePromise;
    return draft;
  }

  it("is kept for the first view, with its text", async () => {
    const draft = await start("/chat/main");
    expect(bootComposerElement()).toBe(draft);
    expect(draft.value).toBe("Hello");
  });

  it("goes when the address opens a document without a chat", async () => {
    const draft = await start("/approve/exec%3A1");
    expect(bootComposerElement()).toBeNull();
    expect(draft.isConnected).toBe(false);
  });

  it("shows the frame when nothing of the last visit can be shown", async () => {
    await start("/chat/main");
    expect(root.hasAttribute("data-openclaw-warm-frame")).toBe(false);
  });
});
