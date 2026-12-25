import type { ApplicationContext } from "@ui/app/context.ts";

/** One read of the user's picture. The panes that show it share its object URL. */
export type BackgroundPhoto = {
  readonly identity: string;
  readonly context: ApplicationContext;
  readonly client: ApplicationContext["gateway"]["snapshot"]["client"];
  readonly controller: AbortController;
  url: string | null;
  panes: number;
};

const loaded = new WeakMap<ApplicationContext, BackgroundPhoto>();

export function requestPhoto(context: ApplicationContext, identity: string): BackgroundPhoto {
  return {
    identity,
    context,
    client: context.gateway.snapshot.client,
    controller: new AbortController(),
    url: null,
    panes: 1,
  };
}

/** The picture that another pane shows already. */
export function sharePhoto(
  context: ApplicationContext,
  identity: string,
): BackgroundPhoto | undefined {
  const photo = loaded.get(context);
  if (
    !photo?.url ||
    photo.identity !== identity ||
    photo.client !== context.gateway.snapshot.client
  ) {
    return undefined;
  }
  photo.panes++;
  return photo;
}

export function publishPhoto(photo: BackgroundPhoto, url: string): void {
  photo.url = url;
  loaded.set(photo.context, photo);
}

export function releasePhoto(photo: BackgroundPhoto | null): void {
  if (!photo || --photo.panes > 0) {
    return;
  }
  photo.controller.abort();
  if (photo.url) {
    URL.revokeObjectURL(photo.url);
  }
  if (loaded.get(photo.context) === photo) {
    loaded.delete(photo.context);
  }
}
