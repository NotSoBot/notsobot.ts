import { Command, Interaction, Structures } from 'detritus-client';
import { InteractionCallbackTypes, MessageComponentButtonStyles, MessageFlags } from 'detritus-client/lib/constants';
import { ComponentContext, Components } from 'detritus-client/lib/utils';

import { deleteSelectedMedia } from '../api';
import { RestResponsesRaw } from '../api/types';
import { EmbedColors, MessageComponentCustomIds } from '../constants';
import SelectedMediaStore from '../stores/selectedmedia';
import UserStore from '../stores/users';

import { SelectedMediaKindError } from './errors';
import * as I18n from './i18n';
import { FindMediaUrlOptions, findMediaUrlInMessage, findMediaUrlsInMessage, findUrlInMessage, renderEphemeralDisplay } from './tools';


// Select Message (`commands/interactions/context-menu/message/media.select.ts`): the message a user picked with the
// message context menu, used by their commands that weren't given media (or text via `^`, or quote/fake-post commands),
// before the channel's history. Kept on every cluster (`SelectedMediaStore`), so looking it up never asks the api.

// the context menu's command id (usage, rules), see `media.select.ts`
export const SELECTED_MEDIA_COMMAND_ID = 'tools.media.select';
export const SELECTED_MESSAGE_TEXT_MAX_LENGTH = 4000;
export const SELECTED_MESSAGE_SNAPSHOT_MAX_BYTES = 60 * 1024;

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


function collectComponentDisplayTexts(components: unknown, out: Array<string>): void {
  if (!Array.isArray(components)) {
    return;
  }
  for (let component of components) {
    if (!component || typeof(component) !== 'object') {
      continue;
    }
    const raw = component as Record<string, any>;
    if (raw.type === 10 && typeof(raw.content) === 'string' && raw.content.trim()) {
      out.push(raw.content.trim());
    }
    if (Array.isArray(raw.components)) {
      collectComponentDisplayTexts(raw.components, out);
    }
    if (raw.accessory && typeof(raw.accessory) === 'object') {
      collectComponentDisplayTexts([raw.accessory], out);
    }
  }
}


export function extractSelectedText(message: Structures.Message): string | null {
  if (message.content && message.content.trim()) {
    return message.content.trim().slice(0, SELECTED_MESSAGE_TEXT_MAX_LENGTH);
  }
  for (let embed of message.embeds.values()) {
    const text = (embed.description || embed.title || '').trim();
    if (text) {
      return text.slice(0, SELECTED_MESSAGE_TEXT_MAX_LENGTH);
    }
  }
  if (message.components.size) {
    const raw = JSON.parse(JSON.stringify(message.components || []));
    const texts: Array<string> = [];
    collectComponentDisplayTexts(raw, texts);
    const joined = texts.join('\n').trim();
    if (joined) {
      return joined.slice(0, SELECTED_MESSAGE_TEXT_MAX_LENGTH);
    }
  }
  return null;
}


function snapshotMember(
  message: Structures.Message,
  guild?: Structures.Guild | null,
): Record<string, any> | undefined {
  const member = message.member || (guild && guild.members.get(message.author.id));
  return (member) ? member.toJSON() : undefined;
}


function snapshotReferencedMessage(
  message: Structures.Message,
  guild?: Structures.Guild | null,
): Record<string, any> {
  const timestamp = (message.timestampUnix) ? message.timestamp.toISOString() : message.createdAt.toISOString();
  const raw: Record<string, any> = {
    attachments: message.attachments.toArray().slice(0, 4).map((attachment) => attachment.toJSON()),
    author: message.author.toJSON(),
    channel_id: message.channelId,
    content: (message.content || '').slice(0, 500),
    embeds: message.embeds.toArray().slice(0, 1).map((embed) => embed.toJSON()),
    guild_id: message.guildId || undefined,
    id: message.id,
    timestamp,
    type: message.type,
  };
  const member = snapshotMember(message, guild);
  if (member) {
    raw.member = member;
  }
  return raw;
}


export function snapshotSelectedMessage(
  message: Structures.Message,
  context: {guild?: Structures.Guild | null, guildId?: string | null},
): Record<string, any> | null {
  if (!message.content && !message.attachments.size && !message.embeds.size && !message.components.size) {
    return null;
  }
  const guild = message.guild || context.guild || null;
  const timestamp = (message.timestampUnix) ? message.timestamp.toISOString() : message.createdAt.toISOString();
  const raw: Record<string, any> = {
    attachments: message.attachments.toArray().slice(0, 10).map((attachment) => attachment.toJSON()),
    author: message.author.toJSON(),
    channel_id: message.channelId,
    content: (message.content || '').slice(0, SELECTED_MESSAGE_TEXT_MAX_LENGTH),
    edited_timestamp: (message.editedTimestamp) ? message.editedTimestamp.toISOString() : undefined,
    embeds: message.embeds.toArray().slice(0, 10).map((embed) => embed.toJSON()),
    flags: message.flags,
    guild_id: message.guildId || context.guildId || undefined,
    id: message.id,
    message_reference: (message.messageReference) ? message.messageReference.toJSON() : undefined,
    timestamp,
    type: message.type,
    webhook_id: message.webhookId || undefined,
  };
  const member = snapshotMember(message, guild);
  if (member) {
    raw.member = member;
  }
  if (message.components.size) {
    raw.components = JSON.parse(JSON.stringify(message.components || []));
  }
  if (message.mentions.size) {
    raw.mentions = message.mentions.toArray().slice(0, 50).map((user) => user.toJSON());
  }
  if (message.referencedMessage) {
    raw.referenced_message = snapshotReferencedMessage(message.referencedMessage, guild);
  }

  const snapshot: Record<string, any> = JSON.parse(JSON.stringify(raw));
  const fits = () => Buffer.byteLength(JSON.stringify(snapshot), 'utf8') <= SELECTED_MESSAGE_SNAPSHOT_MAX_BYTES;
  if (!fits()) {
    delete snapshot.components;
  }
  if (!fits() && Array.isArray(snapshot.embeds) && 1 < snapshot.embeds.length) {
    snapshot.embeds = snapshot.embeds.slice(0, 1);
  }
  if (!fits()) {
    delete snapshot.referenced_message;
  }
  if (!fits()) {
    delete snapshot.mentions;
  }
  if (!fits()) {
    delete snapshot.embeds;
  }
  return snapshot;
}


export function collectSelectedMessage(
  message: Structures.Message,
  context: {guild?: Structures.Guild | null, guildId?: string | null},
): {
  hasDisplayText: boolean,
  items: Array<RestResponsesRaw.SelectedMediaItem>,
  message: Record<string, any> | null,
  text: string | null,
  url: string | null,
} {
  const { items, url } = collectSelectedMedia(message);
  const text = extractSelectedText(message);
  const snapshot = snapshotSelectedMessage(message, context);
  const hasDisplayText = !!text && (!!text.replace(/https?:\/\/\S+/gi, '').trim() || (!items.length && !url));
  return {hasDisplayText, items, message: snapshot, text, url};
}


export function formatSelectedMessageParts(
  found: ReturnType<typeof collectSelectedMessage>,
  translator: I18n.Translator,
): string {
  const keys: Array<string> = [];
  const specificKinds = new Set<SelectedMediaKind>();
  let hasGenericLink = false;
  for (let item of found.items) {
    if (item.kinds.length < SELECTED_MEDIA_KINDS.length) {
      for (let kind of item.kinds) {
        specificKinds.add(kind);
      }
    } else {
      hasGenericLink = true;
    }
  }
  for (let kind of SELECTED_MEDIA_KINDS) {
    if (specificKinds.has(kind)) {
      keys.push(kind);
    }
  }
  if ((found.url && !specificKinds.size) || hasGenericLink) {
    keys.push('link');
  }
  if (found.hasDisplayText) {
    keys.push('text');
  }
  if (!keys.length) {
    if (found.url) {
      keys.push('link');
    } else {
      keys.push('text');
    }
  }
  const names = keys.map((key) => translator.translate(`commands.context.select_media.kind.${key}` as any));
  try {
    return new Intl.ListFormat(translator.language, {style: 'long', type: 'conjunction'}).format(names);
  } catch(error) {
    return names.join(', ');
  }
}


export function getSelectedMedia(context: {userId: string}): RestResponsesRaw.SelectedMedia | null {
  const user = UserStore.getByDiscordId(context.userId);
  return (user) ? SelectedMediaStore.getSelection(user.id) : null;
}


export function reconstructSelectedMessage(
  context: {client: any},
  selection: RestResponsesRaw.SelectedMedia,
): Structures.Message | null {
  if (!selection.message) {
    return null;
  }
  try {
    return new Structures.Message(context.client, selection.message, true);
  } catch(error) {
    return null;
  }
}


export function getSelectedMessage(
  context: {client: any, userId: string},
): {message: Structures.Message, selection: RestResponsesRaw.SelectedMedia} | null {
  const selection = getSelectedMedia(context);
  if (!selection) {
    return null;
  }
  const message = reconstructSelectedMessage(context, selection);
  if (!message) {
    return null;
  }
  return {message, selection};
}


export async function throwSelectedNoTextError(
  context: SelectedMediaContext,
  selection: RestResponsesRaw.SelectedMedia,
): Promise<never> {
  const translator = await I18n.getTranslator(context);
  throw new SelectedMediaKindError(translator.translate('commands.context.select_media.no_text', {
    time: `<t:${Math.floor(selection.expires_at / 1000)}:R>`,
  }), selection.message_id);
}


export async function findSelectedText(
  context: SelectedMediaContext,
): Promise<{message: Structures.Message | null, selection: RestResponsesRaw.SelectedMedia, text: string} | null> {
  if (context.metadata && context.metadata.shouldSkipMediaCheck) {
    return null;
  }
  const selection = getSelectedMedia(context);
  if (!selection) {
    return null;
  }
  if (!selection.text) {
    return throwSelectedNoTextError(context, selection);
  }
  return {
    message: reconstructSelectedMessage(context, selection),
    selection,
    text: selection.text,
  };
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
export async function findSelectedUrl(context: SelectedMediaContext): Promise<{selection: RestResponsesRaw.SelectedMedia, url: string} | null> {
  if (context.metadata && context.metadata.shouldSkipMediaCheck) {
    return null;
  }
  const selection = getSelectedMedia(context);
  if (!selection) {
    return null;
  }
  if (!selection.url) {
    const translator = await I18n.getTranslator(context);
    throw new SelectedMediaKindError(translator.translate('commands.context.select_media.wrong_kind', {
      kinds: translator.translate('commands.context.select_media.kind.link'),
      time: `<t:${Math.floor(selection.expires_at / 1000)}:R>`,
    }), selection.message_id);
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
  const user = await UserStore.getOrFetch(context as any, context.userId);
  if (!user) {
    return false;
  }
  const { removed } = await deleteSelectedMedia({client: context.client}, user.id, {messageId});
  const current = SelectedMediaStore.get(user.id);
  if (removed || (current && (!messageId || current.message_id === messageId))) {
    SelectedMediaStore.apply(user.id, null);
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
