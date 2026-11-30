import { Command, Interaction, Structures } from 'detritus-client';
import { InteractionCallbackTypes, MessageComponentButtonStyles, MessageFlags } from 'detritus-client/lib/constants';
import { ComponentContext, Components } from 'detritus-client/lib/utils';

import { deleteSelectedMedia } from '../api';
import { RestResponsesRaw } from '../api/types';
import { EmbedColors, MessageComponentCustomIds } from '../constants';
import SelectedMediaStore from '../stores/selectedmedia';

import { SelectedMediaKindError } from './errors';
import * as I18n from './i18n';
import { FindMediaUrlOptions, findMediaUrlInMessage, findMediaUrlsInMessage, findUrlInMessage, renderEphemeralDisplay } from './tools';


// Select Media (`commands/interactions/context-menu/message/media.select.ts`): the media a user picked with the message
// context menu, used by their commands that weren't given media, before the channel's history. Kept on every cluster
// (`SelectedMediaStore`), so looking it up never asks the api.

// the context menu's command id (usage, rules), see `media.select.ts`
export const SELECTED_MEDIA_COMMAND_ID = 'tools.media.select';

export type SelectedMediaKind = RestResponsesRaw.SelectedMediaKind;

const SELECTED_MEDIA_KINDS: Array<SelectedMediaKind> = ['image', 'video', 'audio'];

type SelectedMediaContext = Command.Context | Interaction.InteractionContext;


function findKindOptions(kind: SelectedMediaKind): FindMediaUrlOptions {
  return {audio: kind === 'audio', image: kind === 'image', video: kind === 'video'};
}

function findMessageUrls(message: Structures.Message, options: FindMediaUrlOptions): Array<string> {
  const urls = new Set<string>();
  const url = findMediaUrlInMessage(message, null, options, undefined, false);
  if (url) {
    urls.add(url);
  }
  for (let other of findMediaUrlsInMessage(message, options)) {
    urls.add(other);
  }
  return Array.from(urls);
}


// what the context menu saves: every media url in the message (the same searches a reply to it gets) with the kinds
// each can be used as, plus its first url of any kind for download/embed
export function collectSelectedMedia(message: Structures.Message): {
  items: Array<RestResponsesRaw.SelectedMediaItem>,
  url: string | null,
} {
  const kindsByUrl = new Map<string, Set<SelectedMediaKind>>();
  for (let kind of SELECTED_MEDIA_KINDS) {
    for (let url of findMessageUrls(message, findKindOptions(kind))) {
      if (!kindsByUrl.has(url)) {
        kindsByUrl.set(url, new Set());
      }
      kindsByUrl.get(url)!.add(kind);
    }
  }
  // in the order a search for any media finds them, a url found by none of the kind searches can be any of them
  const items: Array<RestResponsesRaw.SelectedMediaItem> = [];
  const seen = new Set<string>();
  for (let url of [...findMessageUrls(message, {}), ...kindsByUrl.keys()]) {
    if (seen.has(url)) {
      continue;
    }
    seen.add(url);
    const kinds = kindsByUrl.get(url);
    items.push({kinds: (kinds && kinds.size) ? SELECTED_MEDIA_KINDS.filter((kind) => kinds.has(kind)) : [...SELECTED_MEDIA_KINDS], url});
  }
  return {items, url: findUrlInMessage(message) || (items.length ? items[0].url : null)};
}


export function getSelectedMedia(context: {userId: string}): RestResponsesRaw.SelectedMedia | null {
  return SelectedMediaStore.getSelection(context.userId);
}


// the kinds a media search wants, `false` leaves one out (like `FindMediaUrlOptions` everywhere else)
function wantedKinds(options: FindMediaUrlOptions): Array<SelectedMediaKind> {
  return SELECTED_MEDIA_KINDS.filter((kind) => options[kind] !== false);
}


function formatKinds(kinds: Array<SelectedMediaKind>, translator: I18n.Translator): string {
  const names = kinds.map((kind) => translator.translate(`commands.context.select_media.kind.${kind}` as any));
  try {
    return new Intl.ListFormat(translator.language, {style: 'long', type: 'disjunction'}).format(names);
  } catch(error) {
    return names.join(' / ');
  }
}


/**
 * The selection's urls a search with `options` can use, or null without a selection (search the history as before).
 * A selection with none of the wanted kinds throws `SelectedMediaKindError`. Doesn't mark it used, the caller does that
 * once one of these is what the command got (`markSelectedMediaUsed`).
 */
export async function findSelectedMediaUrls(
  context: SelectedMediaContext,
  options: FindMediaUrlOptions = {},
): Promise<{selection: RestResponsesRaw.SelectedMedia, urls: Array<string>} | null> {
  if (context.metadata && context.metadata.shouldSkipMediaCheck) {
    return null;
  }
  const selection = getSelectedMedia(context);
  if (!selection) {
    return null;
  }
  const kinds = wantedKinds(options);
  const urls = selection.items.filter((item) => item.kinds.some((kind) => kinds.includes(kind))).map((item) => item.url);
  if (!urls.length) {
    const translator = await I18n.getTranslator(context);
    throw new SelectedMediaKindError(translator.translate('commands.context.select_media.wrong_kind', {
      kinds: formatKinds(kinds, translator),
      time: `<t:${Math.floor(selection.expires_at / 1000)}:R>`,
    }), selection.message_id);
  }
  return {selection, urls};
}


// `download`/`embed` take any url: the message's first one (a post link), not only its media
export function findSelectedUrl(context: SelectedMediaContext): {selection: RestResponsesRaw.SelectedMedia, url: string} | null {
  if (context.metadata && context.metadata.shouldSkipMediaCheck) {
    return null;
  }
  const selection = getSelectedMedia(context);
  if (!selection || !selection.url) {
    return null;
  }
  return {selection, url: selection.url};
}


export function markSelectedMediaUsed(context: SelectedMediaContext, selection: RestResponsesRaw.SelectedMedia): void {
  context.metadata = Object.assign(context.metadata || {}, {selectedMediaUsed: selection});
}


export function createSelectedMediaClearComponents(messageId: string, translator: I18n.Translator): Components {
  const components = new Components();
  components.createActionRow().createButton({
    customId: `${MessageComponentCustomIds.SELECTED_MEDIA_CLEAR}.${messageId}`,
    label: translator.translate('commands.context.select_media.clear'),
    style: MessageComponentButtonStyles.SECONDARY,
  });
  return components;
}


// clears it on the api (every cluster drops it from the event) and here right away
export async function clearSelectedMedia(
  context: {client: any, userId: string},
  messageId?: string,
): Promise<boolean> {
  const { removed } = await deleteSelectedMedia({client: context.client}, context.userId, {messageId});
  const current = SelectedMediaStore.get(context.userId);
  if (removed || (current && (!messageId || current.message_id === messageId))) {
    SelectedMediaStore.apply(context.userId, null);
  }
  return removed;
}


// Clear on Select Media's private replies (and the wrong-kind error). Only ever the presser's own selection, and only
// while it's still that message's
export async function onSelectedMediaClear(context: ComponentContext, messageId: string): Promise<void> {
  const translator = await I18n.getTranslator(context as any);
  await context.respond(InteractionCallbackTypes.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE, {flags: MessageFlags.EPHEMERAL});
  const removed = await clearSelectedMedia(context, messageId);
  await context.editOrRespond(renderEphemeralDisplay(context, translator, {
    color: (removed) ? EmbedColors.DEFAULT : EmbedColors.ERROR,
    description: translator.translate((removed) ? 'commands.context.select_media.cleared' : 'commands.context.select_media.already_cleared'),
  }));
}


// a Clear row for an argument error that's a `SelectedMediaKindError`, so it can be cleared from where it got in the way
export function selectedMediaErrorComponents(
  errors: Record<string, any>,
  translator: I18n.Translator,
): Components | undefined {
  for (let key in errors) {
    const error = errors[key];
    if (error instanceof SelectedMediaKindError) {
      return createSelectedMediaClearComponents(error.messageId, translator);
    }
  }
  return undefined;
}


// `-# Used your selected media · clears in 3 minutes`, on the replies of a run that used it
export function getSelectedMediaUsedLine(context: {metadata?: Record<string, any>}, translator: I18n.Translator): string | null {
  const selection = context.metadata && context.metadata.selectedMediaUsed;
  if (!selection) {
    return null;
  }
  return '-# ' + translator.translate('commands.context.select_media.used', {
    time: `<t:${Math.floor(selection.expires_at / 1000)}:R>`,
  });
}
