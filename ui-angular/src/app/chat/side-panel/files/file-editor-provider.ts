import { EnvironmentInjector, inject, type Provider } from "@angular/core";
import { FILE_EDITOR, type CreateFileEditor } from "../viewers/file-editor";

/** Files open in CodeMirror, which loads with the first of them. Provide it above the chat panes. */
export function provideFileEditor(): Provider {
  return {
    provide: FILE_EDITOR,
    useFactory: (): (() => Promise<CreateFileEditor>) => {
      const injector = inject(EnvironmentInjector);
      return async () => injector.get((await import("./code-editor")).CodeEditor).create;
    },
  };
}
