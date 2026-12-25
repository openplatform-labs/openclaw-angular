# Settings pages of the configuration

`config.page.ts` serves every route whose data comes from the gateway configuration: updates, communications, appearance, notifications, automation, mcp, memory, talk, security, infrastructure, ai-agents, advanced. It provides one `ConfigPageService`, shows the page header, and puts one section below it.

## Writing a section

Each section is one file that loads on demand. The files exist already and say that the section is not written yet. Replace the content, keep the path and the class name:

| Section         | File                                         | Class                   | Shown                                                                              |
| --------------- | -------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------- |
| Appearance      | `appearance/appearance.section.ts`           | `AppearanceSection`     | in the panel of the editor, also above the form of a page without a chosen section |
| Notifications   | `notifications/notifications.section.ts`     | `NotificationsSection`  | in the panel of the editor                                                         |
| Security        | `security/security.section.ts`               | `SecuritySection`       | below the page header                                                              |
| MCP             | `mcp/mcp.section.ts`                         | `McpSection`            | below the page header                                                              |
| Memory          | `memory/memory.section.ts`                   | `MemorySection`         | as the whole page: brings its own `app-settings-page-header`                       |
| Meeting capture | `meeting-capture/meeting-capture.section.ts` | `MeetingCaptureSection` | in place of the generated form of `transcripts`                                    |
| Session storage | `storage/session-storage.section.ts`         | `SessionStorageSection` | in place of the generated form of `session`                                        |
| Talk            | `talk/talk.section.ts`                       | `TalkSection`           | below the page header                                                              |

Nothing has to be registered. The table of loaders is `shell/config-sections.ts`: when your file has to be somewhere else, change only its line there. Other files of a section stay in its folder. Nobody edits `config.page.ts`, `shell/`, `editor/` or `updates/` for a section.

A section is a standalone OnPush component without required inputs. It lives as long as it is on screen, so state in it ends with it.

## What a section uses

```ts
export class MemorySection {
  protected readonly page = inject(ConfigPageService);
}
```

| Member                                               | What it is                                                                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page.state.configProps()`                           | everything the original passes to its sections: values, schema, busy flags, and commands such as `onFormPatch`, `onAppearanceChange`. Type `ConfigPageProps`. |
| `page.state.configObject()`                          | the configuration with unsaved changes                                                                                                                        |
| `page.state.mutationDisabled()`                      | true while settings of the gateway cannot be changed                                                                                                          |
| `page.state.admittedRoute`, `page.route().routeData` | the address: section, tab, target, agent                                                                                                                      |
| `page.view`                                          | `mcpApps`, `frame().advancedExpanded`, `linkedSetting`, `links` for memory                                                                                    |
| `page.editor`                                        | the configuration editor, scoped to the page already                                                                                                          |

Appearance has to call `page.state.configProps().onAppearanceDataNeeded()` before its lower half appears, because that data loads only then.

`inject(ConfigPageService)` also works in the components of a section. The context of the app is `inject(APPLICATION_CONTEXT)`.

## The configuration editor inside a section

A page with the editor below its own rows (security, mcp, memory, talk):

```html
<app-config-editor [editor]="page.editor" [curatedSections]="curated()">
  <ng-template appConfigEditorPrelude>
    <app-settings-toggle-row … />
  </ng-template>
</app-config-editor>
```

`ConfigEditorView` and `ConfigEditorPrelude` are in `editor/config-editor-view.ts`. The editor shows loading, missing rights, a lost connection and failed reads itself. `curatedSections` is for security, the rows above the form for mcp.

A section that puts the generated form behind its own disclosure (meeting capture, session storage) uses the form alone. The editor around it has checked the read already:

```html
<app-settings-disclosure [label]="…" [open]="page.view.frame()?.advancedExpanded ?? false">
  <app-config-editor-form [editor]="page.editor" />
</app-settings-disclosure>
```

`ConfigEditorForm` is in `editor/config-editor-form.ts`. For one field of the configuration use `app-config-node` of `shared/config-form` with `page.editor.patch` and `page.editor.remove`.

## Already done

- Header, "Learn more", scrolling to the top after another section was chosen.
- Links to a setting: give a row `setting="…"`, and the shell scrolls to it, opens the disclosures around it and marks it, also when the row appears later. A section must not call `createSettingsTargetArrival()`.
- Saving. Form changes save on their own through `runtimeConfig`, and the settings navigation shows how that went. The text of the raw file is kept until it is saved or discarded, also when the person leaves the page.

## Tests and pictures

`shell/testing/config-section-fixture.ts` renders a section, or the whole page, on a synthetic context:

```ts
const { element, context, page } = renderConfigSection(SecuritySection, {
  pageId: "security",
});
```

In the app:

```sh
heavy.sh node mock/screens.mjs config <output folder> --path /settings/security
```
