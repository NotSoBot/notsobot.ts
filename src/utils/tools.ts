import { AsyncLocalStorage } from 'async_hooks';
import { URL } from 'url';

import { onlyEmoji } from 'emoji-aware';
import MiniSearch from 'minisearch';
import moment from 'moment';
import 'moment-timezone';

import { Collections, Command, Interaction, Structures } from 'detritus-client';
import {
  ApplicationCommandTypes,
  DiscordAbortCodes,
  DiscordRegexNames,
  INTERACTION_TIMEOUT,
  InteractionCallbackTypes,
  MarkupTimestampStyles,
  MessageComponentButtonStyles,
  MessageEmbedTypes,
  MessageFlags,
  Permissions,
  PremiumUserLimits,
  PremiumUserTypes,
  StickerFormats,
  LOCAL_GUILD_ID,
  MAX_ATTACHMENT_SIZE_PREMIUM,
} from 'detritus-client/lib/constants';
import {
  Components,
  ComponentButton,
  ComponentActionRow,
  ComponentContainer,
  ComponentContext,
  Embed,
  InteractionModalContext,
  Markup,
  PermissionTools,
  intToHex,
  generateWaveform,
  isValidAttachmentUrl,
  regex as discordRegex,
} from 'detritus-client/lib/utils';
import { DiscordHTTPError, Endpoints as DiscordEndpoints, RequestTypes } from 'detritus-client-rest';
import { CamelCaseToSnakeCase, spoilerfy } from 'detritus-client-rest/lib/utils';
import { isArrayBuffer, isBlob, isStream } from 'detritus-rest/lib/is';
import { replacePathParameters } from 'detritus-rest';
import { Snowflake, Timers } from 'detritus-utils';

import { log } from '../log';
import ChannelMembersStore, { ChannelMembersStored } from '../stores/channelmembers';
import GuildMembersStore, { GuildMembersStored } from '../stores/guildmembers';
import CommunitySettingsStore from '../stores/communitysettings';
import SelectedMediaStore from '../stores/selectedmedia';
import UserSettingsStore from '../stores/usersettings';

import { checkDownloadDeadline } from './downloaddeadline';
import { CommandRunCancelledError, DiscordLinkError, UserError } from './errors';
import { getCachedTranslator, getTranslator, randomThinkingText, TranslationKey, Translator } from './i18n';
import { getSelectedMediaUsedLine } from './selectedmedia';

import { Endpoints, deleteJob, fetchJob, moderationSafetyScan, moderationTextScan, utilitiesFetchMedia } from '../api';
import { JobError } from '../api/errors';
import { RestOptions, RestResponsesRaw } from '../api/types';
import { InteractionCommandMetadata } from '../commands/interactions/basecommand';
import { CommandMetadata } from '../commands/prefixed/basecommand';
import { CommandResults, JobRun, JobRunStates, getRunErrorResult, setCommandResult } from '../commandresults';
import { UpsellFeatures, recordUpsell } from '../usageevents';
import {
  CodeLanguages,
  CodeLanguagesToName,
  DateMomentLogFormat,
  DiscordSkuIds,
  EmbedColors,
  GoogleLocalesText,
  LanguageCodesText,
  MessageComponentCustomIds,
  Mimetypes,
  MimetypesToExtension,
  ReminderMessages,
  ReuploadStatuses,
  StatusEmojis,
  TagBlobStorageTypes,
  TagVariableStorageTypes,
  Timezones,
  TimezoneSearchPreferences,
  TimezonesToAliases,
  TimezonesToText,
  PostGalleryTypes,
  UserSettingsResponseDisplayTypes,
  UserSettingsSearchProviders,
  MAX_MEMBERS_FULL_REQUEST,
  MAX_MEMBERS_SAFE,
  MIMETYPES_IMAGE_EMBEDDABLE,
  MIMETYPES_SAFE_EMBED,
  MIMETYPES_VIDEO_EMBEDDABLE,
  SEARCH_PROVIDER_IMAGES_DEFAULT,
  SEARCH_PROVIDER_WEB_DEFAULT,
  SNOWFLAKE_EPOCH,
  TRUSTED_URLS,
  COMMAND_EDIT_DURATION,
} from '../constants';

import * as Formatter from './formatter';
import { queueDeleteOf } from './messagedeletes';
// types only, paginator.ts imports this file
import type { PageObject } from './paginator';
import { claimContextualUpsell, getPremiumUpsellSku, isNoUpsellCommand, linkPremiumSkuName } from './premium';




export async function scanContentForModeration(
  context: Command.Context | Interaction.InteractionContext,
  options: {safe?: boolean, text?: string, url?: string},
) {
  const response = await moderationSafetyScan(context, {
    extractFrames: true,
    safe: options.safe,
    text: options.text,
    urls: (options.url) ? [options.url] : undefined,
  });

  const files: Array<any> = [];
  if (response.media && response.media.zip) {
    const { zip } = response.media;
    response.media.zip = undefined;

    files.push({
      filename: 'frames.zip',
      value: Buffer.from(zip.value, 'base64'),
    });
  }

  files.unshift({
    filename: 'result.json',
    value: JSON.stringify(response, null, 2),
  });

  return editOrReply(context, {files});
}



// matches the max text length the api's /moderation/text-scan accepts, with headroom over a full message (2000 content + 6000 embeds, plus component labels)
const MODERATION_TEXT_MAX_LENGTH = 10000;

// scans text with Shieldstral against Discord's Community Guidelines categories
// `safe` also checks for sexually explicit content, pass false in age-restricted channels
export async function checkNSFW(
  context: Command.Context | Interaction.InteractionContext,
  content: string,
  options: {context?: RestOptions.ModerationTextContext, safe?: boolean} = {},
): Promise<[boolean, RestResponsesRaw.ModerationTextScan | null]> {
  const text = content.trim().slice(0, MODERATION_TEXT_MAX_LENGTH);
  if (!text) {
    return [false, null];
  }

  try {
    const response = await moderationTextScan(context, {
      context: options.context,
      safe: (options.safe === undefined) ? true : options.safe,
      text,
    });
    return [response.unsafe, response];
  } catch(error) {
    // fail closed, block the text if the safety service is down
    log.error('Failed to scan text for moderation', error);
    return [true, null];
  }
}



export function createColorUrl(color: number, width: number = 2, height: number = 2): string {
  return replacePathParameters(
    Endpoints.ApiHosts[Endpoints.apiSurface(Endpoints.Api.IMAGE_CREATE_COLOR_HEX)].URL_PUBLIC +
    Endpoints.Api.PATH + Endpoints.Api.IMAGE_CREATE_COLOR_HEX, {
    format: 'png',
    height: height,
    hex: intToHex(color),
    width: width,
  });
}


export function createTimestampMoment(timestamp: number | string, timezone: string = Timezones.AMERICA_NEW_YORK): moment.Moment {
  return moment(timestamp).tz(timezone);
}


export function createTimestampMomentFromContext(timestamp: number | string, options: {guildId?: string, userId?: string}): moment.Moment {
  const timezone = getTimezoneFromContext(options);
  return createTimestampMoment(timestamp, timezone);
}


export function createTimestampMomentFromGuild(timestamp: number | string, guildId?: string): moment.Moment {
  const timezone = getTimezoneFromGuild(guildId);
  return createTimestampMoment(timestamp, timezone);
}


// `name#1234` for users that still have a discriminator, just `name` for new-style usernames (their discriminator is `0`)
export function formatUserTag(user: {discriminator?: string, username: string}): string {
  return (user.discriminator && user.discriminator !== '0') ? `${user.username}#${user.discriminator}` : user.username;
}

// `name (id)` for audit log reasons
export function formatUserForAuditLog(user: {discriminator?: string, id: string, username: string}): string {
  return `${formatUserTag(user)} (${user.id})`;
}


export function createTimestampStringFromContext(timestamp: number | string, options: {guildId?: string, userId?: string}): string {
  return createTimestampMomentFromContext(timestamp, options).format(DateMomentLogFormat);
}


export function createTimestampStringFromGuild(timestamp: number | string, guildId?: string): string {
  return createTimestampMomentFromGuild(timestamp, guildId).format(DateMomentLogFormat);
}


export function createUserEmbed(user: Structures.User, embed: Embed = new Embed()) {
  embed.setAuthor(
    (user.bot) ? `${formatUserTag(user)} (BOT)` : formatUserTag(user),
    user.avatarUrlFormat(null, {size: 1024}),
    user.jumpLink,
  );
  return embed;
}


export function createUserString(userId: string = '1', user?: Structures.User | null, name?: string): string {
  if (user || name) {
    return `<@${userId}> ${Markup.spoiler(`(${Markup.escape.all(String(user || name))})`)}`;
  }
  return `<@${userId}>`;
}


export function durationToMilliseconds(duration: string): number {
  let milliseconds = 0;
  if (duration.includes(':')) {
    const parts = duration.split(':');
    duration = parts.pop()!;

    milliseconds += (parseInt(parts.pop()!) || 0) * 60 * 1000; // minutes
    milliseconds += (parseInt(parts.pop()!) || 0) * 60 * 60 * 1000; // hours
    milliseconds += (parseInt(parts.pop()!) || 0) * 24 * 60 * 60 * 1000; // days
  }
  if (!isNaN(duration as any)) {
    milliseconds += (parseFloat(duration) || 0) * 1000;
  }
  return milliseconds;
}


export function editOrReply(context: ComponentContext | InteractionModalContext, options: Command.EditOrReply | string): Promise<void>
export function editOrReply(context: Command.Context, options: Command.EditOrReply | string): Promise<Structures.Message>
export function editOrReply(context: Interaction.InteractionContext, options: Structures.InteractionEditOrRespond | string): Promise<void>
export function editOrReply(context: Command.Context | Interaction.InteractionContext | ComponentContext | InteractionModalContext, options: Command.EditOrReply | Structures.InteractionEditOrRespond | string): Promise<Structures.Message | void>
export async function editOrReply(
  context: Command.Context | Interaction.InteractionContext | ComponentContext | InteractionModalContext,
  options: Command.EditOrReply | Structures.InteractionEditOrRespond | string = {},
): Promise<Structures.Message | void> {
  // the trigger was edited (re-running the command) or deleted, the reply belongs to the newer run now
  if (isCommandRunCancelled(context)) {
    throw new CommandRunCancelledError();
  }

  if (typeof(options) === 'string') {
    options = {content: options};
  }

  await prepareFiles(context, options);

  if (context instanceof ComponentContext || context instanceof InteractionModalContext) {
    await context.editOrRespond({
      ...options,
      allowedMentions: {parse: [], ...options.allowedMentions},
    });
    return;
  } else if (context instanceof Interaction.InteractionContext) {
    options = await addSelectedMediaUsedLine(context, options);
    checkDownloadDeadline();
    await context.editOrRespond({
      ...options,
      allowedMentions: {parse: [], ...options.allowedMentions},
    });
    checkDownloadDeadline();
    return;
  }

  options = await addSelectedMediaUsedLine(context, options);
  options = await addPrefixSlashTip(context, options as Command.EditOrReply);
  // the run's thinking reply finishes its edits first, this reply takes its place. not when it's a thinking reply editing
  // itself (or one it took over from, still finishing an edit)
  const ownEdit = thinkingReplyOwnEdits.getStore();
  if (ownEdit && ownEdit.context === context) {
    return sendPrefixReply(context, options as Command.EditOrReply, null, true);
  }
  // from here (nothing awaited in between) the run's own reply is on its way: the command's own thinking reply can't
  // start anymore (`ThinkingReply`'s constructor), the one that's already going is the `thinking` stopped below. the
  // 2s typing trigger used to start one while a file was still uploading, over a tag's stopped one: it edited the
  // result into "Thinking..." and `finishThinkingReply` deleted that as an orphan
  const thinking = thinkingReplies.get(context) || null;
  const runReply = getRunReply(context);
  runReply.replying++;
  try {
    if (thinking) {
      await thinking.stop();
    }
    return await sendPrefixReply(context, options as Command.EditOrReply, thinking, false);
  } finally {
    runReply.replying--;
  }
}

// plain text (and nothing else to show) as a top-level text display, so an edit of a components v2 message stays one.
// what has embeds or files is left as it was, those need their own components v2 layout. an empty `components` (like
// the tag nsfw filter clearing them) is no components
function plainContentAsTextDisplay<T extends Command.EditOrReply | Structures.InteractionEditOrRespond>(options: T): T {
  const components: any = options.components;
  const hasComponents = !!components && (
    (Array.isArray(components)) ? !!components.length :
    (components instanceof Components) ? !!components.components.length : true
  );
  if (
    !options.content || hasComponents || (options as Command.EditOrReply).embed ||
    (options.embeds && options.embeds.length) || (options.files && options.files.length)
  ) {
    return options;
  }
  const display = new Components();
  display.addTextDisplay({content: options.content});
  return {...options, components: display, content: ''};
}

// `editOrReply`'s prefix reply once the run's thinking reply is out of its way (`thinking`, the one this reply replaces).
// `isOwnEdit` is a thinking reply's own edit
async function sendPrefixReply(
  context: Command.Context,
  options: Command.EditOrReply,
  thinking: ThinkingReply | null,
  isOwnEdit: boolean,
): Promise<Structures.Message> {
  // again after the awaits (a big file's separate upload takes a while): an edit of the trigger in the meantime gave
  // the reply to the newer run, editing it now would put this result over its thinking message
  if (isCommandRunCancelled(context)) {
    throw new CommandRunCancelledError();
  }

  // discord can't edit a components v2 message back into plain content, so detritus would delete the reply and send a
  // new one (an edit re-running the command over a finished media result, then replying with its thinking text). plain
  // text as a top-level text display looks the same and keeps it to an edit
  const response = context.response;
  if (response && response.hasFlagComponentsV2 && !response.deleted) {
    options = plainContentAsTextDisplay(options);
  }

  // detritus edits a stored reply with `attachments: []` unless told otherwise, dropping its files, so components that
  // still point at one of them (`attachment://name`, like a media result losing its picker rows) need them kept or
  // discord refuses the edit
  if (
    response && !response.deleted && response.attachments.length && options.components && !options.attachments &&
    !(options.files && options.files.length)
  ) {
    // an edit of only the rows of a plain or embed reply leaves its content and embeds as they are, they still show
    // (or point at) every file, like the grid of a pixel art reply losing its buttons in the legacy displays
    const onlyComponents = (
      !response.hasFlagComponentsV2 && options.content === undefined && options.embed === undefined &&
      options.embeds === undefined
    );
    const json = JSON.stringify(options.components);
    const kept = (onlyComponents) ? response.attachments.toArray() : response.attachments.filter((x) => {
      return json.includes(`attachment://${x.filename}`);
    });
    if (kept.length) {
      options = {...options, attachments: kept.map((x) => ({filename: x.filename, id: x.id}))};
    }
  }

  const startedAt = Date.now();
  let message: Structures.Message;
  try {
    message = await context.editOrReply({
      reference: true,
      ...options,
      allowedMentions: {parse: [], repliedUser: false, ...options.allowedMentions},
    });
  } catch(error) {
    logSlowPrefixReply(context, options, startedAt, response, null, isOwnEdit);
    throw error;
  }
  logSlowPrefixReply(context, options, startedAt, response, message, isOwnEdit);
  // detritus sends a trigger's replies one at a time, so the last one to finish is what the reply message shows
  const runReply = getRunReply(context);
  if (isOwnEdit) {
    runReply.shows = RunReplyShows.THINKING;
  } else {
    runReply.replied = true;
    runReply.shows = RunReplyShows.REPLY;
  }
  if (thinking) {
    thinking.replaced = true;
  }
  return message;
}

// a prefix reply's call that took this long gets a log line
const SLOW_REPLY_LOG_AFTER = 2000;

// recordings showed a tag's file on screen 1 to 10 seconds before its reply call came back (what let the 2s thinking
// reply land on the result). the message's own timestamp (its id's for a new one, its edit time for an edit) is when
// discord had it, so the line splits the wait into before that (the upload, or queued behind the trigger's previous
// reply) and after (the answer coming back to us). discord's clock isn't ours, so either part can be a few ms off
function logSlowPrefixReply(
  context: Command.Context,
  options: Command.EditOrReply,
  startedAt: number,
  previous: Structures.Message | null,
  message: Structures.Message | null,
  isOwnEdit: boolean,
): void {
  const now = Date.now();
  const took = now - startedAt;
  if (took < SLOW_REPLY_LOG_AFTER) {
    return;
  }
  const parts: Array<string> = [];
  if (message) {
    const isEdit = !!previous && previous.id === message.id;
    const hadAt = (isEdit) ? message.editedAtUnix : message.createdAtUnix;
    parts.push(`${(isEdit) ? 'edit of' : 'new message'} ${message.id} took ${took}ms`);
    if (hadAt) {
      parts.push(`discord had it ${hadAt - startedAt}ms in and answered ${now - hadAt}ms later`);
    }
  } else {
    parts.push(`failed after ${took}ms`);
  }
  const files = options.files || [];
  if (files.length) {
    const size = files.reduce((x, file) => x + ((file.value && file.value.length) || 0), 0);
    parts.push(`${files.length} file${(files.length === 1) ? '' : 's'} of ${formatMemory(size, 2)}`);
  }
  if (isOwnEdit) {
    parts.push('thinking text');
  }
  const name = (context.command) ? context.command.name : 'unknown';
  log.warn(`Slow prefix reply (${name}, shard #${context.shardId}): ${parts.join(', ')}`);
}

// discord can't edit a components v2 response back into plain content with an attachment (the flag can't be removed),
// so send it as a follow-up and delete the response instead, like detritus does for prefix replies
export async function replaceInteractionResponse(
  context: Interaction.InteractionContext,
  options: Structures.InteractionEditOrRespond,
): Promise<void> {
  if (isCommandRunCancelled(context)) {
    throw new CommandRunCancelledError();
  }
  await prepareFiles(context, options);
  const message = await context.createMessage({
    ...options,
    allowedMentions: {parse: [], ...options.allowedMentions},
  });
  checkDownloadDeadline();
  // the response that's recorded once the run's job ends (`onFinally`), the original's deleted below: `/undo` and a
  // trigger's delete couldn't find the result otherwise
  if (message) {
    context.metadata = context.metadata || {};
    context.metadata.replacedResponseId = message.id;
  }
  // the result is already out, a response we couldn't delete shouldn't turn into a failure
  await context.deleteResponse().catch(() => {});
}

// Discord caps a message request at 25 MiB. Reserve 4% of the applicable limit for JSON and multipart headers.
const MAX_MESSAGE_REQUEST_BYTES = 25 * 1024 * 1024;

export async function prepareFiles(
  context: Command.Context | Interaction.InteractionContext | ComponentContext | InteractionModalContext,
  options: Command.EditOrReply | Structures.InteractionEditOrRespond,
): Promise<void> {
  const files = [...(options.files || []), ...(options.file ? [options.file] : [])];
  if (!files.length) {
    return;
  }
  const limit = (context instanceof InteractionModalContext && context.interaction.attachmentSizeLimit) || context.maxAttachmentSize;
  const tooLarge = () => new UserError(getCachedTranslator(context).translate('api_errors.file_too_large_max_size', {
    max_size: formatMemory(limit),
  }));
  const sizes: number[] = [];
  for (const file of files) {
    if (isStream(file.value)) {
      // Detritus buffers multipart streams too. Stop reading as soon as this destination's limit is exceeded.
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of file.value) {
        const buffer = ArrayBuffer.isView(chunk)
          ? Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength) : Buffer.from(chunk);
        length += buffer.length;
        if (length > limit) throw tooLarge();
        chunks.push(buffer);
      }
      file.value = Buffer.concat(chunks, length);
    }
    const value = file.value;
    const size = isBlob(value) ? value.size :
      (isArrayBuffer(value) || ArrayBuffer.isView(value)) ? value.byteLength : Buffer.byteLength(String(value));
    if (size > limit) throw tooLarge();
    sizes.push(size);
  }
  if (sizes.reduce((sum, size) => sum + size, 0) < Math.min(limit, MAX_MESSAGE_REQUEST_BYTES) * 0.96) {
    options.file = undefined;
    options.files = files;
    return;
  }

  // User-installed interactions can originate in a channel the bot cannot access.
  let channelId = '560594334408245248';
  if (context instanceof Command.Context) {
    channelId = context.channelId;
  } else if (context.interaction.isBotPresent && (context.inDm || context.channel?.canView) && context.channelId) {
    channelId = context.channelId;
  }
  const uploads = files.map((file, index) => {
    const named = {...file, filename: file.filename || file.value?.name || `blob-${index}`};
    const {filename} = (file.hasSpoiler || options.hasSpoiler) ? spoilerfy(named) : named;
    return {id: CamelCaseToSnakeCase._FileId(file, index), filename: filename!, fileSize: sizes[index]};
  });
  const {attachments} = await context.rest.createChannelAttachments(channelId, {files: uploads});
  const slots = new Map(Array.from(attachments.values(), (slot) => [String(slot.id), slot]));
  if (slots.size !== uploads.length || uploads.some(({id}) => !slots.has(String(id)))) {
    throw new Error('Discord returned incomplete attachment upload slots');
  }
  const prepared = [...(options.attachments || [])];
  for (const [index, {id, filename}] of uploads.entries()) {
    const file = files[index];
    const slot = slots.get(String(id))!;
    await slot.upload(file.value);
    const attachment = {
      id, filename, description: file.description, durationSecs: file.durationSecs, isSpoiler: file.isSpoiler,
      title: file.title, waveform: file.waveform, originalContentType: file.contentType,
    };
    const previous = prepared.findIndex((item) => String(item.id) === String(id));
    const uploaded = {...attachment, ...(previous < 0 ? {} : prepared[previous]), uploadedFilename: slot.uploadFilename};
    if (previous < 0) prepared.push(uploaded);
    else prepared[previous] = uploaded;
  }
  // Only replace the multipart files once every upload has succeeded.
  options.attachments = prepared;
  options.file = undefined;
  options.files = [];
}


export async function fetchMemberOrUserById(
  context: Command.Context | Interaction.InteractionContext,
  userId: string,
  memberOnly: boolean = false,
): Promise<Structures.Member | Structures.User | null> {
  if (context.user.id === userId) {
    if (memberOnly) {
      if (context.member) {
        return context.member;
      }
    } else {
      return context.member || context.user;
    }
  }

  if (context instanceof Command.Context) {
    const mention = context.message.mentions.get(userId);
    if (mention) {
      if (memberOnly) {
        if (mention instanceof Structures.Member) {
          return mention;
        }
      } else {
        return mention;
      }
    }
  }

  try {
    const { guild } = context;
    if (guild) {
      const member = guild.members.get(userId);
      if (member) {
        if (member.isPartial) {
          return await guild.fetchMember(userId);
        }
        return member;
      }
      return await guild.fetchMember(userId);
    }
    if (memberOnly) {
      return null;
    }
    if (context.users.has(userId)) {
      return context.users.get(userId) as Structures.User;
    }
    return await context.rest.fetchUser(userId);
  } catch(error) {
    // UNKNOWN_MEMBER == userId exists
    // UNKNOWN_USER == userId doesn't exist
    switch (error.code) {
      case DiscordAbortCodes.UNKNOWN_MEMBER: {
        if (memberOnly) {
          return null;
        }
        return await context.rest.fetchUser(userId);
      };
      case DiscordAbortCodes.UNKNOWN_USER: {
        return null;
      };
      default: {
        throw error;
      };
    }
  }
  return null;
}


function isURLTrusted(value: string): boolean {
  const url = new URL(value);
  return TRUSTED_URLS.includes(url.host);
}


// a still of a video from discord's media proxy. attachment urls are signed (`?ex=..&is=..&hm=..&`), so `?format=png`
// can't just be added on the end, it became a `?format` parameter the proxy ignores and the video came back
function proxyUrlAsPng(proxyUrl: string): string {
  if (proxyUrl.endsWith('?') || proxyUrl.endsWith('&')) {
    return proxyUrl + 'format=png';
  }
  return proxyUrl + ((proxyUrl.includes('?')) ? '&' : '?') + 'format=png';
}


export interface FindMediaUrlOptions {
  audio?: boolean,
  image?: boolean,
  // leave out attachments with these extensions (`.veg`, `.cube`), for commands that take one next to the media (tags
  // still get them as FILE_n)
  skipFiles?: Array<string>,
  text?: boolean,
  video?: boolean,
}


export function isFileAttachment(attachment: Structures.Attachment, extensions?: Array<string>): boolean {
  if (!extensions || !attachment.filename) {
    return false;
  }
  const filename = attachment.filename.toLowerCase();
  return extensions.some((extension) => filename.endsWith(extension));
}


export function findFileUrlInMessage(message: Structures.Message, extensions: string | Array<string>): null | string {
  if (!Array.isArray(extensions)) {
    extensions = [extensions];
  }
  for (let [attachmentId, attachment] of message.attachments) {
    if (isFileAttachment(attachment, extensions)) {
      return attachment.url || attachment.proxyUrl || null;
    }
  }
  return null;
}


export function findMediaUrlInAttachment(
  attachment: Structures.Attachment,
  options?: FindMediaUrlOptions,
): null | string {
  if (options && isFileAttachment(attachment, options.skipFiles)) {
    return null;
  }
  const findAudio = (!options || options.audio || options.audio === undefined);
  const findImage = (!options || options.image || options.image === undefined);
  const findText = (!options || !!options.text);
  const findVideo = (!options || options.video || options.video === undefined);

  // Has proxy url
  // is Audio or is Image/Video w/ height or width
  if (attachment.proxyUrl) {
    if (!findText && attachment.contentType && (
      attachment.contentType.startsWith('text/') || attachment.contentType.startsWith('application/json')
    )) {
      return null;
    } else if (!findAudio && attachment.isAudio) {
      return null;
    } else if ((!findImage || !(attachment.height || attachment.width)) && attachment.isImage) {
      return null;
    } else if (attachment.isVideo) {
      if ((!findImage && !findVideo) || !(attachment.height || attachment.width)) {
        return null;
      }
      if (findImage && !findVideo) {
        return proxyUrlAsPng(attachment.proxyUrl);
      }
    }
    return (attachment.url && isURLTrusted(attachment.url)) ? attachment.url : attachment.proxyUrl;
  }
  return null;
}


export function findMediaUrlInComponent(
  component: Structures.ComponentsTopLevel | Structures.ComponentMediaGalleryItem,
  options?: FindMediaUrlOptions,
): null | string {
  if (component instanceof Structures.ComponentMediaGallery) {
    for (let item of component.items.values()) {
      const url = findMediaUrlInComponent(item, options);
      if (url) {
        return url;
      }
    }
  } else if (component instanceof Structures.ComponentContainer) {
    const components = component.components.toArray().sort((x, y) => {
      // put gallery first, then file, then the rest (a positive result used to sort them last)
      const rank = (z: any) => (z instanceof Structures.ComponentMediaGallery) ? 0 : (z instanceof Structures.ComponentFile) ? 1 : 2;
      return rank(x) - rank(y);
    });
    for (let child of components) {
      const url = findMediaUrlInComponent(child, options);
      if (url) {
        return url;
      }
    }
  }

  const findAudio = (!options || options.audio || options.audio === undefined);
  const findImage = (!options || options.image || options.image === undefined);
  const findText = (!options || !!options.text);
  const findVideo = (!options || options.video || options.video === undefined);

  if (component instanceof Structures.ComponentFile) {
    const { file } = component;
    if (file.isAudio) {
      if (findAudio) {
        return file.url || file.proxyUrl!; // (file.url && isURLTrusted(file.url)) ? file.url : file.proxyUrl!;
      }
    } else if (file.isImage) {
      if (findImage && (file.height || file.width)) {
        return file.url || file.proxyUrl!; // (file.url && isURLTrusted(file.url)) ? file.url : file.proxyUrl!;
      }
    } else if (file.isText) {
      if (findText) {
        return file.url || file.proxyUrl!; // (file.url && isURLTrusted(file.url)) ? file.url : file.proxyUrl!;
      }
    } else if (file.isVideo) {
      if (findVideo && (file.height || file.width)) {
        return file.url || file.proxyUrl!; // (file.url && isURLTrusted(file.url)) ? file.url : file.proxyUrl!;
      }
    }
  } else if (component instanceof Structures.ComponentMediaGalleryItem) {
    const { media } = component;
    if (media.isImage) {
      if (findImage && (media.height || media.width)) {
        return media.url || media.proxyUrl!; // (media.url && isURLTrusted(media.url)) ? media.url : media.proxyUrl!;
      }
    } else if (media.isVideo) {
      if (findVideo && (media.height || media.width)) {
        return media.url || media.proxyUrl!; // (media.url && isURLTrusted(media.url)) ? media.url : media.proxyUrl!;
      }
    }
  } else if (component instanceof Structures.ComponentSection) {
    if (component.accessory instanceof Structures.ComponentThumbnail) {
      const { media } = component.accessory;
      if (media.isImage) {
        if (findImage && (media.height || media.width)) {
          return media.url || media.proxyUrl!; // (media.url && isURLTrusted(media.url)) ? media.url : media.proxyUrl!;
        }
      } else if (media.isVideo) {
        // should not happen
        if (findVideo && (media.height || media.width)) {
          return media.url || media.proxyUrl!; // (media.url && isURLTrusted(media.url)) ? media.url : media.proxyUrl!;
        }
      }
    }
  }

  /*
  if (attachment.proxyUrl) {
    if (!findText && attachment.contentType && (
      attachment.contentType.startsWith('text/') || attachment.contentType.startsWith('application/json')
    )) {
      return null;
    } else if (!findAudio && attachment.isAudio) {
      return null;
    } else if ((!findImage || !(attachment.height || attachment.width)) && attachment.isImage) {
      return null;
    } else if (attachment.isVideo) {
      if ((!findImage && !findVideo) || !(attachment.height || attachment.width)) {
        return null;
      }
      if (findImage && !findVideo) {
        return attachment.proxyUrl + '?format=png';
      }
    }
    if (attachment.url) {
      const url = new URL(attachment.url);
      if (TRUSTED_URLS.includes(url.host)) {
        return attachment.url;
      }
    }
    return attachment.proxyUrl;
  }
  */
  return null;
}


// search commands whose result url is what should be used instead of the thumbnail (like .yt then .dl)
const SEARCH_COMMAND_URL_PREFIXES: Array<string> = [
  'https://youtu.be/',
];

// the title line of our own responses, `### [title](url)` in components v2 and `**[title](<url>)**` in text
const DISPLAY_TITLE_URL_REGEX = /^(?:### |\*\*)\[.*\]\(<?(https?:\/\/[^\s<>]+?)>?\)(?:\*\*)?$/;

// the first text display in the message, including ones inside a container or section
function findFirstTextDisplayContent(
  components: Iterable<Structures.ComponentsTopLevel | Structures.ComponentTextDisplay | Structures.ComponentUnknown>,
): null | string {
  for (let component of components) {
    if (component instanceof Structures.ComponentTextDisplay) {
      return component.content;
    } else if (component instanceof Structures.ComponentContainer || component instanceof Structures.ComponentSection) {
      const content = findFirstTextDisplayContent(component.components.values());
      if (content !== null) {
        return content;
      }
    }
  }
  return null;
}

// the result url from our own search command responses, it's on the title like the embed url used to be
export function findSearchCommandUrl(message: Structures.Message): null | string {
  if (!message.fromMe) {
    return null;
  }
  for (let [embedId, embed] of message.embeds) {
    if (embed.url && SEARCH_COMMAND_URL_PREFIXES.some((prefix) => embed.url!.startsWith(prefix))) {
      return embed.url;
    }
  }
  const content = (message.hasFlagComponentsV2) ? findFirstTextDisplayContent(message.components.values()) : message.content;
  if (content) {
    const [ title ] = content.split('\n');
    const match = title.match(DISPLAY_TITLE_URL_REGEX);
    if (match && SEARCH_COMMAND_URL_PREFIXES.some((prefix) => match[1].startsWith(prefix))) {
      return match[1];
    }
  }
  return null;
}


const X_MEDIA_PREVIEW_URL_PREFIX = 'https://jf.x.com/images/media-preview/';

export function findMediaUrlInEmbed(
  embed: Structures.MessageEmbed,
  ignoreGIFV: boolean = false,
  options?: FindMediaUrlOptions,
): null | string {
  const findImage = (!options || options.image || options.image === undefined);
  const findVideo = (!options || options.video || options.video === undefined);

  if (!ignoreGIFV && embed.type === MessageEmbedTypes.GIFV && findImage) {
    // try to use our own unfurler for the url since it'll use the thumbnail
    // imgur returns the .gif image in thumbnail, so check if that ends with .gif
    const url = findMediaUrlInEmbed(embed, true, options);
    if (url && url.endsWith('.gif')) {
      return url;
    }
    // klipy returns the animated .webp image in thumbnail
    if (url && url.endsWith('webp')) {
      return url;
    }
    if (embed.url) {
      return embed.url;
    }
    return null;
  }
  // x.com gives discordbot a generated card for video/gif posts (a still with a play button drawn on it), not the media
  // https://jf.x.com/images/media-preview/2116934542149697990, so use the post url and let the api's x downloader get it
  if (embed.url && embed.image && embed.image.url && embed.image.url.startsWith(X_MEDIA_PREVIEW_URL_PREFIX)) {
    return embed.url;
  }
  const { video } = embed;
  if (video && (video.height || video.width)) {
    if (findVideo && video.url) {
      if (embed.url && (video.url.startsWith('https://www.youtube.com/embed/') || video.url.startsWith('https://www.redditmedia.com/mediaembed/'))) {
        return embed.url;
      }
      return video.url;
    }
    if (video.proxyUrl) {
      if (findVideo) {
        return video.proxyUrl;
      }
      if (findImage) {
        return proxyUrlAsPng(video.proxyUrl);
      }
    }
  }
  const { image } = embed;
  if (image && image.proxyUrl && (image.height || image.width) && findImage) {
    if (image.url) {
      return image.url; // just return the image url since we added support for APNGs
      /*
      const url = new URL(image.url);
      if (TRUSTED_URLS.includes(url.host)) {
        return image.url;
      }
      */
    }
    return image.proxyUrl;
  }
  const { thumbnail } = embed;
  if (thumbnail && thumbnail.proxyUrl && (thumbnail.height || thumbnail.width) && findImage) {
    if (thumbnail.url) {
      return thumbnail.url; // just return the image url since we added support for APNGs
      /*
      const url = new URL(thumbnail.url);
      if (TRUSTED_URLS.includes(url.host)) {
        return thumbnail.url;
      }
      */
    }
    return thumbnail.proxyUrl;
  }
  return null;
}


export function findMediaUrlInMessage(
  message: Structures.Message,
  url?: null | string,
  options?: FindMediaUrlOptions,
  ignoreEmbed?: boolean,
  ignoreContent?: boolean,
): null | string {
  const findImage = (!options || options.image || options.image === undefined);

  if (url && !ignoreEmbed) {
    for (let [embedId, embed] of message.embeds) {
      if (embed.url === url) {
        return findMediaUrlInEmbed(embed, false, options);
      }
    }
  }
  if (!ignoreEmbed) {
    // checked before components since the thumbnail is in a gallery
    const searchUrl = findSearchCommandUrl(message);
    if (searchUrl) {
      return searchUrl;
    }
  }
  for (let [attachmentId, attachment] of message.attachments) {
    const url = findMediaUrlInAttachment(attachment, options);
    if (url) {
      return url;
    }
  }
  if (message.hasFlagComponentsV2) {
    const components = message.components.toArray().sort((x, y) => {
      // put gallery first, then container, then the rest (a positive result used to sort them last)
      const rank = (z: any) => (z instanceof Structures.ComponentMediaGallery) ? 0 : (z instanceof Structures.ComponentFile || z instanceof Structures.ComponentContainer) ? 1 : 2;
      return rank(x) - rank(y);
    });
    for (let component of components) {
      const url = findMediaUrlInComponent(component, options);
      if (url) {
        return url;
      }
    }
  }
  if (!ignoreEmbed) {
    for (let [embedId, embed] of message.embeds) {
      if (message.fromMe) {
        if (embed.url && embed.image && embed.title && embed.title === 'Video Post') {
          return embed.url;
        }
      }
      const url = findMediaUrlInEmbed(embed, false, options);
      if (url) {
        return url;
      }
    }
  }
  if (findImage) {
    for (let [stickerId, sticker] of message.stickerItems) {
      return sticker.assetUrl;
    }
  }
  if (ignoreContent !== undefined && !ignoreContent) {
    let value = message.content;

    {
      const { matches } = discordRegex(DiscordRegexNames.MENTION_USER, value) as {matches: Array<{id: string}>};
      if (matches.length) {
        const [ { id: userId } ] = matches;
    
        // pass it onto the next statement
        if (isSnowflake(userId)) {
          value = userId;
        }
      }
    }

    // it's just the snowflake of a user
    if (isSnowflake(value)) {
      const userId = value;

      let user: Structures.Member | Structures.User | null = null;
      if (message.mentions.has(userId)) {
        user = message.mentions.get(userId) as Structures.Member | Structures.User;
      } else if (message.guild && message.guild.members.has(userId)) {
        user = message.guild.members.get(userId)!;
      } else if (message.client.users.has(userId)) {
        user = message.client.users.get(userId)!;
      }

      if (user) {
        return user.avatarUrlFormat(null, {size: 1024});
      }
    }

    // it's <a:emoji:id>
    {
      const { matches } = discordRegex(DiscordRegexNames.EMOJI, value) as {matches: Array<{animated: boolean, id: string}>};
      if (matches.length) {
        const [ { animated, id } ] = matches;
        const format = (animated) ? 'gif' : 'png';
        return DiscordEndpoints.CDN.URL + DiscordEndpoints.CDN.EMOJI(id, format);
      }
    }

    // it's an unicode emoji
    {
      const emojis = onlyEmoji(value);
      if (emojis && emojis.length) {
        for (let emoji of emojis) {
          const codepoint = toCodePoint(emoji);
          const codepointForTwemoji = toCodePointForTwemoji(emoji);
          return Endpoints.CUSTOM.TWEMOJI_SVG(codepointForTwemoji) + '?codepoint=' + encodeURIComponent(codepoint);
        }
      }
    }

    // it's a url
    {
      const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, value) as {matches: Array<{text: string}>};
      if (matches.length) {
        const [ { text } ] = matches;
        return text;
      }
    }
  }
  for (let snapshot of message.messageSnapshots.values()) {
    const text = findMediaUrlInMessage(snapshot.message, url, options, ignoreEmbed, ignoreContent);
    if (text) {
      return text;
    }
  }
  return null;
}


export function findMediaUrlInMessages(
  messages: Collections.BaseCollection<string, Structures.Message> | Array<Structures.Message>,
  options?: FindMediaUrlOptions,
  ignoreEmbed?: boolean,
  ignoreContent?: boolean,
): null | string {
  for (const message of messages.values()) {
    const url = findMediaUrlInMessage(message, null, options, ignoreEmbed, ignoreContent);
    if (url) {
      return url;
    }
  }
  return null;
}


export function findMediaUrlsInMessage(
  message: Structures.Message,
  options?: FindMediaUrlOptions,
  ignoreEmbed?: boolean,
): Array<string> {
  const findImage = (!options || options.image || options.image === undefined);

  const urls = new Set<string>();
  if (!ignoreEmbed) {
    // skip the thumbnail, the result url is the media
    const searchUrl = findSearchCommandUrl(message);
    if (searchUrl) {
      return [searchUrl];
    }
  }
  for (let [attachmentId, attachment] of message.attachments) {
    const url = findMediaUrlInAttachment(attachment, options);
    if (url) {
      urls.add(url);
    }
  }

  if (message.hasFlagComponentsV2) {
    const components = message.components.toArray().sort((x, y) => {
      // put gallery first, then container, then the rest (a positive result used to sort them last)
      const rank = (z: any) => (z instanceof Structures.ComponentMediaGallery) ? 0 : (z instanceof Structures.ComponentFile || z instanceof Structures.ComponentContainer) ? 1 : 2;
      return rank(x) - rank(y);
    });
    for (let component of components) {
      if (component instanceof Structures.ComponentContainer) {
        const children = component.components.toArray().sort((x, y) => {
          // put gallery first, then file, then the rest (a positive result used to sort them last)
          const rank = (z: any) => (z instanceof Structures.ComponentMediaGallery) ? 0 : (z instanceof Structures.ComponentFile) ? 1 : 2;
          return rank(x) - rank(y);
        });
        for (let child of children) {
          if (child instanceof Structures.ComponentMediaGallery) {
            for (let item of child.items.values()) {
              const url = findMediaUrlInComponent(item, options);
              if (url) {
                urls.add(url);
              }
            }
            continue;
          }
          const url = findMediaUrlInComponent(child, options);
          if (url) {
            urls.add(url);
          }
        }
      } else if (component instanceof Structures.ComponentMediaGallery) {
        // every item, this used to pass the gallery itself so only its first image was ever found
        for (let item of component.items.values()) {
          const url = findMediaUrlInComponent(item, options);
          if (url) {
            urls.add(url);
          }
        }
      } else {
        const url = findMediaUrlInComponent(component, options);
        if (url) {
          urls.add(url);
        }
      }
    }
  }
  if (!ignoreEmbed) {
    for (let [embedId, embed] of message.embeds) {
      if (message.fromMe) {
        if (embed.url && embed.image && embed.title && embed.title === 'Video Post') {
          urls.add(embed.url);
          continue;
        }
      }

      const url = findMediaUrlInEmbed(embed, false, options);
      if (url) {
        urls.add(url);
      }
    }
  }
  if (findImage) {
    for (let [stickerId, sticker] of message.stickerItems) {
      urls.add(sticker.assetUrl);
    }
  }
  for (let snapshot of message.messageSnapshots.values()) {
    const urlsFound = findMediaUrlsInMessage(snapshot.message, options, ignoreEmbed);
    for (let url of urlsFound) {
      urls.add(url);
    }
  }
  return (urls.size) ? Array.from(urls) : [];
}


export function findMediaUrlsInMessages(
  messages: Collections.BaseCollection<string, Structures.Message> | Array<Structures.Message>,
  options?: FindMediaUrlOptions,
  ignoreEmbed?: boolean,
): Array<string> {
  const urls = new Set<string>();
  for (const message of messages.values()) {
    const urlsFound = findMediaUrlsInMessage(message, options, ignoreEmbed);
    for (let url of urlsFound) {
      urls.add(url);
    }
  }
  return (urls.size) ? Array.from(urls) : [];
}



export function findUrlInMessage(
  message: Structures.Message,
  url?: null | string,
  options?: FindMediaUrlOptions,
): null | string {
  if (message.content) {
    const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, message.content) as {matches: Array<{text: string}>};
    if (matches.length) {
      const [ { text } ] = matches;
      return text;
    }
  }
  for (let snapshot of message.messageSnapshots.values()) {
    const text = findUrlInMessage(snapshot.message, url, options);
    if (text) {
      return text;
    }
  }
  return findMediaUrlInMessage(message, url, options);
}


export function findUrlInMessages(
  messages: Collections.BaseCollection<string, Structures.Message> | Array<Structures.Message>,
  options?: FindMediaUrlOptions,
): null | string {
  for (const message of messages.values()) {
    const url = findUrlInMessage(message, null, options);
    if (url) {
      return url;
    }
  }
  return null;
}



export function findUrlsInMessage(
  message: Structures.Message,
  options?: FindMediaUrlOptions,
): Array<string> {
  const urls = findMediaUrlsInMessage(message, options);
  if (message.content) {
    const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, message.content) as {matches: Array<{text: string}>};
    if (matches.length) {
      const [ { text } ] = matches;
      return Array.from(new Set<string>([text, ...urls]));
    }
  }
  return urls;
}


export function findUrlsInMessages(
  messages: Collections.BaseCollection<string, Structures.Message> | Array<Structures.Message>,
  options?: FindMediaUrlOptions,
): Array<string> {
  const urls = new Set<string>();
  for (const message of messages.values()) {
    const urlsFound = findUrlsInMessage(message, options);
    for (let url of urlsFound) {
      urls.add(url);
    }
  }
  return (urls.size) ? Array.from(urls) : [];
}



/** Member Chunking */

// loads every member of a guild we don't have all of yet (`guild.isReady`), the same options everywhere so concurrent
// calls for a guild share one request. false (nothing requested) for guilds above `MAX_MEMBERS_FULL_REQUEST`
export async function requestAllGuildMembers(guild: Structures.Guild): Promise<boolean> {
  if (MAX_MEMBERS_FULL_REQUEST < guild.memberCount) {
    return false;
  }
  await guild.requestMembers({
    limit: 0,
    presences: true,
    query: '',
    timeout: 10000,
  });
  return true;
}


// for guilds too big to load in full: discord's own search, the members whose username or nickname starts with
// `username` (at most 100, its limit). a name only matched in the middle isn't found unless it's already cached
export async function requestGuildMembersByName(guild: Structures.Guild, username: string): Promise<void> {
  await guild.requestMembers({
    limit: 100,
    presences: true,
    query: username,
    timeout: 10000,
  });
}


export async function findMemberByChunk(
  context: Command.Context | Interaction.InteractionContext,
  username: string,
  discriminator?: null | string,
): Promise<Structures.Member | Structures.User | null> {
  // a lone `@` (or `#`) has no name to look for, every name starts with an empty one so it matched whoever came first
  if (!username && !discriminator) {
    return null;
  }

  const voiceChannel = context.voiceChannel;
  if (voiceChannel) {
    const members = voiceChannel.members;
    if (members) {
      const found = findMemberByUsername(members, username, discriminator);
      if (found) {
        return found;
      }
    }
  }

  const guild = context.guild;
  if (guild && !guild.isReady && !await requestAllGuildMembers(guild)) {
    await requestGuildMembersByName(guild, username);
  }

  const { channel } = context;
  if (channel) {
    const { messages } = channel;
    if (messages) {
      for (let [messageId, message] of messages) {
        {
          const members = [message.member, message.author].filter((v) => v);
          const found = findMemberByUsername(members, username, discriminator);
          if (found) {
            return found;
          }
        }
        {
          const members = message.mentions;
          const found = findMemberByUsername(members, username, discriminator);
          if (found) {
            return found;
          }
        }
      }
    }
    {
      // incase its a dm
      const found = findMemberByUsername(channel.recipients, username, discriminator);
      if (found) {
        return found;
      }
    }
    {
      if (guild && guild.memberCount < ChannelMembersStore.MAX_AMOUNT) {
        let channelMembers: ChannelMembersStored;
        if (ChannelMembersStore.has(channel.id)) {
          channelMembers = ChannelMembersStore.get(channel.id) as ChannelMembersStored;
        } else {
          channelMembers = channel.members;
          if (ChannelMembersStore.MIN_AMOUNT <= channelMembers.length) {
            ChannelMembersStore.set(channel.id, channelMembers);
          }
        }

        const members = findMembersByUsername(channelMembers, username, discriminator) as Array<Structures.Member>;
        if (members.length) {
          const sorted = members.sort((x, y) => {
            if (x.hoistedRole && y.hoistedRole) {
                return y.hoistedRole.position - x.hoistedRole.position;
            } else if (x.hoistedRole) {
                return -1;
            } else if (y.hoistedRole) {
                return 1;
            }
            return 0;
          });
          return sorted[0];
        }
      }
    }
  }

  if (guild) {
    // find via guild cache

    const members = findMembersByUsername(guild.members, username, discriminator) as Array<Structures.Member>;
    // add isPartial check (for joinedAt value?)
    if (members.length) {
      const sorted = members.sort((x, y) => {
        if (x.hoistedRole && y.hoistedRole) {
            return y.hoistedRole.position - x.hoistedRole.position;
        } else if (x.hoistedRole) {
            return -1;
        } else if (y.hoistedRole) {
            return 1;
        }
        return 0;
      });
      return sorted[0];
    }
  } else {
    // we are in a DM, check our channel's recipients first
    /*
    const channel = (context.channel) ? context.channel : await context.rest.fetchChannel(context.channelId);
    const found = findMembersByUsername(channel.recipients, username, discriminator);
    if (found.length) {
      return found;
    }
    */

    // assume this is a 1 on 1 DM since bots are not supported in Group DMs
    {
      const found = findMemberByUsername([context.user, context.client.user || undefined], username, discriminator);
      if (found) {
        return found;
      }
    }

    // check our users cache since this is from a dm...
    /*
    {
      const found = findMemberByUsername(context.users, username, discriminator);
      if (found) {
        return found;
      }
    }
    */
  }
  return null;
}


export async function findMemberByChunkText(
  context: Command.Context | Interaction.InteractionContext,
  text: string,
) {
  const [ username, discriminator ] = splitTextToDiscordHandle(text);
  return await findMemberByChunk(context, username, discriminator);
}


export async function findMembersByChunk(
  context: Command.Context | Interaction.InteractionContext,
  username: string,
  discriminator?: null | string,
): Promise<Array<Structures.Member | Structures.User>> {
  // nothing to look for, an empty name matches everyone
  if (!username && !discriminator) {
    return [];
  }

  const guild = context.guild;
  if (guild) {
    if (!guild.isReady && !await requestAllGuildMembers(guild)) {
      await requestGuildMembersByName(guild, username);
    }
    // find via guild cache
    const found = findMembersByUsername(guild.members, username, discriminator);
    if (found.length) {
      return found;
    }
  } else {
    // we are in a DM, check our channel's recipients first
    /*
    const channel = (context.channel) ? context.channel : await context.rest.fetchChannel(context.channelId);
    const found = findMembersByUsername(channel.recipients, username, discriminator);
    if (found.length) {
      return found;
    }
    */

    // assume this is a 1 on 1 DM since bots are not supported in Group DMs
    const found = findMembersByUsername([context.user, context.client.user || undefined], username, discriminator);
    if (found.length) {
      return found;
    }

    // check our users cache since this is from a dm...
    // return findMembersByUsername(context.users, username, discriminator);
  }
  return [];
}


export async function findMembersByChunkText(
  context: Command.Context | Interaction.InteractionContext,
  text: string,
) {
  const [ username, discriminator ] = splitTextToDiscordHandle(text);
  return await findMembersByChunk(context, username, discriminator);
}


/** Member Cache Filtering */

export interface FindMemberByUsernameCache {
  values(): IterableIterator<Structures.Member | Structures.User | undefined>,
}

export function findMemberByUsername(
  members: FindMemberByUsernameCache,
  username: string,
  discriminator?: null | string,
): Structures.Member | Structures.User | undefined {
  for (const memberOrUser of members.values()) {
    if (memberOrUser) {
      if (discriminator) {
        const nameStartsWith = (
          memberOrUser.username.toLowerCase().startsWith(username) &&
          memberOrUser.discriminator === discriminator
        );
        if (nameStartsWith) {
          return memberOrUser;
        }
      } else {
        const nameStartsWith = memberOrUser.names.some((n: string) => n.toLowerCase().startsWith(username));
        if (nameStartsWith) {
          return memberOrUser;
        }
      }
    }
  }
  // now do another look over, matching the username instead of startswith since nobody matched
  for (const memberOrUser of members.values()) {
    if (memberOrUser) {
      if (discriminator) {
        const nameMatches = (
          memberOrUser.username.toLowerCase().includes(username) &&
          memberOrUser.discriminator === discriminator
        );
        if (nameMatches) {
          return memberOrUser;
        }
      } else {
        const nameMatches = memberOrUser.names.some((n: string) => n.toLowerCase().includes(username));
        if (nameMatches) {
          return memberOrUser;
        }
      }
    }
  }
  // partial ids between 8 and 21 digits (this was `21 <= length`, so only full-length ids ever got here)
  if (8 <= username.length && username.length <= 21 && /^\d+$/.test(username)) {
    // search the ids now, cause harrisson19 (692547945697902592) asked for it
    for (const memberOrUser of members.values()) {
      if (memberOrUser) {
        const idStartsWith = memberOrUser.id.startsWith(username);
        if (idStartsWith) {
          return memberOrUser;
        }
      }
    }
  }
}

export function findMembersByUsername(
  members: FindMemberByUsernameCache,
  username: string,
  discriminator?: null | string,
): Array<Structures.Member | Structures.User> {
  const found: Array<Structures.Member | Structures.User> = [];
  for (const memberOrUser of members.values()) {
    if (memberOrUser) {
      if (discriminator) {
        const nameStartsWith = (
          memberOrUser.username.toLowerCase().startsWith(username) &&
          memberOrUser.discriminator === discriminator
        );
        if (nameStartsWith) {
          found.push(memberOrUser);
        }
      } else {
        const nameStartsWith = memberOrUser.names.some((n: string) => n.toLowerCase().startsWith(username));
        if (nameStartsWith) {
          found.push(memberOrUser);
        }
      }
    }
  }
  return found;
}


export function getCommandIdFromInvoker(
  invoker: Command.Command | Interaction.InteractionCommand | Interaction.InteractionCommandOption,
): string {
  let commandId = '';
  if (invoker instanceof Command.Command) {
    const metadata = invoker.metadata as CommandMetadata;
    commandId = metadata.id || invoker.name.split(' ').join('.');
  } else {
    const metadata = invoker.metadata as InteractionCommandMetadata;
    commandId = metadata.id || invoker.fullName.split(' ').join('.');
  }
  if (commandId === Formatter.Commands.TagShowCustomCommand.COMMAND_ID) {
    commandId = Formatter.Commands.TagShow.COMMAND_ID;
  }
  return commandId;
}


// the commands that manage the server's rules (and their owner/admin bypass), the server owner and admins can always
// use these so a rule or turning their bypass off can't lock them out of undoing it
export function isGuildRulesCommandId(commandId: string): boolean {
  return /^server\.rules(\.|$)/.test(commandId);
}


export function getMemberJoinPosition(
  guild: Structures.Guild,
  userId: string,
): [number, number] {
  let members: GuildMembersStored;
  if (GuildMembersStore.has(guild.id)) {
    members = GuildMembersStore.get(guild.id) as GuildMembersStored;
  } else {
    members = guild.members.sort((x, y) => x.joinedAtUnix - y.joinedAtUnix);
    if (GuildMembersStore.MIN_AMOUNT <= guild.members.length) {
      GuildMembersStore.set(guild.id, members);
    }
  }
  const joinPosition = members.findIndex((m) => m.id === userId) + 1;
  return [joinPosition, guild.members.length];
}


// a message link, `https://discord.com/channels/:guildId/:channelId/:messageId` (`@me` for dms) on ptb/canary or the old
// discordapp.com too. detritus' JUMP_CHANNEL_MESSAGE regex ends at the message id, so a trailing slash, query or
// fragment made these links go to the api as a plain url
const DISCORD_MESSAGE_LINK_REGEX = /^https?:\/\/(?:(?:www|canary|ptb)\.)?(?:discord|discordapp)\.com\/channels\/(@me|\d+)\/(\d+)\/(\d+)\/?(?:[?#]\S*)?$/i;

// discord links that are never media: invites, channels without a message and events
const DISCORD_NON_MEDIA_LINK_REGEX = /^https?:\/\/(?:(?:www\.)?discord\.gg\/|(?:(?:www|canary|ptb)\.)?(?:discord|discordapp)\.com\/(?:channels|events|invite)\/)/i;

// attachment links on the cdn or media proxy, or discord(app).com ones (old links that redirected to the cdn)
const DISCORD_ATTACHMENT_URL_REGEX = /^https?:\/\/(cdn\.discordapp\.com|media\.discordapp\.net|(?:(?:www|canary|ptb)\.)?(?:discord|discordapp)\.com)(\/(?:ephemeral-)?attachments\/\d+\/\d+\/[^\s?#]+)(\?[^\s#]*)?/i;

export interface DiscordMessageLink {
  channelId: string,
  // `@me` for a dm
  guildId: string,
  messageId: string,
}

// markdown around a link (`(link)`, `<link>`, `||link||`) is left out, the url regexes keep a trailing `)` or `|`
function stripLinkMarkdown(value: string): string {
  return value.trim().replace(/^[<(|]+/, '').replace(/[)\]>|]+$/, '');
}

export function parseDiscordMessageLink(value: string): DiscordMessageLink | null {
  const match = DISCORD_MESSAGE_LINK_REGEX.exec(stripLinkMarkdown(value));
  if (!match) {
    return null;
  }
  const [ , guildId, channelId, messageId ] = match;
  return {channelId, guildId, messageId};
}


export function isDiscordNonMediaLink(value: string): boolean {
  value = stripLinkMarkdown(value);
  return !parseDiscordMessageLink(value) && DISCORD_NON_MEDIA_LINK_REGEX.test(value);
}


// attachment links without their signature (`ex`/`is`/`hm`) or with an expired one 404, discord signs them again. the
// discord(app).com ones become cdn links. any other url comes back as is, so does the link when discord won't sign it
export async function getOrRefreshAttachmentUrl(
  context: Command.Context | Interaction.InteractionContext,
  url: string,
): Promise<string> {
  const match = DISCORD_ATTACHMENT_URL_REGEX.exec(url);
  if (!match) {
    return url;
  }
  const [ , host, path, query ] = match;
  const isMediaProxy = host.toLowerCase() === 'media.discordapp.net';
  const isCdn = isMediaProxy || host.toLowerCase() === 'cdn.discordapp.com';
  if (isCdn && isValidAttachmentUrl(url)) {
    return url;
  }
  const attachmentUrl = `https://${(isMediaProxy) ? 'media.discordapp.net' : 'cdn.discordapp.com'}${path}${query || ''}`;
  if (isValidAttachmentUrl(attachmentUrl)) {
    return attachmentUrl;
  }
  try {
    const { refreshed_urls: refreshedUrls } = await context.rest.refreshAttachmentUrls([attachmentUrl]);
    const refreshed = refreshedUrls.find((item) => item.original === attachmentUrl) || refreshedUrls[0];
    if (refreshed && refreshed.refreshed) {
      return refreshed.refreshed;
    }
  } catch(error) {

  }
  return attachmentUrl;
}


// why a message link can or can't be used, each one besides `allowed` is `params.message_link_${access}`
export type MessageLinkAccess = 'allowed' | 'bot_no_access' | 'bot_not_here' | 'fetch_failed' | 'no_access' | 'not_found' | 'other_server';

// a discord request that failed for the link itself (403/404) or for another reason (ratelimited, discord erroring)
function messageLinkFetchAccess(error: any, forbidden: MessageLinkAccess, notFound: MessageLinkAccess): MessageLinkAccess {
  const statusCode = (error && error.response) ? error.response.statusCode : null;
  switch (statusCode) {
    case 403: return forbidden;
    case 404: return notFound;
  }
  return 'fetch_failed';
}

// view channel + read message history from the server's roles and the channel's overwrites (a thread's are its
// parent's). never `Channel.can(perms, member)` with the interaction's member: its permissions are the ones in the channel
// it was used in (with that channel's overwrites), `can()` starts from those and only adds the other channel's overwrites
function canMemberReadGuildChannel(
  guild: Structures.Guild,
  channel: Structures.Channel,
  member: Structures.Member,
): boolean {
  const total = guild.permissionsFor(member, channel);
  return PermissionTools.checkPermissions(total, [Permissions.VIEW_CHANNEL, Permissions.READ_MESSAGE_HISTORY]);
}

// only allow message links the invoker could read themselves, otherwise the bot leaks messages from other servers/channels.
// the user needs view channel + read message history there (the bot too, the current channel included), `@me` links
// only work for their dm with the bot
export async function checkMessageLinkAccess(
  context: Command.Context | Interaction.InteractionContext,
  guildId: string | undefined,
  channelId: string,
): Promise<MessageLinkAccess> {
  const isCurrentChannel = (channelId === context.channelId);
  if (isCurrentChannel) {
    // a user install somewhere the bot isn't, it can't fetch messages from here
    if (!context.isBotPresent) {
      return 'bot_not_here';
    }
    // the user's dm with the bot
    if (!context.guildId) {
      return 'allowed';
    }
    guildId = context.guildId;
  } else if (!guildId || guildId === '@me') {
    let channel: Structures.Channel | null = context.channels.get(channelId) || null;
    if (!channel) {
      try {
        channel = await context.rest.fetchChannel(channelId);
      } catch(error) {
        // the bot can only fetch its own dms, so this is someone else's (or a group dm)
        return messageLinkFetchAccess(error, 'no_access', 'no_access');
      }
    }
    if (channel && channel.isDmSingle && channel.recipients.has(context.userId)) {
      return 'allowed';
    }
    return 'no_access';
  }

  // permissions need the server's roles, a user install where the bot isn't in this server, a server the bot isn't in
  // or one on another cluster has none here
  const guild = context.guilds.get(guildId);
  if (!guild) {
    return (context.guildId === guildId) ? 'bot_not_here' : 'other_server';
  }

  let channel: Structures.Channel | null = context.channels.get(channelId) || null;
  if (!channel) {
    try {
      channel = await context.rest.fetchChannel(channelId);
    } catch(error) {
      // the server's channels are all cached, this is an uncached thread (or a deleted channel)
      return messageLinkFetchAccess(error, 'bot_no_access', 'not_found');
    }
  }
  if (!channel || channel.guildId !== guildId) {
    return 'not_found';
  }

  if (channel.isGuildThread) {
    // private threads need membership which we cannot reliably check, only allow them from inside the thread
    if (channel.isGuildThreadPrivate && !isCurrentChannel) {
      return 'no_access';
    }
    const parent = (channel.parentId) ? context.channels.get(channel.parentId) : null;
    if (!parent) {
      return 'no_access';
    }
    channel = parent;
  }

  let member: Structures.Member | null = null;
  if (context.guildId === guildId && context.member) {
    member = context.member;
  } else {
    member = context.members.get(guildId, context.userId) || null;
    if (!member) {
      try {
        member = await context.rest.fetchGuildMember(guildId, context.userId);
      } catch(error) {
        // a 404 is not being in that server
        return messageLinkFetchAccess(error, 'no_access', 'no_access');
      }
    }
  }
  if (!member) {
    return 'no_access';
  }

  // the user first, so whether the bot can see a channel isn't told to someone who can't
  if (!canMemberReadGuildChannel(guild, channel, member)) {
    return 'no_access';
  }
  // without the bot's member cached, fetching the message tells
  const botMember = guild.me;
  if (botMember && !canMemberReadGuildChannel(guild, channel, botMember)) {
    return 'bot_no_access';
  }
  return 'allowed';
}


export async function canUserReadChannelMessage(
  context: Command.Context | Interaction.InteractionContext,
  guildId: string | undefined,
  channelId: string,
): Promise<boolean> {
  return (await checkMessageLinkAccess(context, guildId, channelId)) === 'allowed';
}


export async function fetchMessageFromJumpLink(
  context: Command.Context | Interaction.InteractionContext,
  guildId: string | undefined,
  channelId: string,
  messageId: string,
): Promise<Structures.Message | null> {
  if (!(await canUserReadChannelMessage(context, guildId, channelId))) {
    return null;
  }
  const cached = context.messages.get(messageId);
  if (cached) {
    return (cached.channelId === channelId) ? cached : null;
  }
  return context.rest.fetchMessage(channelId, messageId);
}


export async function createDiscordLinkError(
  context: Command.Context | Interaction.InteractionContext,
  key: TranslationKey,
): Promise<DiscordLinkError> {
  const { translate } = await getTranslator(context);
  return new DiscordLinkError(translate(key));
}


// a message link's message for media arguments, a `DiscordLinkError` saying why when it can't be used (the access check
// above, deleted, the bot can't read it). the cache is checked before discord
export async function fetchMessageLinkForMedia(
  context: Command.Context | Interaction.InteractionContext,
  link: DiscordMessageLink,
): Promise<Structures.Message> {
  const access = await checkMessageLinkAccess(context, link.guildId, link.channelId);
  if (access !== 'allowed') {
    throw await createDiscordLinkError(context, `params.message_link_${access}` as TranslationKey);
  }
  const cached = context.messages.get(link.messageId);
  if (cached) {
    if (cached.channelId === link.channelId) {
      return cached;
    }
    throw await createDiscordLinkError(context, 'params.message_link_not_found');
  }
  try {
    return await context.rest.fetchMessage(link.channelId, link.messageId);
  } catch(error) {
    const access = messageLinkFetchAccess(error, 'bot_no_access', 'not_found');
    throw await createDiscordLinkError(context, `params.message_link_${access}` as TranslationKey);
  }
}


// the url in a linked message's text, for when it has no media. never another message link or an invite
export function findLinkedMessageTextUrl(
  message: Structures.Message,
  options?: FindMediaUrlOptions,
): string | null {
  const url = findUrlInMessages([message], options);
  if (url && !parseDiscordMessageLink(url) && !isDiscordNonMediaLink(url)) {
    return url;
  }
  return null;
}


const DEFAULT_FIND_URL_OPTIONS: FindMediaUrlOptions = Object.freeze({audio: true, image: true, text: true, video: true});

// a url argument's real url. a message link is that message's media (with `options`' media types), the url in its text
// only when it has none, and throws a `DiscordLinkError` when the user can't read it or it has neither. expired
// attachment links get signed again
export async function getOrFetchRealUrl(
  context: Command.Context | Interaction.InteractionContext,
  value: string,
  options?: FindMediaUrlOptions,
  onlyJumpMessage: boolean = false,
): Promise<string | null> {
  if (!options) {
    options = DEFAULT_FIND_URL_OPTIONS;
  }
  const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, value) as {matches: Array<{text: string}>};
  if (matches.length) {
    const [ { text } ] = matches;
    const link = parseDiscordMessageLink(text);
    if (link) {
      const message = await fetchMessageLinkForMedia(context, link);
      const url = findMediaUrlInMessages([message], options) || findLinkedMessageTextUrl(message, options);
      if (!url) {
        throw await createDiscordLinkError(context, 'params.message_link_no_media');
      }
      return getOrRefreshAttachmentUrl(context, url);
    }
    if (!onlyJumpMessage) {
      return getOrRefreshAttachmentUrl(context, text);
    }
  }

  return null;
}


export async function getOrFetchRealUrls(
  context: Command.Context | Interaction.InteractionContext,
  value: string,
  options?: FindMediaUrlOptions,
  onlyJumpMessage: boolean = false,
): Promise<Array<string>> {
  const urls: Array<string> = [];

  const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, value) as {matches: Array<{text: string}>};
  if (matches.length) {
    for (let { text } of matches) {
      // if its a jump link, just return the results from that (only from channels the user can read)
      const messageLink = parseDiscordMessageLink(text);
      if (messageLink) {
        try {
          const message = await fetchMessageFromJumpLink(context, messageLink.guildId, messageLink.channelId, messageLink.messageId);
          if (message) {
            return findUrlsInMessages([message], options);
          }
        } catch(error) {

        }
      }
      if (!onlyJumpMessage) {
        urls.push(text);
      }
    }
  }

  return urls;
}


export function getReminderMessage(
  reminderId: string,
): string {
  const createdAtUnix = Snowflake.timestamp(reminderId, {epoch: SNOWFLAKE_EPOCH});
  const number = createdAtUnix % ReminderMessages.length;
  return (ReminderMessages as any)[number];
}


export function getTimezoneAbbreviation(timezone: string): string {
  return moment.tz(timezone).zoneAbbr();
}


export function getTimezoneFromContext(options: {guildId?: string, userId?: string}): string {
  // add user timezones
  let timezone: string | undefined;
  if (options.userId) {
    const settings = UserSettingsStore.getByDiscordId(options.userId);
    if (settings && settings.timezone) {
      timezone = settings.timezone;
    }
  }
  if (!timezone && options.guildId) {
    const settings = CommunitySettingsStore.getByDiscordId(options.guildId);
    if (settings && settings.timezone) {
      timezone = settings.timezone;
    }
  }
  return timezone || Timezones.AMERICA_NEW_YORK;
}


export function getTimezoneFromGuild(guildId?: string): string {
  let timezone: string = Timezones.AMERICA_NEW_YORK;
  if (guildId) {
    const settings = CommunitySettingsStore.getByDiscordId(guildId);
    if (settings && settings.timezone) {
      timezone = settings.timezone;
    }
  }
  return timezone;
}


/** Formatting Text */

export function formatMemory(bytes: number, decimals: number = 0): string {
  const divideBy = 1024;
  const types = ['B', 'KB', 'MB','GB', 'TB'];
  // log(0) is -Infinity and log of a negative is NaN, so size by the absolute value and clamp to the known units
  const absolute = Math.abs(bytes);
  let amount = (absolute < 1) ? 0 : Math.floor(Math.log(absolute) / Math.log(divideBy));
  amount = Math.max(0, Math.min(amount, types.length - 1));
  return (bytes / Math.pow(divideBy, amount)).toFixed(decimals) + ' ' + types[amount];
}


export interface FormatPercentageAsBarOptions {
  bars?: number,
  total?: number,
}

export function formatPercentageAsBar(percentage: number, options: FormatPercentageAsBarOptions = {}): string {
  const bars = options.bars || 30;
  const total = options.total || 100;

  const fraction = Math.round(percentage) / total;
  const amount = Math.floor(fraction * bars);

  const bar = '#'.repeat(amount);
  return (bar + ' '.repeat(Math.max(bars - amount, 0))).slice(0, bars);
}


export interface FormatTimeOptions {
  day?: boolean,
  ms?: boolean,
}

export function formatTime(ms: number, options: FormatTimeOptions = {}): string {
  const showDays = options.day || options.day === undefined;
  const showMs = !!options.ms;

  let seconds = Math.floor(ms / 1000);
  let minutes = Math.floor(seconds / 60);
  let hours = Math.floor(minutes / 60);
  let days = Math.floor(hours / 24);
  let milliseconds = ms % 1000;

  seconds %= 60;
  minutes %= 60;
  hours %= 24;


  const daysStr = (days) ? `${days}d` : '';
  const hoursStr = (`0${hours}`).slice(-2);
  const minutesStr = (`0${minutes}`).slice(-2);
  const secondsStr = (`0${seconds}`).slice(-2);
  const millisecondsStr = (`00${milliseconds}`).slice(-3);

  let time = `${minutesStr}:${secondsStr}`;
  if (hours) {
    time = `${hoursStr}:${time}`;
  }
  if (showMs) {
    time = `${time}.${millisecondsStr}`;
  }
  if (showDays && days) {
    time = `${daysStr} ${time}`;
  }
  return time;
}


// a length of time in words (`7 days`, `1 hour, 30 minutes`) in the given language, zero units are left out
// `units` keeps only that many of the largest non-zero units (`2 days, 3 hours` instead of `2 days, 3 hours, 14 minutes, 5 seconds`)
// years are 365.25 days so `365 days` stays as is and anniversaries land on whole years
export function formatDuration(ms: number, language: string, units: number = 4): string {
  const seconds = Math.max(Math.round(ms / 1000), 0);
  const days = Math.floor(seconds / 86400);
  const years = Math.floor(days / 365.25);
  const duration: Record<'years' | 'days' | 'hours' | 'minutes' | 'seconds', number> = {
    years,
    days: days - Math.floor(years * 365.25),
    hours: Math.floor(seconds / 3600) % 24,
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  };
  let kept = 0;
  for (const key of ['years', 'days', 'hours', 'minutes', 'seconds'] as const) {
    if (kept >= units) {
      duration[key] = 0;
    } else if (duration[key] || kept) {
      kept++;
    }
  }
  // without any units it would be an empty string
  return new Intl.DurationFormat(language, {style: 'long', secondsDisplay: (seconds) ? 'auto' : 'always'}).format(duration);
}


export function generateCodeFromLanguage(
  language: CodeLanguages | null,
  code: string,
): {
  code: string,
  urls: Record<string, {filename?: string, url: string}>,
} {
  // parse the urls from the code header
  const urls: Record<string, {filename?: string, url: string}> = {};

  const lines = code.split(/\n/g);
  let position = 0;
  for (let i = 0; i < lines.length; i++) {
    // we are looking for `load URL FILENAME?`, split with new spaces
    let line = lines[i].split('##')[0]!.trim();
    line = line.replace(/^\s+|\s+$|[;]+$/g, '')
    line = line.replace(/\s+/g, ' ');
    if (line) {
      const args = line.split(' ');
      let filename: string | undefined;

      let key = `file_${i}`;
      if (args.length === 3) {
        key = args.pop()!;
        filename = key;
      }

      if (args.length === 2) {
        const [ action, url ] = args;
        if (action.toLowerCase() !== 'load') {
          break;
        }

        urls[key] = {filename, url}
        position = i;
        continue;
      }
    } else {
      position = i;
      continue;
    }

    // break on the first invalid action line
    break;
  }

  if (Object.keys(urls).length) {
    code = lines.slice(position + 1).join('\n');
  }

  switch (language) {
    case CodeLanguages.LUA: {
      code = [
        'local function __main__()local f=io.open("/dev/stdin","r")local c=f:read("*all")f:close()local j=require("dkjson")local b64=require("base64")_G.discord=j.decode(c)if type(_G.discord.blobs)=="table" then for k,v in pairs(_G.discord.blobs) do if v then _G.discord.blobs[k]=b64.decode(v)end end end;local function e()if type(_G.discord)=="table" then local blobs={}if type(_G.discord.blobs)=="table" then for k,v in pairs(_G.discord.blobs) do if v==nil then blobs[k]=j.null else blobs[k]=b64.encode(type(v)=="string" and v or j.encode(v))end end end;local o={storage=_G.discord.storage or{},variables=_G.discord.variables or{},blobs=blobs}local w=io.open("./output/__internals__.json","w")w:write(j.encode(o))w:close()end end return e end local __onExit__=__main__()',
        '\n'.repeat(5),
        code,
        '\n'.repeat(5),
        '__onExit__()',
      ].join('');
    }; break;
    // bun runs node code, so it gets the same `discord` wrapper
    case CodeLanguages.BUN:
    case CodeLanguages.NODE: {
      code = [
        '(() => {',
        `global.discord = JSON.parse(require('fs').readFileSync(0));`,
        `for (let key in global.discord.blobs) {if (global.discord.blobs[key]) {global.discord.blobs[key] = Buffer.from(global.discord.blobs[key], 'base64')}}`,
        `process.on('beforeExit', () => {`,
          `(typeof(global.discord) === 'object') && require('fs').writeFileSync('./output/__internals__.json', JSON.stringify({storage: global.discord.storage || {}, variables: global.discord.variables || {}, blobs: (typeof global.discord.blobs === 'object' && global.discord.blobs !== null) ? Object.fromEntries(Object.entries(global.discord.blobs).map(([k,v]) => [k, (v == null) ? null : (Buffer.isBuffer(v) ? v : Buffer.from((typeof(v) === 'string') ? v : JSON.stringify(v))).toString('base64')])) : {}}));`,
        `});`,
        '})();',
      ].join('') + '\n'.repeat(5) + code;
    }; break;
    case CodeLanguages.PYTHON:
    case CodeLanguages.PYTHON_2: {
      code = [
        `discord=__import__('json').loads(__import__('sys').stdin.read());`,
        `[discord['blobs'].__setitem__(k,__import__('base64').b64decode(v)) for k,v in discord.get('blobs',{}).items() if v];`,
        `__import__('atexit').register(lambda:open('./output/__internals__.json','w').write(__import__('json').dumps({'storage':discord.get('storage',{}),'variables':discord.get('variables',{}),'blobs':{k:(None if v is None else __import__('base64').b64encode(v if isinstance(v,bytes) else v.encode() if isinstance(v,str) else __import__('json').dumps(v).encode()).decode()) for k,v in discord.get('blobs',{}).items()} if isinstance(discord.get('blobs',{}),dict) else {}})))`,
      ].join('') + '\n'.repeat(5) + code.trim();
    }; break;
  }
  return { code: code.trim(), urls };
}


export function getGuildObjectForJSONSerialization(
  context: Command.Context | Interaction.InteractionContext,
): null | Record<string, any> {
  let guild: any = context.guild;
  if (guild) {
    guild = guild.toJSON();
    if (MAX_MEMBERS_SAFE < guild.members.length) {
      guild.members = new Collections.BaseCollection<string, Structures.Member>();
      guild.members.set(context.client.userId, context.me!);
      guild.members.set(context.userId, context.member!);
      for (let [userId, voiceState] of guild.voice_states) {
        guild.members.set(userId, voiceState.member!);
      }
    }
    guild.presences = new Collections.BaseCollection<string, any>();
    for (let [userId, member] of guild.members) {
      const presence = member.presence;
      if (presence) {
        const data = presence.toJSON() as any;
        const guildIds = [guild.id];
  
        data.guild_ids = guildIds;
        data.activities = data.activities.toArray().map((x: any) => x.toJSON());
        for (let x of data.activities) {
          x.guild_ids = guildIds;
        }
        if (data.game) {
          data.game.guild_ids = guildIds;
        }
  
        guild.presences.set(userId, data);
      }
    }
  }
  return guild;
}


export function generateCodeStdin(
  context: Command.Context | Interaction.InteractionContext,
  variables?: Record<any, any>,
  storage?: {channel: Record<string, string>, global: Record<string, string>, server: Record<string, string>, user: Record<string, string>},
  blobs?: {channel: string | null, global: string | null, server: string | null, user: string | null},
): string {
  return JSON.stringify({
    blobs,
    channel: context.channel,
    channel_id: context.channelId,
    guild: getGuildObjectForJSONSerialization(context),
    guild_id: context.guildId,
    member: context.member,
    member_bot: context.me,
    message: (context instanceof Command.Context) ? context.message : null,
    storage,
    tag: context.metadata && context.metadata.tag,
    user: context.user,
    user_bot: context.client.user,
    variables,
  });
}


export function generateFakeToken(userId: string): string {
  return (
    Buffer.from(userId).toString('base64').replace(/=/g, '') +
    '.PQytTz.' +
    Buffer.from('https://notsobot.com').toString('base64').replace(/=/g, '')
  );
}


export function getCodeLanguage(value?: string): {language: CodeLanguages, version: string | null} | null {
  if (value) {
    let version: string | null = null;
    let insensitive = value.toUpperCase();
    if (insensitive.includes('-')) {
      const parts = insensitive.split('-');
      insensitive = parts.shift()!;
      version = parts.pop()!;
    }
    if (insensitive in CodeLanguages) {
      return {language: insensitive as CodeLanguages, version};
    }
    insensitive = insensitive.toLowerCase();
    for (let key in CodeLanguagesToName) {
      if ((CodeLanguagesToName as any)[key].includes(insensitive)) {
        return {language: key as CodeLanguages, version};
      }
    }
  }
  return null;
}


export function htmlDecode(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"');
}


// how long a job is polled for before giving up on it (and cancelling it): the longest command budget (120s, max,
// the api's `command_budget.py`) plus up to 2 minutes waiting in the queue. a job queued longer than that is cancelled
// instead of running with nobody waiting on it
export const MAX_JOB_WAIT_TIME = 4 * 60 * 1000;

// a media command's whole time budget (ms) by tier, the api's `MAX_PROCESS_TIME*` (`limits.py`), keep them the same.
// a verified directory tag gets tag time only, the api doesn't know about it
export const MEDIA_COMMAND_TIME: Readonly<Record<Exclude<TimeLimitTier, 'directory'>, number>> = Object.freeze({
  free: 30 * 1000,
  premium_server: 45 * 1000,
  premium: 60 * 1000,
  premium_plus: 90 * 1000,
  premium_max: 120 * 1000,
});
const JOB_TIMED_OUT_MESSAGE = 'Timed out waiting for the job to finish';
// the least time between edits showing a job's status, so a moving queue doesn't hit discord's ratelimits
const JOB_STATUS_EDIT_INTERVAL = 3000;
// how far back in the free queue a job has to be before its status says premium has its own line
const JOB_QUEUE_UPSELL_POSITION = 10;

// a job that failed while it was being polled, shown like one that failed right away (`JobError` through the command's
// error handler): translated from its code, with sizes and the like filled in. it used to be the api's message as is,
// which mattered more once downloads moved into the jobs (no media, too large, blocked used to fail the request itself)
async function replyJobError(
  context: Command.Context | Interaction.InteractionContext,
  job: RestResponsesRaw.JobResponse,
) {
  // required here, commands/errors imports utils (this file) back
  const { createRunErrorPayload, replyError, warning }: typeof import('../commands/errors') = require('../commands/errors');
  const translator = await getTranslator(context);
  const title = warning(translator.translate('errors.prefix_run_title'));
  return replyError(context, await createRunErrorPayload(context, title, new JobError(job), translator));
}

// a job that ended without a result or an error of its own (unknown status, timed out, polling failed)
function replyJobWarning(context: Command.Context | Interaction.InteractionContext, text: string) {
  const { replyWarning }: typeof import('../commands/errors') = require('../commands/errors');
  return replyWarning(context, text);
}

// a free queue job we gave up on, premium would've had the high queue and more time
async function replyJobTimedOut(
  context: Command.Context | Interaction.InteractionContext,
  translate: Translator['translate'],
  job: RestResponsesRaw.JobResponse,
) {
  const { replyError, warning }: typeof import('../commands/errors') = require('../commands/errors');
  const skuId = (job.queue === 'free') ? await getPremiumUpsellSku(context, DiscordSkuIds.USER_NOTSOPREMIUM) : null;
  return replyError(context, {
    description: warning(jobTimedOutText(translate, job)),
    upsell: (skuId) ? {feature: UpsellFeatures.JOB_TIME, skuId, text: translate('errors.upsell.job_time')} : null,
  });
}

// the reply while a job (or a slow tag) runs: its thinking text, with its status under it, in the response display
// setting like the result that replaces it
export function replyThinking(
  context: Command.Context | Interaction.InteractionContext,
  thinkingText: string,
  statusText: null | string,
  replyTo?: ComponentContext | InteractionModalContext,
) {
  return displayReply(context, {description: (statusText) ? `${thinkingText}\n${statusText}` : thinkingText}, {replyTo});
}


// prefix commands only get a typing indicator (one, it's gone after ~10s), so a slow one replies with "Thinking..." and
// its result edits that reply. interactions already defer into discord's own thinking state
export const THINKING_REPLY_AFTER = 2000;

// the line under the thinking text, worked out only once the reply is actually sent (so fast commands skip the lookups)
export type ThinkingStatus = (translate: Translator['translate']) => Promise<string | null> | string | null;

// each prefix run's thinking reply (the latest one, a tag's takes over from the command's), `editOrReply` stops it
// before the command's own reply so the two can't race into separate messages
const thinkingReplies = new WeakMap<Command.Context, ThinkingReply>();
// set while a thinking reply edits itself (or `hold` puts something on it), those replies mustn't stop it
const thinkingReplyOwnEdits = new AsyncLocalStorage<ThinkingReply>();

enum RunReplyShows {
  REPLY = 'reply',
  THINKING = 'thinking',
}

// a prefix run's own replies through `editOrReply` (results, errors, a job's thinking text), not its thinking reply's
// edits:
//   replying  how many are on their way to discord
//   replied   one got there
//   shows     what the reply message got last, the run's own reply or thinking text
// the command's own thinking reply never starts once `replying` or `replied` (the reply is the answer, even when
// discord takes seconds to answer the upload), and `finishThinkingReply` never deletes a message that `shows` a reply
interface RunReply {
  replied: boolean,
  replying: number,
  shows: RunReplyShows | null,
}

const runReplies = new WeakMap<Command.Context, RunReply>();

function getRunReply(context: Command.Context): RunReply {
  let runReply = runReplies.get(context);
  if (!runReply) {
    runReply = {replied: false, replying: 0, shows: null};
    runReplies.set(context, runReply);
  }
  return runReply;
}

// a prefix command's thinking reply: sent once the command has taken `after` (`THINKING_REPLY_AFTER`), and edited
// whenever its status changes after that. the same random thinking text stays on top. interactions get nothing, they
// already defer. every prefix command starts one (`BaseCommand.onTypingTrigger`), slow tags and NotSoAI make their own
// with a status line, taking over the command's (its timer, or its reply if it's already out). the latest one going is
// in `thinkingReplies`, the others are `stopped`:
//   waiting  `timeout` set, nothing sent yet (`sent` false)
//   out      `sent`, status edits go one at a time through `pending`. `held` while something else is on it (`hold`)
//   stopped  no more edits (the run's reply is coming, or a newer one took over), `stop` waits for edits in flight
//   replaced the command's own reply went on its message (`editOrReply`), `finishThinkingReply` leaves it alone
// a command's own (status-less) one never takes over one with a status that's still going, and never starts once the
// run's own reply has (`RunReply`), see the constructor
export class ThinkingReply {
  context: Command.Context | Interaction.InteractionContext;
  // NotSoAI continuing from a press, its thinking text goes on that press's response instead of the command's reply
  replyTo: ComponentContext | InteractionModalContext | undefined;
  // when the timer sends it, for a thinking reply taking this one over
  dueAt: number = 0;
  // something else is on the reply (NotSoAI asking to confirm, see `hold`), status edits wait for it
  held: boolean = false;
  // the reply it's on, deleted at the end of the run (`finishThinkingReply`) when nothing replaced it
  message: Structures.Message | null = null;
  pending: Promise<void> = Promise.resolve();
  // the command's own reply went on it (through `editOrReply`)
  replaced: boolean = false;
  sent: boolean = false;
  status: ThinkingStatus | null;
  statusTimeout: ReturnType<typeof setTimeout> | null = null;
  stopped: boolean = false;
  thinkingText: string | null = null;
  timeout: ReturnType<typeof setTimeout> | null = null;

  constructor(
    context: Command.Context | Interaction.InteractionContext,
    status: ThinkingStatus | null = null,
    replyTo?: ComponentContext | InteractionModalContext,
    after: number = THINKING_REPLY_AFTER,
  ) {
    this.context = context;
    this.replyTo = replyTo;
    this.status = status;
    if (!(context instanceof Command.Context)) {
      return;
    }
    // a press's response is its own message, nothing to share with the command's
    if (replyTo) {
      this.startTimer(after);
      return;
    }
    const previous = thinkingReplies.get(context);
    // the command's own one (no status, `onTypingTrigger` 2s into the run) coming after NotSoAI's or a slow tag's already
    // started: that one keeps the reply. taking it over dropped its status line (and setStatus/hold on it did nothing
    // after, so its confirmation could be put back to plain "Thinking..." by this one's timer). this one does nothing
    if (!status && previous && !previous.replaced && !previous.stopped) {
      this.stopped = true;
      return;
    }
    // or after the run's own reply went out or started to (see `RunReply`): a tag done in under 2s leaves its thinking
    // reply stopped while the file uploads, taking over from there put "Thinking..." over the result
    const runReply = runReplies.get(context);
    if (!status && runReply && (runReply.replied || runReply.replying)) {
      this.stopped = true;
      return;
    }
    thinkingReplies.set(context, this);
    if (previous && !previous.replaced) {
      // the same text on the same message, a second one (a tag parsed after the command's) doesn't swap it
      this.message = previous.message;
      this.thinkingText = previous.thinkingText;
      if (!previous.stopped) {
        previous.clearTimers();
        previous.stopped = true;
        // its edits still going finish before ours
        this.pending = previous.pending;
        if (previous.sent) {
          this.sent = true;
          this.render();
        } else {
          this.startTimer(previous.dueAt - Date.now());
        }
        return;
      }
    }
    this.startTimer(after);
  }

  private startTimer(after: number): void {
    after = Math.max(0, after);
    this.dueAt = Date.now() + after;
    this.timeout = setTimeout(() => {
      this.timeout = null;
      this.sent = true;
      this.render();
    }, after);
  }

  private clearTimers(): void {
    if (this.timeout) {
      clearTimeout(this.timeout);
      this.timeout = null;
    }
    if (this.statusTimeout) {
      clearTimeout(this.statusTimeout);
      this.statusTimeout = null;
    }
  }

  // `after` holds off the edit when the reply is already out, so a status that's over right away (generated tagscript
  // that runs instantly) doesn't cost an edit right before the command's own reply. not out yet, it's just swapped
  setStatus(status: ThinkingStatus | null, after: number = 0): void {
    if (this.statusTimeout) {
      clearTimeout(this.statusTimeout);
      this.statusTimeout = null;
    }
    if (!this.sent || !after) {
      this.status = status;
      if (this.sent) {
        this.render();
      }
      return;
    }
    this.statusTimeout = setTimeout(() => {
      this.statusTimeout = null;
      this.status = status;
      this.render();
    }, after);
  }

  // the command's reply (or error) has to edit the thinking reply, not race it into a second message. `editOrReply`
  // does this itself for prefix replies, a press's response (`replyTo`) still has to await it. edits that haven't
  // started yet are dropped
  async stop(): Promise<void> {
    this.clearTimers();
    this.stopped = true;
    await this.pending;
  }

  // the reply shows what `callback` puts on it until it's done (NotSoAI's confirmation buttons), then the thinking text
  // goes back on it, the reply is out either way now. edits already started finish first
  async hold<T>(callback: () => Promise<T>): Promise<T> {
    if (this.timeout) {
      clearTimeout(this.timeout);
      this.timeout = null;
    }
    this.held = true;
    await this.pending;
    try {
      return await thinkingReplyOwnEdits.run(this, callback);
    } finally {
      this.held = false;
      this.sent = true;
      this.render();
    }
  }

  // edits go one at a time, so a slow first reply can't land after the edit meant to replace it
  private render(): void {
    this.pending = this.pending.then(() => thinkingReplyOwnEdits.run(this, async () => {
      if (this.stopped || this.held) {
        return;
      }
      const { translate } = await getTranslator(this.context);
      if (!this.thinkingText) {
        this.thinkingText = randomThinkingText(translate);
      }
      const statusText = (this.status) ? await this.status(translate) : null;
      if (this.stopped) {
        return;
      }
      const message = await replyThinking(this.context, this.thinkingText, statusText, this.replyTo);
      if (message) {
        this.message = message;
      }
    })).catch(() => {
      // the trigger was edited/deleted or the channel can't be replied in, the command's own reply will deal with it
    });
  }
}

// the text of the run's thinking reply when it's already out, so a media job's own thinking reply keeps it
export function getSentThinkingText(context: Command.Context | Interaction.InteractionContext | ComponentContext): string | null {
  const thinking = (context instanceof Command.Context) ? thinkingReplies.get(context) : undefined;
  return (thinking && thinking.sent && !thinking.replaced && thinking.message) ? thinking.thinkingText : null;
}

// the end of a prefix run: no thinking reply after it, and one that nothing replaced (a command replying some other way,
// or with nothing at all) is deleted instead of saying "Thinking..." forever. gives the id of the deleted one
export async function finishThinkingReply(context: Command.Context): Promise<string | null> {
  const thinking = thinkingReplies.get(context);
  if (!thinking) {
    return null;
  }
  thinkingReplies.delete(context);
  await thinking.stop();
  const { message } = thinking;
  // an edited (or deleted) trigger's newer run has the reply now
  if (!message || thinking.replaced || message.deleted || isCommandRunCancelled(context)) {
    return null;
  }
  // `replaced` is only set on the thinking reply the run's reply stopped, one that took over while that reply was on its
  // way shares its message without it. the run's reply is what's on the message, not ours to delete
  const runReply = runReplies.get(context);
  if (runReply && runReply.shows === RunReplyShows.REPLY) {
    return null;
  }
  try {
    // through its channel's delete queue, several runs ending together in a busy channel were a burst of deletes
    await queueDeleteOf(message);
    return message.id;
  } catch(error) {
    return null;
  }
}


// giving up on a job, with where it still was in its queue when it never started (a backed up queue, not a slow job)
function jobTimedOutText(translate: Translator['translate'], job: RestResponsesRaw.JobResponse): string {
  if (job.status === 'queued' && job.queue && job.position !== undefined) {
    return translate(`media.job_timed_out_queued.${job.queue}`, {
      minutes: Math.round(MAX_JOB_WAIT_TIME / (60 * 1000)).toLocaleString(),
      position: (job.position + 1).toLocaleString(),
    });
  }
  return translate('media.job_failed', {error: JOB_TIMED_OUT_MESSAGE});
}


// waiting far back in the free queue, its status says premium has its own line
function isJobQueueUpsell(job: RestResponsesRaw.JobResponse): boolean {
  return job.status === 'queued' && job.queue === 'free' && job.position !== undefined && JOB_QUEUE_UPSELL_POSITION <= job.position + 1;
}

// the line under the thinking text: its place while it waits in its queue, then its tier and a live countdown to its
// time limit (from `startedAt`, when we first saw it running), with "downloading" in front while it still is
function jobStatusText(
  translate: Translator['translate'],
  job: RestResponsesRaw.JobResponse,
  startedAt: number | null,
): string | null {
  if (job.status === 'queued') {
    if (!job.queue || job.position === undefined) {
      return null;
    }
    const position = (job.position + 1).toLocaleString();
    if (isJobQueueUpsell(job)) {
      return translate('media.job_queued.free_upsell', {position});
    }
    return translate(`media.job_queued.${job.queue}`, {position});
  }
  if (job.status === 'started') {
    const deadline = (job.time_limit && startedAt !== null) ? startedAt + job.time_limit * 1000 : null;
    const parts = timeLimitParts(translate, job.queue || null, deadline);
    if (job.stage === 'downloading') {
      parts.unshift(translate('media.job_stage.downloading'));
    }
    return (parts.length) ? `-# ${parts.join(' · ')}` : null;
  }
  return null;
}


// what gave a media job or tag its time, the api's job queues only know the first three
export type TimeLimitTier = 'free' | 'premium' | 'premium_server' | 'directory' | 'premium_plus' | 'premium_max';

// the tier and a live countdown to its deadline (unix ms), for under the thinking text of media jobs and slow tags.
// the countdown is a discord timestamp so it ticks without edits, and stays the same text so it doesn't cause any
export function timeLimitParts(
  translate: Translator['translate'],
  tier: TimeLimitTier | null,
  deadline: number | null,
): Array<string> {
  const parts: Array<string> = [];
  if (tier) {
    parts.push(translate(`time_limit.tier.${tier}`));
  }
  if (deadline !== null) {
    parts.push(translate('time_limit.stops', {deadline: Markup.timestamp(new Date(deadline), MarkupTimestampStyles.RELATIVE)}));
  }
  return parts;
}


// for when polling gives up on a job, so it doesn't keep running (or leave its file behind) with nobody waiting on it
function cancelJob(context: Command.Context | Interaction.InteractionContext | ComponentContext, jobId: string): void {
  deleteJob(context, jobId).catch(() => {});
}

// A status request can wait for auth, a REST bucket or the network. The polling deadline covers that wait too.
async function fetchJobBeforeDeadline(
  context: Command.Context | Interaction.InteractionContext | ComponentContext, jobId: string, deadline: number, signal?: AbortSignal,
): Promise<RestResponsesRaw.JobResponse | null> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    return null;
  }
  const controller = new AbortController();
  const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  let timer: ReturnType<typeof setTimeout>;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
      controller.abort();
    }, remaining);
  });
  try {
    const job = await Promise.race([fetchJob(context, jobId, requestSignal), expired]);
    return Date.now() < deadline ? job : null;
  } finally {
    clearTimeout(timer!);
  }
}


// the latest run of each trigger message, edits past the edit duration don't re-run anything so they're dropped by then.
// on the process (a global symbol) so a `.refresh` doesn't forget them: a run from before it can still be cancelled by
// editing or deleting its message
const COMMAND_RUNS = Symbol.for('notsobot.commandRuns');
const commandRuns: Collections.BaseCollection<string, Command.Context> = (globalThis as any)[COMMAND_RUNS] = (
  (globalThis as any)[COMMAND_RUNS] || new Collections.BaseCollection<string, Command.Context>({expire: COMMAND_EDIT_DURATION})
);

export function trackCommandRun(context: Command.Context): void {
  cancelCommandRun(context.messageId);
  commandRuns.set(context.messageId, context);
}

export function untrackCommandRun(context: Command.Context): void {
  if (commandRuns.get(context.messageId) === context) {
    commandRuns.delete(context.messageId);
  }
}

// stops the run's jobs, its in-flight requests (`getCommandRunSignal`), and anything it tries to reply with afterwards,
// so a slow old run can't overwrite the new reply
export function cancelCommandRun(messageId: string): void {
  const context = commandRuns.get(messageId);
  if (!context) {
    return;
  }
  commandRuns.delete(messageId);
  const metadata = context.metadata = context.metadata || {};
  metadata.cancelled = true;
  setCommandResult(context, CommandResults.CANCELLED);
  if (metadata.jobIds) {
    for (let jobId of metadata.jobIds) {
      cancelJob(context, jobId);
    }
    metadata.jobIds.clear();
  }
  if (metadata.runAbortController) {
    (metadata.runAbortController as AbortController).abort(new CommandRunCancelledError());
  }
}

export function isCommandRunCancelled(context: Command.Context | Interaction.InteractionContext | ComponentContext | InteractionModalContext): boolean {
  return context instanceof Command.Context && !!context.metadata && !!context.metadata.cancelled;
}

// aborts (with a `CommandRunCancelledError`) once the trigger message is edited or deleted, for requests that aren't
// jobs, like NotSoAI's generation: waiting on a reply that would never be shown. Only message commands are cancelled,
// slash commands and presses get none
export function getCommandRunSignal(
  context: Command.Context | Interaction.InteractionContext | ComponentContext | InteractionModalContext,
): AbortSignal | undefined {
  if (!(context instanceof Command.Context)) {
    return undefined;
  }
  const metadata = context.metadata = context.metadata || {};
  if (metadata.cancelled) {
    return AbortSignal.abort(new CommandRunCancelledError());
  }
  if (!metadata.runAbortController) {
    metadata.runAbortController = new AbortController();
  }
  return (metadata.runAbortController as AbortController).signal;
}

// returns false (after cancelling the job) if the run was already cancelled
function trackJob(context: Command.Context | Interaction.InteractionContext | ComponentContext, jobId: string): boolean {
  if (!(context instanceof Command.Context)) {
    return true;
  }
  if (isCommandRunCancelled(context)) {
    cancelJob(context, jobId);
    return false;
  }
  const metadata = context.metadata = context.metadata || {};
  const jobIds: Set<string> = metadata.jobIds = metadata.jobIds || new Set();
  jobIds.add(jobId);
  return true;
}

function untrackJob(context: Command.Context | Interaction.InteractionContext | ComponentContext, jobId: string): void {
  if (context instanceof Command.Context && context.metadata && context.metadata.jobIds) {
    context.metadata.jobIds.delete(jobId);
  }
}


export async function jobReply(
  context: Command.Context | Interaction.InteractionContext,
  job: RestResponsesRaw.JobResponse,
  // `describe` makes the text shown above the result, from its response (like the `arguments` the job sent back)
  options: {
    // or made from the response (like a gallery's page buttons, only when it has pages)
    actions?: MediaReplyActions | ((response: RestResponsesRaw.FileResponse) => MediaReplyActions | undefined),
    // An owning command awaits delivery and cancels the API job when its deadline fires.
    signal?: AbortSignal,
    describe?: (response: RestResponsesRaw.FileResponse) => string | undefined,
    // the small text under the result (components v2, the others show it after `describe`'s)
    describeBelow?: (response: RestResponsesRaw.FileResponse) => string | undefined,
    // the embed display's footer in place of `describeBelow` (the others keep using `describeBelow`)
    describeEmbedFooter?: (response: RestResponsesRaw.FileResponse) => MediaReplyEmbedFooter | undefined,
    // after the result is posted (not for errors), its failures are ignored, the result is already there
    onSuccess?: () => Promise<void> | void,
    // posts the result itself in place of `mediaReply` (like a gallery's paginator), the other reply options are unused
    send?: (response: RestResponsesRaw.FileResponse) => Promise<Structures.Message | void>,
    // the response to post in place of the job's (like pixel art posting its grid and keeping the sprites for its
    // buttons), what the other options get too
    show?: (response: RestResponsesRaw.FileResponse) => RestResponsesRaw.FileResponse,
    spoiler?: boolean,
  } = {},
  pollingTime: number = 500,
) {
  const replyOptions = (response: RestResponsesRaw.FileResponse) => ({
    actions: (typeof(options.actions) === 'function') ? options.actions(response) : options.actions,
    description: (options.describe) ? options.describe(response) : undefined,
    descriptionBelow: (options.describeBelow) ? options.describeBelow(response) : undefined,
    embedFooter: (options.describeEmbedFooter) ? options.describeEmbedFooter(response) : undefined,
    spoiler: options.spoiler,
  });
  const replyResult = async (response: RestResponsesRaw.FileResponse) => {
    if (options.show) {
      response = options.show(response);
    }
    const opts = replyOptions(response);
    if (!options.send && 1 < response.items.length) {
      const upsell = await getMediaContextualUpsell(context, response, opts);
      if (upsell) {
        opts.description = (opts.description) ? `${opts.description}\n${upsell}` : upsell;
      }
    }
    // several files (like pixel art's sprites) are all posted together
    const reply = (options.send) ? await options.send(response) : (1 < response.items.length) ?
      await mediaReplyFiles(context, response.items, {...opts, took: response.took}) :
      await mediaReply(context, response, opts);
    if (options.onSuccess) {
      try {
        await options.onSuccess();
      } catch(error) {

      }
    }
    return reply;
  };
  const { signal } = options;
  signal?.throwIfAborted();
  if (job.result.error) {
    throw new JobError(job);
  }
  if (job.result.response) {
    return replyResult(job.result.response);
  }

  if (!trackJob(context, job.id)) {
    throw new CommandRunCancelledError();
  }

  const { translate } = await getTranslator(context);
  // the command's own thinking reply when it's already out (a slow download before the job), so the text doesn't change
  const thinkingText = getSentThinkingText(context) || randomThinkingText(translate);
  // the api's first answer already says where it is (queued or running), so the first message does too. the api
  // doesn't say when it started, but we poll often enough that the first time we see it running is close (the first
  // answer can be up to `JOB_RESPONSE_BRIEF_WAIT` late, so the countdown might give it a couple seconds too many)
  let startedAt = (job.status === 'started') ? Date.now() : null;
  let statusText = jobStatusText(translate, job, startedAt);
  let statusTextShownAt = (statusText) ? Date.now() : 0;
  let message: Structures.Message | void;
  try {
    message = await replyThinking(context, thinkingText, statusText);
  } catch(error) {
    untrackJob(context, job.id);
    if (!signal?.aborted) cancelJob(context, job.id);
    throw error;
  }
  // the free queue's upsell counts once a job, however many of its status edits still show it
  let queueUpsellShown = isJobQueueUpsell(job);
  if (queueUpsellShown) {
    recordUpsell(context, UpsellFeatures.JOB_QUEUE);
  }
  // the reply's edit times we made ourselves (showing its status), any other edit means it was taken over
  const ownEditedAtUnix = new Set([message && message.editedAtUnix]);

  // the job outlives `run` from here, the command's result and its recording (`onFinally`, the metrics) wait on
  // `jobRun.done`, which every way the polling stops below ends
  signal?.throwIfAborted();
  const jobRun = new JobRun(context, job.id, (startedAt === null) ? JobRunStates.QUEUED : JobRunStates.STARTED, signal ? null : MAX_JOB_WAIT_TIME);
  const timer = new Timers.Timeout();
  const deadline = Date.now() + MAX_JOB_WAIT_TIME;
  const pollingFunction = async () => {
    // the trigger was edited or deleted, its job was already cancelled with it
    if (isCommandRunCancelled(context)) {
      jobRun.finish(JobRunStates.CANCELLED, CommandResults.CANCELLED);
      return;
    }
    // errors in here would be unhandled rejections (and leave the user at "thinking"), so show them instead
    let keepPolling = false;
    // how the job ended, set before showing it so a reply failing afterwards doesn't change what the job did
    let end: [JobRunStates, CommandResults] | null = null;
    try {
      if (message) {
        // the reply was edited or can't be anymore, nothing's waiting on the job
        if (!ownEditedAtUnix.has(message.editedAtUnix) || !message.canEdit) {
          end = [JobRunStates.TAKEN_OVER, CommandResults.CANCELLED];
          return cancelJob(context, job.id);
        }
      } else if (context instanceof Interaction.InteractionContext && context.responseDeleted) {
        // only we can edit an interaction's response, so deleting it is the only takeover. discord only tells us about
        // the ones we get gateway events for (not ephemeral ones, or user installs without the bot), the deadline is
        // still what stops the rest
        end = [JobRunStates.TAKEN_OVER, CommandResults.CANCELLED];
        return cancelJob(context, job.id);
      }
      const refreshedJob = signal ? await fetchJob(context, job.id, signal) : await fetchJobBeforeDeadline(context, job.id, deadline);
      if (signal?.aborted) return;
      if (!refreshedJob) {
        end = [JobRunStates.TIMED_OUT, CommandResults.RUN_ERROR];
        cancelJob(context, job.id);
        return await replyJobTimedOut(context, translate, job);
      }
      job = refreshedJob;
      if (refreshedJob.result.error) {
        end = [JobRunStates.FAILED, await getRunErrorResult(new JobError(refreshedJob))];
        return await replyJobError(context, refreshedJob);
      }
      if (refreshedJob.result.response) {
        // only once it's posted, discord refusing the result is our failure (shown as one below)
        await replyResult(refreshedJob.result.response);
        checkDownloadDeadline();
        end = [JobRunStates.SUCCEEDED, CommandResults.RAN];
        return;
      }
      if (refreshedJob.status !== 'started' && refreshedJob.status !== 'queued') {
        end = [JobRunStates.UNKNOWN, CommandResults.RUN_ERROR];
        return await replyJobWarning(context, translate('media.job_unknown_status', {status: refreshedJob.status}));
      }
      if (refreshedJob.status === 'started' && startedAt === null) {
        startedAt = Date.now();
      }
      jobRun.state = (refreshedJob.status === 'started') ? JobRunStates.STARTED : JobRunStates.QUEUED;
      const nextStatusText = jobStatusText(translate, refreshedJob, startedAt);
      if (nextStatusText !== statusText && JOB_STATUS_EDIT_INTERVAL <= Date.now() - statusTextShownAt) {
        statusText = nextStatusText;
        statusTextShownAt = Date.now();
        const edited = await replyThinking(context, thinkingText, statusText);
        if (edited) {
          ownEditedAtUnix.add(edited.editedAtUnix);
        }
        if (!queueUpsellShown && isJobQueueUpsell(refreshedJob)) {
          queueUpsellShown = true;
          recordUpsell(context, UpsellFeatures.JOB_QUEUE);
        }
      }
      keepPolling = true;
    } catch(error) {
      if (signal?.aborted) return;
      cancelJob(context, job.id);
      if (!end) {
        // the trigger was edited or deleted while posting (`editOrReply` refusing to), not a failure
        const cancelled = error instanceof CommandRunCancelledError || isCommandRunCancelled(context);
        end = (cancelled) ? [JobRunStates.CANCELLED, CommandResults.CANCELLED] : [JobRunStates.ERRORED, CommandResults.RUN_ERROR];
      }
      try {
        const lines = [translate('media.job_failed', {error: String(error.message || error)})];
        // discord rejecting the result's reply (400 Invalid Form Body) says which field it didn't like
        if (error instanceof DiscordHTTPError && error.errors) {
          const { formatFormErrors }: typeof import('../commands/errors') = require('../commands/errors');
          lines.push(...formatFormErrors(error.errors));
        }
        await replyJobWarning(context, lines.join('\n'));
      } catch(replyError) {
        
      }
      return;
    } finally {
      if (!keepPolling) {
        untrackJob(context, job.id);
        // after what it ended with was shown, so the duration has it
        const [state, result] = end || [JobRunStates.ERRORED, CommandResults.RUN_ERROR];
        jobRun.finish(state, result);
      }
    }
    if (!signal?.aborted) timer.start(pollingTime, pollingFunction);
  };
  timer.start(pollingTime, pollingFunction);
  if (signal) {
    const onAbort = () => {
      timer.stop();
      untrackJob(context, job.id);
      jobRun.finish(JobRunStates.TIMED_OUT, CommandResults.RUN_ERROR);
    };
    signal.addEventListener('abort', onAbort, {once: true});
    try {
      await jobRun.done;
      signal.throwIfAborted();
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }
  return message;
}


export async function jobWaitForResult(
  context: Command.Context | Interaction.InteractionContext | ComponentContext,
  job: RestResponsesRaw.JobResponse,
  pollingTime: number = 500,
  // aborting stops polling and cancels the job, like a tag running out of time
  signal?: AbortSignal,
): Promise<RestResponsesRaw.JobResponse> {
  if (job.result.error || job.result.response) {
    return job;
  }
  if (signal && signal.aborted) {
    cancelJob(context, job.id);
    throw signal.reason;
  }
  if (!trackJob(context, job.id)) {
    throw new CommandRunCancelledError();
  }
  let onAbort: (() => void) | undefined;
  return new Promise<RestResponsesRaw.JobResponse>((resolve, reject) => {
    const timer = new Timers.Timeout();
    const deadline = Date.now() + MAX_JOB_WAIT_TIME;
    if (signal) {
      onAbort = () => {
        timer.stop();
        cancelJob(context, job.id);
        reject(signal.reason);
      };
      signal.addEventListener('abort', onAbort, {once: true});
    }
    const pollingFunction = async () => {
      if (signal && signal.aborted) {
        return;
      }
      // the trigger was edited or deleted, its job was already cancelled with it
      if (isCommandRunCancelled(context)) {
        return reject(new CommandRunCancelledError());
      }
      try {
        const refreshedJob = await fetchJobBeforeDeadline(context, job.id, deadline, signal);
        if (signal?.aborted) {
          return;
        }
        if (!refreshedJob) {
          cancelJob(context, job.id);
          const { translate } = await getTranslator(context);
          return reject(new Error(jobTimedOutText(translate, job)));
        }
        job = refreshedJob;
        if (refreshedJob.result.error || refreshedJob.result.response) {
          return resolve(refreshedJob);
        }
        // queued jobs haven't started yet, keep waiting (this used to resolve with no result)
        if (refreshedJob.status !== 'started' && refreshedJob.status !== 'queued') {
          return resolve(refreshedJob);
        }
      } catch(error) {
        if (!signal?.aborted) {
          cancelJob(context, job.id);
        }
        return reject(error);
      }
      // aborted while fetching, `onAbort` already cancelled it
      if (signal && signal.aborted) {
        return;
      }
      timer.start(pollingTime, pollingFunction);
    };
    timer.start(pollingTime, pollingFunction);
  }).finally(() => {
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort);
    }
    untrackJob(context, job.id);
  });
}


// for when the file itself is needed instead of a reply, throws the job's error
export async function jobWaitForResponse(
  context: Command.Context | Interaction.InteractionContext | ComponentContext,
  job: RestResponsesRaw.JobResponse,
  signal?: AbortSignal,
): Promise<RestResponsesRaw.FileResponse> {
  const result = await jobWaitForResult(context, job, undefined, signal);
  if (result.result.error) {
    throw new JobError(result);
  }
  if (!result.result.response) {
    throw new Error(`Job did not return a response (status: ${result.status})`);
  }
  return result.result.response;
}


export interface CachedMedia {
  filename: string,
  value: Buffer,
}

// for paginators, keeps each page's fetched media around so paging back and forth doesn't redownload (or rescan) it
// failed fetches aren't cached so they can be retried, a `safe` replacement (black image) is cached like any other response
// a failed fetch throws, never fall back to showing the raw url: discord would embed it without it being scanned
export function createPaginatorMediaCache(
  context: Command.Context | Interaction.InteractionContext,
  options: {safe?: boolean},
) {
  const cache = new Map<number, Promise<CachedMedia>>();
  return (page: number, url: string): Promise<CachedMedia> => {
    let promise = cache.get(page);
    if (!promise) {
      promise = utilitiesFetchMedia(context, {
        doNotError: true,
        safe: options.safe,
        upload: false,
        url,
      }).then((x) => jobWaitForResponse(context, x)).then((response) => {
        const { file } = response.items[0];
        if (!file.value) {
          throw new Error('Couldn\'t fetch the media');
        }
        return {filename: file.filename_safe, value: Buffer.from(file.value, 'base64')};
      });
      promise.catch(() => cache.delete(page));
      cache.set(page, promise);
    }
    return promise;
  };
}


// the user's preference wins, then the server's, then our latest format
export async function getResponseDisplay(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  userId: string = context.userId,
  options: {notsoUserId?: string} = {},
): Promise<UserSettingsResponseDisplayTypes> {
  const userSettings = (options.notsoUserId)
    ? await UserSettingsStore.getOrFetchByUserId(context, options.notsoUserId)
    : await UserSettingsStore.getOrFetchByDiscordId(context, userId);
  if (userSettings && typeof(userSettings.response_display) === 'number') {
    return userSettings.response_display as UserSettingsResponseDisplayTypes;
  }

  if (context.guildId) {
    try {
      const guildSettings = await CommunitySettingsStore.getOrFetch(context, context.guildId);
      if (guildSettings && guildSettings.settings && typeof(guildSettings.settings.responseDisplay) === 'number') {
        // the server and user enums share the same values
        return guildSettings.settings.responseDisplay as number as UserSettingsResponseDisplayTypes;
      }
    } catch(error) {
      // the bot might not be in this server (user installed commands)
    }
  }
  return UserSettingsResponseDisplayTypes.DEFAULT;
}

// if a post with more than one media shows up to ten at a time in one gallery (`PostGalleryTypes`), or one per page: the
// command's own choice, then the server's auto-embed setting (the server's own auto-embeds only, not a member's), the
// user's, the server's, then a gallery
export async function getPostGallery(
  context: Command.Context | Interaction.InteractionContext,
  options: {autoEmbed?: boolean, view?: null | PostGalleryTypes} = {},
): Promise<boolean> {
  const isGallery = (value: PostGalleryTypes) => value !== PostGalleryTypes.PAGES;
  if (typeof(options.view) === 'number') {
    return isGallery(options.view);
  }
  let guildSettings: Awaited<ReturnType<typeof CommunitySettingsStore.getOrFetch>> = null;
  if (context.guildId) {
    try {
      guildSettings = await CommunitySettingsStore.getOrFetch(context, context.guildId);
    } catch(error) {
      // the bot might not be in this server (user installed commands)
    }
  }
  if (options.autoEmbed && guildSettings && guildSettings.settings && typeof(guildSettings.settings.autoEmbedGallery) === 'number') {
    return isGallery(guildSettings.settings.autoEmbedGallery);
  }
  const userSettings = await UserSettingsStore.getOrFetchByDiscordId(context, context.userId);
  if (userSettings && typeof(userSettings.post_gallery) === 'number') {
    return isGallery(userSettings.post_gallery);
  }
  if (guildSettings && guildSettings.settings && typeof(guildSettings.settings.postGallery) === 'number') {
    return isGallery(guildSettings.settings.postGallery);
  }
  return true;
}

// the same order from only what's cached, for a button press or modal that has to be answered right away
export function getCachedResponseDisplay(
  context: ComponentContext | InteractionModalContext | Interaction.InteractionContext,
): UserSettingsResponseDisplayTypes {
  const userSettings = UserSettingsStore.getByDiscordId(context.userId);
  if (userSettings && typeof(userSettings.response_display) === 'number') {
    return userSettings.response_display as UserSettingsResponseDisplayTypes;
  }
  const guildSettings = (context.guildId) ? CommunitySettingsStore.getByDiscordId(context.guildId) : undefined;
  if (guildSettings && guildSettings.settings && typeof(guildSettings.settings.responseDisplay) === 'number') {
    return guildSettings.settings.responseDisplay as number as UserSettingsResponseDisplayTypes;
  }
  return UserSettingsResponseDisplayTypes.DEFAULT;
}


export type SearchProviderKind = 'images' | 'web';

export enum SearchProviderSources {
  DEFAULT = 'default',
  SERVER = 'server',
  USER = 'user',
}

// the user's preference wins, then the server's, then DuckDuckGo for web and Google for images
export async function getSearchProvider(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  kind: SearchProviderKind,
  options: {skipUser?: boolean} = {},
): Promise<{provider: UserSettingsSearchProviders, source: SearchProviderSources}> {
  if (!options.skipUser) {
    try {
      const userSettings = await UserSettingsStore.getOrFetchByDiscordId(context, context.userId);
      const value = (userSettings) ? userSettings[`search_provider_${kind}`] : null;
      if (typeof(value) === 'number') {
        return {provider: value, source: SearchProviderSources.USER};
      }
    } catch(error) {
      // the api might be down, still search with the defaults
    }
  }

  if (context.guildId) {
    try {
      const guildSettings = await CommunitySettingsStore.getOrFetch(context, context.guildId);
      const value = (guildSettings && guildSettings.settings) ? guildSettings.settings[(kind === 'images') ? 'searchProviderImages' : 'searchProviderWeb'] : null;
      if (typeof(value) === 'number') {
        return {provider: value, source: SearchProviderSources.SERVER};
      }
    } catch(error) {
      // the bot might not be in this server (user installed commands)
    }
  }

  const provider = (kind === 'images') ? SEARCH_PROVIDER_IMAGES_DEFAULT : SEARCH_PROVIDER_WEB_DEFAULT;
  return {provider, source: SearchProviderSources.DEFAULT};
}


// a command's response, built once and rendered with the response display setting
// (components v2 container, embed, or plain text)
export interface DisplayField {
  inline?: boolean,
  name: string,
  value: string,
}

// text/url fields take null like the embed setters did, null is the same as not set
// a block after a payload's content, lined off from what's above it in components v2: its heading with the button
// beside it (or the content, without a heading), then the content. Embeds and text add it to the description, its
// button as a row
export interface DisplayBlock {
  button?: {customId: string, label: string},
  content?: null | string,
  // a small line under the heading (beside the button too)
  details?: null | string,
  heading?: null | string,
}

export interface DisplayPayload {
  allowedMentions?: Command.EditOrReply['allowedMentions'],
  // more sections after the content (like a list with its own refresh button)
  blocks?: Array<DisplayBlock>,
  color?: number,
  // buttons/select menus shown under the response, their callbacks and timeout stay on this object
  components?: Components,
  // components v2: show `components`' rows inside the response's container (after its content, above the invoker)
  // instead of under it
  componentsInside?: boolean,
  // components v2: the rows inside (`componentsInside`, or a paginator's page rows) go after the blocks, right above the
  // note, instead of between the content and the blocks
  componentsAboveNote?: boolean,
  description?: null | string,
  // only for interactions
  ephemeral?: boolean,
  fields?: Array<DisplayField>,
  files?: Array<RequestTypes.File>,
  footer?: null | string,
  // components v2: the footer goes under the caller's rows in its own block with this button beside it (like refresh),
  // the invoker line at the very bottom (a paginator's page buttons go between them). Embeds and text show it as a row
  // under the rest. Its click goes to the components listener, by its custom id
  footerButton?: {customId: string, label: string},
  // only embeds can show a footer icon
  footerIconUrl?: null | string,
  // a heading above the title (like "Now playing"), lined off from it in components v2 (the title gets smaller under it)
  header?: null | string,
  image?: null | string,
  // components v2: the button beside the invoker line (auto-embed's Undo on a text post), with the footer line in the same
  // block. Embeds and text show it as a row like `footerButton`'s, its click goes to the components listener
  invokerButton?: {customId: string, label: string},
  // components v2/text: the invoker line under the footer (the very last line) instead of above it
  invokerLast?: boolean,
  // the invoker line's text instead of `media.invoked_by` (`{user}` is their mention), for responses where who ran it is
  // part of the response (who added a track). Shown for interactions too, not only prefixed commands
  invokerKey?: TranslationKey,
  // a small line between the content and the invoker, in its own block in components v2 (embeds show it in the footer)
  note?: null | string,
  thumbnail?: null | string,
  // embeds show it next to the footer, components/text show it as a discord timestamp in the footer
  timestamp?: Date | number | string,
  title?: null | string,
  url?: null | string,
  // text: the title's link previews (like a youtube video's player) instead of being wrapped in <>, the image link is
  // left out since the preview shows it
  urlPreview?: boolean,
}

// prefixed embeds need the embed links permission, components v2 and interactions don't
// so fall back to components v2 instead of requiring the permission
export async function getResponseDisplayForReply(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
): Promise<UserSettingsResponseDisplayTypes> {
  let display = UserSettingsResponseDisplayTypes.DEFAULT;
  try {
    display = await getResponseDisplay(context);
  } catch(error) {
    // the api might be down (or be what errored), still respond
  }
  if (
    display === UserSettingsResponseDisplayTypes.LEGACY &&
    context instanceof Command.Context &&
    context.channel && !context.channel.canEmbedLinks
  ) {
    return UserSettingsResponseDisplayTypes.DEFAULT;
  }
  return display;
}

const DISPLAY_MAX_COMPONENTS_TEXT_LENGTH = 4000;
const DISPLAY_MAX_EMBED_DESCRIPTION_LENGTH = 4096;
const DISPLAY_MAX_EMBED_FIELD_LENGTH = 1024;
const DISPLAY_MAX_EMBED_FIELDS = 25;
const DISPLAY_MAX_EMBED_LENGTH = 6000;
const DISPLAY_MAX_TEXT_LENGTH = 2000;

const DISPLAY_UPLOAD_FILENAME = 'response.txt';

// the components v2 footer block of a payload with a `footerButton`, a paginator puts its page buttons under it
export const DISPLAY_FOOTER_SECTION_ID = 9001;
// the separator above a payload's first block, a paginator puts the page's own rows above it (under the content)
export const DISPLAY_BLOCKS_SEPARATOR_ID = 9002;
// the separator above a payload's note, a paginator puts the page's own rows above it with `componentsAboveNote`
export const DISPLAY_NOTE_SEPARATOR_ID = 9003;
const DISPLAY_IMAGE_FILENAME_REGEX = /\.(gif|jpe?g|png|webp)$/i;

// informational responses put a few details on each line instead of one per line under section headers
// `**label**: value`
export function displayDetail(label: string, value: number | string): string {
  return `**${label}**: ${value}`;
}

// details joined on one line, empty ones are skipped so optional details can be inlined, small lines are subtext
export function displayDetailsLine(details: Array<0 | false | null | string | undefined>, small: boolean = false): string {
  const text = details.filter(Boolean).join(' • ');
  return (text && small) ? `-# ${text}` : text;
}

// lines of details, empty lines are skipped
export function displayDetails(lines: Array<0 | false | null | string | undefined>): string {
  return lines.filter(Boolean).join('\n');
}

// relative time, discord shows the full date in the viewer's own timezone and language when hovering it
export function displayTimestamp(value: Date | number | string): string {
  return Markup.timestamp(value, MarkupTimestampStyles.RELATIVE);
}

// a breakdown after a total, like ` (2 Text, 3 Voice)`, zero counts are skipped
export function displayCounts(language: string, counts: Array<[string, number]>): string {
  const text = counts.filter(([, count]) => count).map(([name, count]) => `${count.toLocaleString(language)} ${name}`).join(', ');
  return (text) ? ` (${text})` : '';
}

// masked links on one small line, for the urls at the bottom of informational responses
// ones without a url are skipped, and repeats (like a game listing the same store twice) only show once
// urls are wrapped in <> so they don't get link previews when shown as text
export function displayLinks(links: Array<[string, null | string | undefined]>): string {
  const text = new Set(links.filter(([, url]) => url).map(([name, url]) => Markup.url(name, `<${url}>`)));
  return displayDetailsLine(Array.from(text), true);
}

// every line small, `-# ` only applies to the line it starts
function displaySubtext(text: string): string {
  return text.split('\n').map((line) => `-# ${line}`).join('\n');
}

// the footer line for components/text, which have no timestamp of their own
function displayFooterText(payload: DisplayPayload): string {
  const parts: Array<string> = [];
  if (payload.footer) {
    parts.push(payload.footer);
  }
  if (payload.timestamp !== undefined) {
    const date = new Date(payload.timestamp);
    if (!isNaN(date.getTime())) {
      // short date and time
      parts.push(`<t:${Math.floor(date.getTime() / 1000)}:f>`);
    }
  }
  return parts.join(' • ');
}

// blank fields only exist to space out inline embed fields
function isDisplayTextBlank(text: string): boolean {
  return !text.replace(/\u200b/g, '').trim();
}

function isDisplayFieldBlank(field: DisplayField): boolean {
  return isDisplayTextBlank(field.name) && isDisplayTextBlank(field.value);
}

// fields with a blank name are just embed columns, skip the name so it doesn't leave an empty line
function displayFieldText(field: DisplayField): string {
  return (isDisplayTextBlank(field.name)) ? field.value : `**${field.name}**\n${field.value}`;
}

interface DisplayRendered {
  fits: boolean,
  message: Record<string, any>,
}

export interface DisplayReplyOptions {
  // a new message after the command's reply instead of editing it (a reply to the trigger, or an interaction followup)
  followUp?: boolean,
  // whose invoker line it is when `context` is a button press re-rendering a prefixed command's reply (the press is
  // whoever clicked, they don't get one otherwise)
  invokerId?: string,
  // a button/select menu press (or a modal submitted from one) to respond through, the display setting and invoker still
  // come from the command's context. A modal's response is a new message instead of an edit
  replyTo?: ComponentContext | InteractionModalContext,
  // upload the description and fields once they're longer than this, even if discord would still take them
  maxInlineLength?: number,
  // when the response is too long, what the uploaded file is called and the text shown instead
  uploadDescription?: string,
  uploadFilename?: string,
}

// `addInvokerLine` with a display payload's button
function addDisplayInvokerLine(container: ComponentContainer, content: string, button?: {customId: string, label: string}): void {
  const accessory = (button) ? new ComponentButton({...button, style: MessageComponentButtonStyles.SECONDARY}) : undefined;
  addInvokerLine(container, content, accessory);
}

function renderDisplayComponents(payload: DisplayPayload, invokedBy: string, rows: Array<ComponentActionRow> = []): DisplayRendered {
  const components = new Components();
  const container = components.createContainer();
  if (payload.color !== undefined) {
    container.setAccentColor(payload.color);
  }

  const header = (payload.header) ? `### ${payload.header}` : '';
  if (header) {
    container.addTextDisplay({content: header});
    container.addSeparator();
  }

  const lines: Array<string> = [];
  if (payload.title) {
    // under a header it's a bold line instead of another heading
    const title = (payload.url) ? Markup.url(payload.title, payload.url) : payload.title;
    lines.push((header) ? `**${title}**` : `### ${title}`);
  }
  if (payload.description) {
    lines.push(payload.description);
  }
  for (let field of payload.fields || []) {
    if (!isDisplayFieldBlank(field)) {
      lines.push(displayFieldText(field));
    }
  }

  const content = lines.join('\n');
  if (content) {
    if (payload.thumbnail) {
      const section = container.createSection();
      section.addTextDisplay({content});
      section.setAccessoryThumbnail({media: {url: payload.thumbnail}});
    } else {
      container.addTextDisplay({content});
    }
  }
  if (payload.image) {
    const mediaGallery = container.createMediaGallery();
    mediaGallery.addItem({media: {url: payload.image}});
  }
  // components v2 only shows attachments that a component points to, images go in a gallery so they show inline
  // files already shown as the image or thumbnail (or the footer icon on embeds) don't get shown again
  const shown = [payload.image, payload.thumbnail, payload.footerIconUrl];
  const files = (payload.files || []).filter((file) => !shown.includes(`attachment://${file.filename}`));
  const images = files.filter((file) => DISPLAY_IMAGE_FILENAME_REGEX.test(file.filename || ''));
  if (images.length) {
    const mediaGallery = container.createMediaGallery();
    for (let file of images) {
      mediaGallery.addItem({media: {url: `attachment://${file.filename}`}, spoiler: file.hasSpoiler});
    }
  }
  for (let file of files) {
    if (!images.includes(file)) {
      container.createFile({file: {url: `attachment://${file.filename}`}, spoiler: file.hasSpoiler});
    }
  }
  // the caller's buttons/select menus (`componentsInside`), the same objects so their callbacks keep working
  if (!payload.componentsAboveNote) {
    for (let row of rows) {
      container.addActionRow(row);
    }
  }
  let blocksLength = 0;
  for (let [ index, block ] of (payload.blocks || []).entries()) {
    const heading = [
      (block.heading) ? `**${block.heading}**` : '',
      (block.details) ? displaySubtext(block.details) : '',
    ].filter(Boolean).join('\n');
    const content = block.content || '';
    blocksLength += heading.length + content.length;
    container.addSeparator((index === 0) ? {id: DISPLAY_BLOCKS_SEPARATOR_ID} : {});
    if (block.button) {
      const section = container.createSection();
      section.addTextDisplay({content: heading || content || '\u200b'});
      section.setAccessoryButton({
        customId: block.button.customId,
        label: block.button.label,
        style: MessageComponentButtonStyles.SECONDARY,
      });
      if (heading && content) {
        container.addTextDisplay({content});
      }
    } else if (heading || content) {
      container.addTextDisplay({content: [heading, content].filter(Boolean).join('\n')});
    }
  }

  if (payload.componentsAboveNote) {
    for (let row of rows) {
      container.addActionRow(row);
    }
  }

  const note = (payload.note) ? `-# ${payload.note}` : '';
  if (note) {
    container.addSeparator({id: DISPLAY_NOTE_SEPARATOR_ID});
    container.addTextDisplay({content: note});
  }

  const footerText = displayFooterText(payload);
  let footer: string;
  if (payload.footerButton) {
    // its own block with the button beside it, then the invoker as the last line
    footer = [(footerText) ? displaySubtext(footerText) : '\u200b', invokedBy].join('\n');
    container.addSeparator();
    const section = container.createSection({id: DISPLAY_FOOTER_SECTION_ID});
    section.addTextDisplay({content: (footerText) ? displaySubtext(footerText) : '\u200b'});
    section.setAccessoryButton({
      customId: payload.footerButton.customId,
      label: payload.footerButton.label,
      style: MessageComponentButtonStyles.SECONDARY,
    });
    if (invokedBy || payload.invokerButton) {
      container.addSeparator();
      addDisplayInvokerLine(container, invokedBy, payload.invokerButton);
    }
  } else {
    const footerLine = (footerText) ? displaySubtext(footerText) : '';
    footer = ((payload.invokerLast) ? [footerLine, invokedBy] : [invokedBy, footerLine]).filter(Boolean).join('\n');
    if (footer || payload.invokerButton) {
      container.addSeparator();
      addDisplayInvokerLine(container, footer, payload.invokerButton);
    }
  }

  // the limit is for every text display in the message combined
  return {
    fits: (header.length + content.length + blocksLength + note.length + footer.length) <= DISPLAY_MAX_COMPONENTS_TEXT_LENGTH,
    message: {components, files: payload.files, flags: MessageFlags.IS_COMPONENTS_V2},
  };
}

// the components v2 layout of a payload (no invoker line or buttons), for building pages
export function createDisplayLayout(payload: DisplayPayload): Components {
  return renderDisplayComponents(payload, '').message.components as Components;
}

// turns an embed (like ones from tagscript pages) into a payload, so it can be shown as components v2
export function displayPayloadFromEmbed(embed: Embed): DisplayPayload {
  const raw = JSON.parse(JSON.stringify(embed));
  const payload: DisplayPayload = {
    color: (typeof(raw.color) === 'number') ? raw.color : undefined,
    fields: (Array.isArray(raw.fields)) ? raw.fields.map((field: any) => ({inline: field.inline, name: String(field.name), value: String(field.value)})) : [],
    footer: (raw.footer && raw.footer.text) ? String(raw.footer.text) : undefined,
    image: (raw.image && raw.image.url) ? String(raw.image.url) : undefined,
    thumbnail: (raw.thumbnail && raw.thumbnail.url) ? String(raw.thumbnail.url) : undefined,
    title: (raw.title) ? String(raw.title) : undefined,
    url: (raw.url) ? String(raw.url) : undefined,
  };
  const description: Array<string> = [];
  if (raw.author && raw.author.name) {
    // components have no author, show it as a small line above everything
    const name = (raw.author.url) ? Markup.url(String(raw.author.name), String(raw.author.url)) : String(raw.author.name);
    description.push(`-# ${name}`);
  }
  if (raw.description) {
    description.push(String(raw.description));
  }
  if (description.length) {
    payload.description = description.join('\n');
  }
  return payload;
}

function renderDisplayEmbed(
  context: ComponentContext | InteractionModalContext | Command.Context | Interaction.InteractionContext,
  payload: DisplayPayload,
  invokedBy: string,
): DisplayRendered {
  // the author is the invoker on prefixed commands, unless the header takes its place or the invoker line is custom
  // (it goes under the description then, footers can't mention)
  let embed: Embed;
  if (payload.header) {
    embed = new Embed();
    // author names don't render markdown, so no codestring backticks
    embed.setAuthor(payload.header.replace(/`/g, ''));
  } else if (!(context instanceof Command.Context) || payload.invokerKey) {
    embed = new Embed();
  } else {
    embed = createUserEmbed(context.user);
  }
  embed.setColor((payload.color === undefined) ? EmbedColors.DEFAULT : payload.color);
  if (payload.title) {
    embed.setTitle(payload.title);
  }
  if (payload.url) {
    embed.setUrl(payload.url);
  }
  // a note with markdown (bold, codestrings, links, timestamps) renders in the description, not the footer. The invoker
  // line goes last in it when the header took the author's place (or the line is custom)
  const noteInDescription = !!payload.note && /[`*_~<\[]/.test(payload.note);
  const showInvoker = !!invokedBy && (!!payload.invokerKey || !!payload.header);
  const description = [
    payload.description,
    (noteInDescription) ? `-# ${payload.note}` : null,
    (showInvoker) ? invokedBy : null,
  ].filter(Boolean).join('\n');
  if (description) {
    embed.setDescription(description);
  }
  const fields = payload.fields || [];
  for (let field of fields) {
    embed.addField(field.name, field.value, field.inline);
  }
  if (payload.thumbnail) {
    embed.setThumbnail(payload.thumbnail);
  }
  if (payload.image) {
    embed.setImage(payload.image);
  }
  // footers don't render markdown, codestring backticks would show
  const footer = [(noteInDescription) ? null : payload.note, payload.footer].filter(Boolean).join(' • ').replace(/`/g, '');
  if (footer) {
    embed.setFooter(footer, payload.footerIconUrl || undefined);
  }
  if (payload.timestamp !== undefined) {
    embed.setTimestamp(payload.timestamp);
  }

  const length = (
    (payload.header || '').length +
    (payload.title || '').length +
    description.length +
    footer.length +
    fields.reduce((x, field) => x + field.name.length + field.value.length, 0)
  );
  const fits = (
    description.length <= DISPLAY_MAX_EMBED_DESCRIPTION_LENGTH &&
    fields.length <= DISPLAY_MAX_EMBED_FIELDS &&
    fields.every((field) => field.value.length <= DISPLAY_MAX_EMBED_FIELD_LENGTH) &&
    length <= DISPLAY_MAX_EMBED_LENGTH
  );
  return {fits, message: {embed, files: payload.files}};
}

function renderDisplayText(payload: DisplayPayload, invokedBy: string, imageLabel: string): DisplayRendered {
  const lines: Array<string> = [];
  if (payload.header) {
    lines.push(`### ${payload.header}`);
  }
  if (payload.title) {
    if (payload.url) {
      lines.push(`**${Markup.url(payload.title, (payload.urlPreview) ? payload.url : `<${payload.url}>`)}**`);
    } else {
      lines.push(`**${payload.title}**`);
    }
  }
  const urlPreview = !!(payload.urlPreview && payload.title && payload.url);
  if (payload.description) {
    lines.push(payload.description);
  }
  for (let field of payload.fields || []) {
    if (!isDisplayFieldBlank(field)) {
      lines.push(displayFieldText(field));
    }
  }
  // attachments show on their own, links need to be posted (a short masked link still previews, without the long url)
  if (payload.image && !payload.image.startsWith('attachment://') && !urlPreview) {
    lines.push(`-# ${Markup.url(imageLabel, payload.image)}`);
  }
  if (payload.note) {
    lines.push(`-# ${payload.note}`);
  }
  // last like components v2 has it with a footer button (the music pages)
  const invokerLast = !!payload.invokerLast || !!payload.footerButton;
  if (!invokerLast) {
    lines.push(invokedBy);
  }
  const footerText = displayFooterText(payload);
  if (footerText) {
    lines.push(displaySubtext(footerText));
  }
  if (invokerLast) {
    lines.push(invokedBy);
  }

  const content = lines.filter(Boolean).join('\n');
  return {
    fits: content.length <= DISPLAY_MAX_TEXT_LENGTH,
    message: {content, files: payload.files},
  };
}

// builds the message options without sending them, for responses that need to go somewhere other than the command's reply
// a button press (`ComponentContext`) re-renders a message someone else made, it shows no invoker either
export async function renderDisplay(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  payload: DisplayPayload,
  options: DisplayReplyOptions = {},
): Promise<Record<string, any>> {
  const [ display, { translate } ] = await Promise.all([
    getResponseDisplayForReply(context),
    getTranslator(context),
  ]);
  return renderDisplayAs(context, payload, options, display, translate);
}

// a button press's or modal's own message that only whoever used it sees, rendered from only what's cached since it has
// to be answered right away (`respond`, or a follow-up after deferring). `translator` is the cached one they already use.
// a command's too when nothing defers it and its answer is its first (an activity launch that's refused)
export function renderEphemeralDisplay(
  context: ComponentContext | InteractionModalContext | Interaction.InteractionContext,
  translator: Pick<Translator, 'translate'>,
  payload: DisplayPayload,
): Record<string, any> {
  const message = renderDisplayAs(context, payload, {}, getCachedResponseDisplay(context), translator.translate);
  message.flags = (message.flags || 0) | MessageFlags.EPHEMERAL;
  return message;
}

function renderDisplayAs(
  context: ComponentContext | InteractionModalContext | Command.Context | Interaction.InteractionContext,
  payload: DisplayPayload,
  options: DisplayReplyOptions,
  display: UserSettingsResponseDisplayTypes,
  translate: Translator['translate'],
): Record<string, any> {
  // interactions already show who used them above the response, so only a custom invoker line shows there
  const invokedBy = (!(context instanceof Command.Context) && !payload.invokerKey && !options.invokerId) ?
    '' :
    `-# **${translate(payload.invokerKey || 'media.invoked_by', {user: `<@${options.invokerId || context.userId}>`})}**`;

  // `componentsInside`: the caller's rows, wherever they are (under the response, or inside it from an earlier render)
  let insideRows: Array<ComponentActionRow> = [];
  if (payload.componentsInside && payload.components) {
    for (let component of payload.components.components as Array<any>) {
      if (component instanceof ComponentActionRow) {
        insideRows.push(component);
      } else if (component instanceof ComponentContainer) {
        insideRows.push(...(component.components as Array<any>).filter((row) => row instanceof ComponentActionRow));
      }
    }
  }

  // embeds and text have no blocks, they go under the description (their buttons as rows, below)
  const legacy = display === UserSettingsResponseDisplayTypes.LEGACY || display === UserSettingsResponseDisplayTypes.NO_EMBED;
  if (legacy && payload.blocks && payload.blocks.length) {
    payload = {
      ...payload,
      description: [
        payload.description,
        ...payload.blocks.map((block) => displayDetails([
          (block.heading) ? `**${block.heading}**` : null,
          (block.details) ? displaySubtext(block.details) : null,
          block.content,
        ])),
      ].filter(Boolean).join('\n\n'),
    };
  }

  const render = (payload: DisplayPayload): DisplayRendered => {
    switch (display) {
      case UserSettingsResponseDisplayTypes.LEGACY: return renderDisplayEmbed(context, payload, invokedBy);
      case UserSettingsResponseDisplayTypes.NO_EMBED: return renderDisplayText(payload, invokedBy, translate('media.image'));
    }
    return renderDisplayComponents(payload, invokedBy, insideRows);
  };

  const parts: Array<string> = [];
  if (payload.description) {
    parts.push(payload.description);
  }
  for (let field of payload.fields || []) {
    if (!isDisplayFieldBlank(field)) {
      parts.push(`${field.name}:\n${field.value}`);
    }
  }
  const body = parts.join('\n\n');

  let rendered = render(payload);
  const tooLong = options.maxInlineLength !== undefined && options.maxInlineLength < body.length;
  if (!rendered.fits || tooLong) {
    // too long for discord (or the caller), upload the description and fields as a file instead
    rendered = render({
      ...payload,
      description: options.uploadDescription || translate('media.response_uploaded'),
      fields: [],
      files: [...(payload.files || []), {filename: options.uploadFilename || DISPLAY_UPLOAD_FILENAME, value: body}],
    });
  }

  const message = rendered.message;
  // default to no mentions, the paginator and some commands send this without going through editOrReply
  message.allowedMentions = {parse: [], repliedUser: false, ...payload.allowedMentions};
  if (display === UserSettingsResponseDisplayTypes.LEGACY || display === UserSettingsResponseDisplayTypes.NO_EMBED) {
    // always send it, so editing a response removes buttons it had before
    message.components = payload.components || [];
    // a footer's/block's button joins the row of the caller's buttons from the same listener (like refresh beside the music
    // controls) when it has room, a row of its own above the rest otherwise (above a paginator's page buttons)
    const buttons = [payload.footerButton, ...(payload.blocks || []).map((block) => block.button), payload.invokerButton].filter(Boolean);
    if (buttons.length) {
      const root = (message.components instanceof Components) ? message.components : new Components();
      const rows = root.components as Array<any>;
      let ownRow: ComponentActionRow | null = null;
      for (let button of buttons) {
        const prefix = button!.customId.split('.')[0] + '.';
        let row = rows.find((x) => {
          return (
            x instanceof ComponentActionRow &&
            x.components.length < 5 &&
            x.components.some((component: any) => typeof(component.customId) === 'string' && component.customId.startsWith(prefix))
          );
        });
        if (!row) {
          if (!ownRow) {
            ownRow = new ComponentActionRow();
            rows.unshift(ownRow);
          }
          row = ownRow;
        }
        row.createButton({customId: button!.customId, label: button!.label, style: MessageComponentButtonStyles.SECONDARY});
      }
      message.components = root;
    }
  } else if (payload.components) {
    // put the container first in the caller's components, so the buttons' callbacks and timeout keep working
    // (replacing the container from an earlier render of the same components)
    const root = payload.components;
    // rows shown inside the container aren't under it too
    const rows = (payload.componentsInside) ? [] : (root.components as Array<any>).filter((component) => !(component instanceof ComponentContainer));
    (root.components as Array<any>).splice(0, root.components.length, ...(message.components as Components).components, ...rows);
    message.components = root;
  }
  if (payload.ephemeral && context instanceof Interaction.InteractionContext && !options.replyTo) {
    message.flags = (message.flags || 0) | MessageFlags.EPHEMERAL;
  }
  return message;
}

export async function displayReply(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  payload: DisplayPayload,
  options: DisplayReplyOptions = {},
) {
  const message = await renderDisplay(context, payload, options);
  if (options.followUp && !options.replyTo) {
    if (isCommandRunCancelled(context)) {
      throw new CommandRunCancelledError();
    }
    if (context instanceof Command.Context) {
      // replies to the trigger
      return context.reply({
        ...message,
        allowedMentions: {parse: [], repliedUser: false, ...message.allowedMentions},
      });
    } else if (context instanceof Interaction.InteractionContext) {
      await context.createMessage(message);
      return;
    }
  }
  return editOrReply(options.replyTo || context, message);
}


// a media reply's small line: `details` (which page of a post it is) in front of its size/dimensions/took, or alone
// with `hideDetails` (auto-embed, `.embed`)
function joinMediaDetails(details: string | undefined, footer: string, hideDetails?: boolean): string {
  return [details, (hideDetails) ? '' : footer].filter(Boolean).join(' • ');
}

export interface MediaReplyResponseOptions {
  actions?: MediaReplyActions,
  // buttons answered by the components listener (static custom ids, like auto-embed's Undo), next to the reupload one
  buttons?: Array<ComponentButton>,
  content?: string,
  description?: string,
  descriptionBelow?: string,
  // in front of the size/dimensions/took line (a gallery post's page), shown even with `hideDetails`
  details?: string,
  embedFooter?: MediaReplyEmbedFooter,
  filename?: string,
  // no size/dimensions/took line (auto-embed, the media should look like the link's own preview)
  hideDetails?: boolean,
  // components v2: beside the invoked by line (auto-embed's Undo), the other displays put it with `buttons`
  invokerButton?: ComponentButton,
  // a button/select menu press (or a modal submitted from one) to send it through, like `displayReply`'s: the display
  // setting and "took" still come from the command's context, and it gets an invoker line (the press's message has no
  // "used /command" header)
  replyTo?: ComponentContext | InteractionModalContext,
  spoiler?: boolean,
}

// a file response's main media (`items[0]`) as `createMediaReplyMessage`'s value and options
function mediaReplyResponseOptions(
  response: RestResponsesRaw.FileResponse,
  options: MediaReplyResponseOptions,
): [Buffer, MediaReplyOptions] {
  const { file, storage } = response.items[0];
  // discord sanitizes upload filenames like `filename_safe` does, the title shows the original (unicode, spaces) instead
  let filename = options.filename;
  let title: string | undefined;
  if (!filename) {
    filename = file.filename_safe_base;
    title = file.filename;
  }
  const buffer = (file.value) ? Buffer.from(file.value, 'base64') : Buffer.alloc(0);
  return [buffer, {
    actions: options.actions,
    buttons: options.buttons,
    content: options.content,
    context: options.replyTo,
    description: options.description,
    descriptionBelow: options.descriptionBelow,
    details: options.details,
    embedFooter: options.embedFooter,
    extension: file.metadata.extension,
    hideDetails: options.hideDetails,
    filename,
    invokerButton: options.invokerButton,
    framecount: file.metadata.framecount,
    height: file.metadata.height,
    mimetype: file.metadata.mimetype,
    size: file.metadata.size,
    spoiler: file.has_nsfw || options.spoiler,
    storage,
    title,
    took: response.took,
    variableFrameSizes: file.metadata.variable_frame_sizes,
    width: file.metadata.width,
  }];
}

const CONTEXTUAL_UPSELL_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const FREE_QUEUE_WAIT_UPSELL_MS = 5000;

async function getMediaContextualUpsell(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  response: RestResponsesRaw.FileResponse,
  options: {description?: string, descriptionBelow?: string, hideDetails?: boolean},
): Promise<string | undefined> {
  if (
    options.hideDetails ||
    response.credits_alert ||
    !(context instanceof Command.Context || context instanceof Interaction.InteractionContext) ||
    isNoUpsellCommand(context) ||
    options.description?.includes('application-directory') ||
    options.descriptionBelow?.includes('application-directory')
  ) {
    return undefined;
  }
  const { language, translate } = await getTranslator(context);
  if (response.allowance && response.allowance.kind === 'render') {
    const left = Math.max(0, response.allowance.limit - response.allowance.used);
    if (left <= 5) {
      const key = (left === 1) ? 'media.allowance.renders_left_one' : 'media.allowance.renders_left';
      return `-# ${translate(key, {
        left: left.toLocaleString(language),
        limit: response.allowance.limit.toLocaleString(language),
      })}`;
    }
  }
  if (response.still_capped) {
    if (await claimContextualUpsell(context, UpsellFeatures.STILL_SIZE, CONTEXTUAL_UPSELL_COOLDOWN_MS)) {
      const text = translate('media.upsell.still_size', {
        premium_size: (4096).toLocaleString(language),
        size: (2048).toLocaleString(language),
      });
      return `-# ${linkPremiumSkuName(context, text, DiscordSkuIds.USER_NOTSOPREMIUM)}`;
    }
    return undefined;
  }
  if (typeof(response.queue_wait_ms) === 'number' && FREE_QUEUE_WAIT_UPSELL_MS <= response.queue_wait_ms) {
    if (await claimContextualUpsell(context, UpsellFeatures.JOB_QUEUE_WAIT, CONTEXTUAL_UPSELL_COOLDOWN_MS)) {
      const seconds = Math.max(5, Math.round(response.queue_wait_ms / 1000)).toLocaleString(language);
      const text = translate('media.upsell.queue_wait', {seconds});
      return `-# ${linkPremiumSkuName(context, text, DiscordSkuIds.USER_NOTSOPREMIUM)}`;
    }
  }
  return undefined;
}

export async function mediaReply(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  response: RestResponsesRaw.FileResponse,
  options: MediaReplyResponseOptions | string = {},
) {
  if (typeof(options) === 'string') {
    options = {filename: options};
  }
  const upsell = await getMediaContextualUpsell(context, response, options);
  if (upsell) {
    options = {...options, description: (options.description) ? `${options.description}\n${upsell}` : upsell};
  }
  const [buffer, replyOptions] = mediaReplyResponseOptions(response, options);
  return mediaReplyFromOptions(context, buffer, replyOptions);
}

// a file response as a paginator page (like a gallery post's pages), the same message `mediaReply` would send. the
// paginator adds its buttons and sends it, so no `actions`
export async function createMediaReplyPage(
  context: Command.Context | Interaction.InteractionContext,
  response: RestResponsesRaw.FileResponse,
  options: Omit<MediaReplyResponseOptions, 'actions'> = {},
): Promise<PageObject> {
  const [buffer, replyOptions] = mediaReplyResponseOptions(response, options);
  const { isComponentsV2, message } = await createMediaReplyMessage(context, buffer, replyOptions);
  const files = (message.file) ? [message.file] : undefined;
  const rows = (message.components) ? [...message.components.components] : [];
  if (isComponentsV2) {
    // the reupload button is already in the container
    return {components: rows, files};
  }
  return {
    content: message.content || undefined,
    embeds: (message.embed) ? [message.embed] : undefined,
    files,
    // the reupload button, above the page buttons
    rows,
  };
}


// a job's several files as one result (like pixel art's sprites, a post's gallery): one media gallery (components v2),
// embeds sharing a url so discord shows their images as one embed's grid (legacy, up to 4), or plain attachments (no
// embeds, and anything an embed can't show: spoilers, videos, more than 4). discord's upload limit is per file, so
// any amount the api attached fits
const MEDIA_REPLY_FILES_EMBED_URL = 'https://notsobot.com';
const MEDIA_REPLY_FILES_EMBED_MAX = 4;
// what one media gallery holds
export const MEDIA_REPLY_FILES_MAX = 10;

export interface MediaReplyFilesOptions {
  actions?: MediaReplyActions,
  // buttons answered by the components listener (static custom ids, like auto-embed's Undo), next to the reupload one
  buttons?: Array<ComponentButton>,
  description?: string,
  descriptionBelow?: string,
  // in front of the size/dimensions/took line (a gallery post's page), shown even with `hideDetails`
  details?: string,
  embedFooter?: MediaReplyEmbedFooter,
  // no size/dimensions/took line (auto-embed, the media should look like the link's own preview)
  hideDetails?: boolean,
  // components v2: beside the invoked by line (auto-embed's Undo), the other displays put it with `buttons`
  invokerButton?: ComponentButton,
  // false leaves out the make permanent button for its hosted ones (a paginator's page, paging would bring the hosted
  // ones back)
  reupload?: boolean,
  spoiler?: boolean,
  took?: number,
}

// the line under a gallery whose items are hosted on nsb.gg (too big to attach): when the soonest temporary one expires,
// with their download links, numbered by their place in the gallery when there's more than one. empty without any
export function createHostedExpiresText(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  translator: Pick<Translator, 'language' | 'translate'>,
  items: Array<{expiresAt: null | string | undefined, number: number, url: string}>,
): string {
  const { language, translate } = translator;
  const hosted = items.filter((item) => item.expiresAt);
  if (!hosted.length) {
    return '';
  }
  const soonest = Math.min(...hosted.map((item) => new Date(item.expiresAt!).getTime()));
  const expiresAtText = Markup.timestamp(new Date(soonest), MarkupTimestampStyles.RELATIVE);
  const downloadUrl = (url: string) => `<${url}?download=true>`;
  const downloadText = (hosted.length === 1) ?
    Markup.url(translate('media.download_it'), downloadUrl(hosted[0].url)) :
    `${translate('media.download_it')} (${hosted.map((item) => Markup.url(item.number.toLocaleString(language), downloadUrl(item.url))).join(', ')})`;
  const warning = [translate('media.expires', {download: downloadText, expires: expiresAtText})];
  if (context instanceof Command.Context && userMaybeHasNitro(context)) {
    warning.push(translate('media.nitro_upload_limits'));
  }
  return `-# **${warning.join(' ')}**`;
}

export async function mediaReplyFiles(
  context: Command.Context | Interaction.InteractionContext,
  entries: Array<RestResponsesRaw.FileResponseItem>,
  options: MediaReplyFilesOptions = {},
) {
  const { message } = await createMediaReplyFilesMessage(context, entries, options);
  return editOrReply(context, message);
}

// several files as a paginator page (a gallery post's next ten), the same message `mediaReplyFiles` would send. the
// paginator adds its buttons and sends it, so no `actions`
export async function createMediaReplyFilesPage(
  context: Command.Context | Interaction.InteractionContext,
  entries: Array<RestResponsesRaw.FileResponseItem>,
  options: Omit<MediaReplyFilesOptions, 'actions'> = {},
): Promise<PageObject> {
  const { isComponentsV2, message } = await createMediaReplyFilesMessage(context, entries, options);
  if (isComponentsV2) {
    return {components: [...message.components.components], files: message.files};
  }
  // the static buttons (like auto-embed's Undo), above the page buttons
  const rows = [...message.components.components];
  return {content: message.content || undefined, embeds: message.embeds, files: message.files, rows};
}

// the same filename twice in one message would have both items show the first file (a post's pages can share a name),
// so later ones get `-2`, `-3` before their extension
function uniqueFilenames(filenames: Array<string>): Array<string> {
  const used = new Set<string>();
  return filenames.map((filename) => {
    let unique = filename;
    const dot = filename.lastIndexOf('.');
    const base = (0 < dot) ? filename.slice(0, dot) : filename;
    const extension = (0 < dot) ? filename.slice(dot) : '';
    for (let i = 2; used.has(unique.toLowerCase()); i++) {
      unique = `${base}-${i}${extension}`;
    }
    used.add(unique.toLowerCase());
    return unique;
  });
}

async function createMediaReplyFilesMessage(
  context: Command.Context | Interaction.InteractionContext,
  entries: Array<RestResponsesRaw.FileResponseItem>,
  options: MediaReplyFilesOptions,
): Promise<{
  isComponentsV2: boolean,
  message: {components: Components, content?: string, embeds?: Array<Embed>, files: Array<RequestTypes.File>},
}> {
  const isFromInteraction = (context instanceof Interaction.InteractionContext);
  const { language, translate } = await getTranslator(context);
  const spoiler = !!options.spoiler || entries.some((entry) => entry.file.has_nsfw);

  // the ones the api sent are attached, uploaded ones (too big, or the user's upload setting) are linked from storage
  const filenames = uniqueFilenames(entries.map((entry) => entry.file.filename_safe));
  const files: Array<RequestTypes.File> = [];
  const media = entries.map((entry, i) => {
    const { file, storage } = entry;
    if (storage) {
      return {mimetype: file.metadata.mimetype, storage, url: storage.urls.cdn};
    }
    files.push({
      contentType: file.metadata.mimetype,
      filename: filenames[i],
      hasSpoiler: spoiler,
      value: (file.value) ? Buffer.from(file.value, 'base64') : Buffer.alloc(0),
    });
    return {mimetype: file.metadata.mimetype, storage: null, url: `attachment://${filenames[i]}`};
  });

  // the first one's size (they're usually all the same), then all of them together
  const { metadata } = entries[0].file;
  let footer = (metadata.width || metadata.height) ? `${metadata.width || 0}x${metadata.height || 0}, ` : '';
  footer += formatMemory(entries.reduce((total, entry) => total + entry.file.metadata.size, 0), 2);
  if (options.took) {
    const took = (context.metadata && context.metadata.started) ? Date.now() - context.metadata.started : options.took;
    if (2000 <= took) {
      const seconds = (took / 1000).toLocaleString(language, {maximumFractionDigits: 1, minimumFractionDigits: 1});
      footer = `${footer}, ${translate('media.took', {seconds})}`;
    }
  }
  footer = joinMediaDetails(options.details, footer, options.hideDetails);
  const invokedBy = (isFromInteraction) ? '' : `-# **${translate('media.invoked_by', {user: `<@${context.userId}>`})}**`;

  // ones too big to attach are hosted on nsb.gg, a temporary one stops loading once it expires
  const expires = createHostedExpiresText(context, {language, translate}, media.map((item, i) => ({
    expiresAt: (item.storage) ? item.storage.expires_at : null,
    number: i + 1,
    url: (item.storage) ? item.storage.urls.cdn : '',
  })));

  const actions = options.actions;
  const components = new Components((actions) ? {
    timeout: actions.timeout,
    onTimeout: async () => {
      if (actions.onTimeout) {
        await actions.onTimeout(async () => {
          components.components = components.components.filter((x) => !actions.rows.includes(x as any));
          for (let x of components.components) {
            if (x instanceof ComponentContainer) {
              x.components = x.components.filter((c) => !actions.rows.includes(c as any));
            }
          }
          // the gallery points at its files with `attachment://`, which discord only resolves against files uploaded
          // with the same edit, not ones it keeps, so they go up again. the legacy displays keep theirs (`editOrReply`)
          const reupload = (components.isV2 && files.length) ? {
            attachments: [],
            files: files.map((file) => ({...file, hasSpoiler: undefined})),
          } : {};
          await editOrReply(context, {components, ...reupload});
        });
      }
    },
  } : {});

  const isEmbeddable = (mimetype: string) => MIMETYPES_IMAGE_EMBEDDABLE.includes(mimetype as Mimetypes) || MIMETYPES_VIDEO_EMBEDDABLE.includes(mimetype as Mimetypes);
  const displaySettings = await getResponseDisplay(context, context.userId);
  if (displaySettings === UserSettingsResponseDisplayTypes.DEFAULT && media.every((x) => isEmbeddable(x.mimetype))) {
    const container = components.createContainer();
    if (options.description) {
      container.addTextDisplay({content: options.description});
      container.addSeparator();
    }
    // the gallery spoilers its items, the files themselves don't need to be
    const mediaGallery = container.createMediaGallery();
    for (let item of media) {
      mediaGallery.addItem({media: {url: item.url}, spoiler});
    }
    if (options.descriptionBelow) {
      container.addTextDisplay({content: options.descriptionBelow});
    }
    if (invokedBy || options.invokerButton || expires || footer) {
      container.addSeparator();
    }
    addInvokerLine(container, invokedBy, options.invokerButton);
    if (expires) {
      container.addTextDisplay({content: expires});
    }
    if (footer) {
      container.addTextDisplay({content: `-# ${footer}`});
    }
    const buttons = [...(options.buttons || [])];
    if (actions) {
      for (let row of actions.rows) {
        container.addActionRow(row);
      }
    } else if (
      options.reupload !== false && context instanceof Command.Context &&
      media.some((item) => item.storage && item.storage.temporary)
    ) {
      // one button for all of the temporary hosted ones (`makeGalleryPermanentUsingNitro`), only like a single file's
      // when it's a prefix command: a slash command already used the invoker's own limit. not with other rows, the
      // click rebuilds the container and they'd lose their callbacks (static `buttons` are kept by the rebuild)
      buttons.unshift(new ComponentButton({
        customId: MessageComponentCustomIds.MAKE_PERMANENT_GALLERY_USING_NITRO,
        label: translate('media.make_permanent'),
      }));
    }
    if (buttons.length) {
      const actionRow = container.createActionRow();
      for (let button of buttons) {
        actionRow.addButton(button);
      }
    }
    return {isComponentsV2: true, message: {components, files: files.map((file) => ({...file, hasSpoiler: undefined}))}};
  }

  for (let button of [...(options.buttons || []), options.invokerButton]) {
    if (button) {
      components.addButton(button);
    }
  }
  if (actions) {
    for (let row of actions.rows) {
      components.addActionRow(row);
    }
  }

  const canEmbed = (
    !spoiler && media.length <= MEDIA_REPLY_FILES_EMBED_MAX &&
    media.every((x) => MIMETYPES_SAFE_EMBED.includes(x.mimetype as Mimetypes) && x.mimetype !== Mimetypes.IMAGE_X_APNG)
  );
  if (canEmbed && (displaySettings === UserSettingsResponseDisplayTypes.DEFAULT || displaySettings === UserSettingsResponseDisplayTypes.LEGACY)) {
    // discord shows embeds with the same url as one, with their images in a grid. the text is all on the first one
    const embedFooter = options.embedFooter;
    const embeds = media.map((item, i) => {
      const embed = (i === 0 && !isFromInteraction) ? createUserEmbed(context.user) : new Embed();
      embed.setUrl(MEDIA_REPLY_FILES_EMBED_URL);
      embed.setImage(item.url);
      if (i === 0) {
        embed.setColor(EmbedColors.DARK_MESSAGE_BACKGROUND);
        const description = [
          options.description,
          (embedFooter) ? undefined : options.descriptionBelow,
          expires,
        ].filter(Boolean).join('\n');
        if (description) {
          embed.setDescription(description);
        }
        const footerText = [(embedFooter) ? embedFooter.text : undefined, footer].filter(Boolean).join(' • ');
        if (footerText) {
          embed.setFooter(footerText, (embedFooter && embedFooter.iconUrl) || undefined);
        }
        if (embedFooter && embedFooter.timestamp) {
          embed.setTimestamp(embedFooter.timestamp);
        }
      }
      return embed;
    });
    return {isComponentsV2: false, message: {components, content: '', embeds, files}};
  }

  const links = media.filter((x) => x.storage).map((x) => `> ${(spoiler) ? Markup.spoiler(x.url) : x.url}`);
  const content = [options.description, options.descriptionBelow, ...links, invokedBy, expires, (footer) ? `-# ${footer}` : ''].filter(Boolean);
  return {isComponentsV2: false, message: {components, content: content.join('\n'), files}};
}


// the invoked by line, with the button beside it when there is one. a section needs text, so a zero width one stands in
// when there's no line (an interaction's reply)
function addInvokerLine(container: ComponentContainer, invokedBy: string, button?: ComponentButton): void {
  if (button) {
    const section = container.createSection();
    section.addTextDisplay({content: invokedBy || '\u200b'});
    section.setAccessoryButton(button);
  } else if (invokedBy) {
    container.addTextDisplay({content: invokedBy});
  }
}


// rows under a media result (like `.eyes`' picker), their callbacks stay on the reply until `timeout`
export interface MediaReplyActions {
  // `strip` edits the reply without the rows, left to the caller since a newer render might own the reply by then
  onTimeout?: (strip: () => Promise<void>) => Promise<void> | void,
  rows: Array<ComponentActionRow>,
  timeout: number,
}

// a slash reply is edited through the command's own interaction token, which discord drops 15 minutes after the command
// was used, so its rows go a bit before that while they still can. worked out as each one is posted
const MEDIA_REPLY_ACTIONS_TOKEN_MARGIN = 30 * 1000;

export function getMediaReplyActionsTimeout(
  context: Command.Context | Interaction.InteractionContext,
  timeout: number,
): number {
  if (context instanceof Interaction.InteractionContext) {
    const left = context.interaction.createdAtUnix + INTERACTION_TIMEOUT - MEDIA_REPLY_ACTIONS_TOKEN_MARGIN - Date.now();
    // 0 is no timeout at all
    return Math.max(1, Math.min(timeout, left));
  }
  return timeout;
}

// what `descriptionBelow` says, as an embed's footer: plain text (footers don't render markdown), a small icon before
// it, and a time discord shows after it in the viewer's timezone
export interface MediaReplyEmbedFooter {
  iconUrl?: string,
  text?: string,
  // unix ms
  timestamp?: number,
}

export interface MediaReplyOptions {
  actions?: MediaReplyActions,
  // buttons answered by the components listener (static custom ids, like auto-embed's Undo), next to the reupload one
  buttons?: Array<ComponentButton>,
  // alt text for the media, `description` is shown as text above it
  altText?: string,
  content?: string,
  // the press (or modal) it's sent through instead of `context`
  context?: ComponentContext | InteractionModalContext,
  description?: string,
  // under the media in components v2 (like a post's site and stats), the other displays add it after `description`
  descriptionBelow?: string,
  // in front of the size/dimensions/took line (a gallery post's page), shown even with `hideDetails`
  details?: string,
  // the embed display shows this in its footer instead of `descriptionBelow`
  embedFooter?: MediaReplyEmbedFooter,
  extension?: string,
  filename?: string,
  framecount?: number,
  height?: number,
  // leaves out the size/dimensions/took line in every display
  hideDetails?: boolean,
  // components v2: beside the invoked by line (auto-embed's Undo), the other displays put it with `buttons`
  invokerButton?: ComponentButton,
  mimetype?: string,
  reuploading?: ReuploadStatuses,
  size: number,
  spoiler?: boolean,
  storage?: null | RestResponsesRaw.FileResponseStorage,
  storageUserId?: string,
  // shown by discord instead of the (sanitized) filename, left out when it's the same as the upload's
  title?: string,
  took?: number,
  // a bouncing webm, discord's player keeps every frame at the first one's size and only a pasted link shows them
  variableFrameSizes?: boolean,
  width?: number,
}

// what `mediaReplyFromOptions` sends: `isComponentsV2` when it's a components v2 layout, `replacesResponse` when it has to
// replace a slash command's components v2 response instead of editing it (the default display's attached audio)
export interface MediaReplyMessage {
  isComponentsV2: boolean,
  message: {
    components?: Components,
    content?: string,
    embed?: Embed,
    file?: RequestTypes.File,
  },
  replacesResponse: boolean,
}

export async function mediaReplyFromOptions(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  value: any,
  options: MediaReplyOptions,
) {
  const { message, replacesResponse } = await createMediaReplyMessage(context, value, options);
  if (replacesResponse) {
    return replaceInteractionResponse(context as Interaction.InteractionContext, message);
  }
  return editOrReply(options.context || context, message);
}

// the message `mediaReplyFromOptions` sends, without sending it (like a paginator's page)
export async function createMediaReplyMessage(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  value: any,
  options: MediaReplyOptions,
): Promise<MediaReplyMessage> {
  // sent through a press (`options.context`) it's a new message without the command's "used /command" header, so it
  // gets the invoker line like a prefixed reply does
  const isFromInteraction = (context instanceof Interaction.InteractionContext) && !options.context;
  const isFromPrefix = (context instanceof Command.Context);
  const { language, translate } = await getTranslator(context);
  if (options.variableFrameSizes) {
    // every way of replying below shows the description
    const notice = `-# ${translate('media.paste_link_for_frame_sizes')}`;
    options = {...options, description: (options.description) ? `${options.description}\n${notice}` : notice};
  }

  // only components v2 can put text under the media, the rest keep it with the description
  const descriptionBelow = options.descriptionBelow;
  const descriptionWithBelow = [options.description, descriptionBelow].filter(Boolean).join('\n') || undefined;

  // a video without a picture (no width or height) is only audio, like an `.m4a` a server called `video/mp4`. discord's
  // media gallery shows nothing for it, so an mp4/mov's is sent as the `.m4a` it really is (discord's audio player)
  const isAudioOnlyVideo = (
    !!options.mimetype && options.mimetype.startsWith('video/') && !options.width && !options.height
  );
  if (isAudioOnlyVideo) {
    switch (options.mimetype) {
      case Mimetypes.VIDEO_M4V:
      case Mimetypes.VIDEO_MP4:
      case Mimetypes.VIDEO_QUICKTIME: {
        options = {
          ...options,
          extension: MimetypesToExtension[Mimetypes.AUDIO_MP4],
          mimetype: Mimetypes.AUDIO_MP4,
          // the original's name would still end in `.mp4`
          title: undefined,
        };
      }; break;
    }
  }

  let filename: string = '';
  if (options.filename) {
    filename = options.filename;
  } else {
    if ((isFromInteraction || isFromPrefix) && context.command) {
      // every space, a string `replace` only did the first (`media iv x` became `media-iv x`)
      filename = context.command.name.replace(/ /g, '-');
    } else {
      filename = 'edited-media';
    }
  }
  filename = `${filename}.${options.extension || 'unknown'}`;
  const title = (options.title && options.title !== filename) ? options.title : undefined;

  let footer = '';
  if (options.width || options.height) {
    footer = `${options.width || 0}x${options.height || 0}, `;
  }
  if (options.framecount && options.framecount !== 1) {
    footer += `${translate('media.frames', {count: options.framecount.toLocaleString(language)})}, `;
  }
  footer += formatMemory(options.size, 2);
  let tookText = '';
  if (options.took) {
    let took = options.took;
    if (context.metadata && context.metadata.started) {
      took = Date.now() - context.metadata.started;
    }
    if (2000 <= took) {
      const seconds = (took / 1000).toLocaleString(language, {maximumFractionDigits: 1, minimumFractionDigits: 1});
      tookText = translate('media.took', {seconds});
      footer = `${footer}, ${tookText}`;
    }
  }
  // the details line, with the page in front of it when it's one of a post's
  footer = joinMediaDetails(options.details, footer, options.hideDetails);
  const showDetails = !!footer;

  let reuploadButton: ComponentButton | null = null;
  if (!options.reuploading && options.storage && options.storage.temporary && context instanceof Command.Context) {
    reuploadButton = new ComponentButton({
      customId: MessageComponentCustomIds.MAKE_PERMANENT_USING_NITRO + '.' + options.storage.id,
      label: translate('media.make_permanent'),
    });
  } else {
    switch (options.reuploading) {
      case ReuploadStatuses.CANCELLED: {
        // do not show button
      }; break;
      case ReuploadStatuses.FAILED: {
        // maybe show error?
      }; break;
      case ReuploadStatuses.FINISHED: {
        // do not show anything
      }; break;
      case ReuploadStatuses.STARTED: {
        reuploadButton = new ComponentButton({
          disabled: true,
          label: translate('media.reuploading'),
        });
      }; break;
    }
  }

  const userId = context.userId;
  const displaySettings = await getResponseDisplay(context, userId, {notsoUserId: options.storageUserId});

  let shouldBeEmbed = MIMETYPES_SAFE_EMBED.includes(options.mimetype as Mimetypes) && !options.spoiler;
  // we used to check if it was an animated webp but its supported now (apparently)
  switch (options.mimetype) {
    case Mimetypes.IMAGE_X_APNG: shouldBeEmbed = false; break; // discord now only uploads the first frame of an apng, so we will just send a file ending in `.apng`
  }

  const actions = options.actions;
  // the components v2 display's attached file, sent again when the rows are stripped
  let componentsFile: RequestTypes.File | undefined;
  const components: Components = new Components((actions) ? {
    timeout: actions.timeout,
    onTimeout: async () => {
      if (!actions.onTimeout) {
        return;
      }
      await actions.onTimeout(async () => {
        // the rows are at the top level, or in the components v2 container
        const isAction = (x: any) => actions.rows.includes(x);
        components.components = components.components.filter((x) => !isAction(x));
        for (let x of components.components) {
          if (x instanceof ComponentContainer) {
            x.components = x.components.filter((c) => !isAction(c));
          }
        }
        // the gallery points at its file with `attachment://`, which discord only resolves against files uploaded with
        // the same edit, not ones it keeps (UNFURLED_MEDIA_ITEM_REFERENCED_ATTACHMENT_NOT_FOUND), so it goes up again
        const reupload = (componentsFile) ? {attachments: [], files: [{...componentsFile}]} : {};
        await editOrReply(options.context || context, {components, ...reupload});
      });
    },
  } : {});

  if (displaySettings === UserSettingsResponseDisplayTypes.DEFAULT) {
    // an audio only video that's still a video type (like a webm) is a file, the gallery would show nothing
    let canBeMedia = !isAudioOnlyVideo && (
      MIMETYPES_IMAGE_EMBEDDABLE.includes(options.mimetype as Mimetypes) ||
      MIMETYPES_VIDEO_EMBEDDABLE.includes(options.mimetype as Mimetypes)
    );
    const isAudio = !!options.mimetype && options.mimetype.startsWith('audio/');
    // uploaded files are always components v2, attached audio keeps discord's own audio player
    let shouldUseComponents = true;
    if (!canBeMedia && !options.storage && isAudio) {
      shouldUseComponents = false;
    }

    if (shouldUseComponents) {
      let file: RequestTypes.File | undefined;

      const container = components.createContainer();
      if (options.content) {
        container.addTextDisplay({content: options.content});
        container.addSeparator();
      }
      if (options.description) {
        container.addTextDisplay({content: options.description});
        container.addSeparator();
      }
      if (canBeMedia) {
        const mediaGallery = container.createMediaGallery();
        if (options.storage) {
          mediaGallery.addItem({description: options.altText, media: {url: options.storage.urls.cdn}, spoiler: options.spoiler});
        } else {
          mediaGallery.addItem({description: options.altText, media: {url: `attachment://${filename}`}, spoiler: options.spoiler});
          file = {contentType: options.mimetype, description: options.altText, filename, title, value};
        }
      } else {
        if (options.storage) {
          container.addTextDisplay({content: options.storage.urls.vanity});
        } else {
          container.createFile({file: {url: `attachment://${filename}`}, spoiler: options.spoiler});
          file = {contentType: options.mimetype, description: options.altText, filename, title, value};
        }
      }
      if (descriptionBelow) {
        container.addTextDisplay({content: descriptionBelow});
      }
      container.addSeparator();
      const invokedBy = (isFromInteraction) ? '' : `-# **${translate('media.invoked_by', {user: `<@${userId}>`})}**`;
      addInvokerLine(container, invokedBy, options.invokerButton);
      if (options.storage && options.storage.expires_at) {
        const expiresAtText = Markup.timestamp(new Date(options.storage.expires_at), MarkupTimestampStyles.RELATIVE);
        const downloadText = Markup.url(translate('media.download_it'), `<${options.storage.urls.cdn}?download=true>`);
        const warning: Array<string> = [
          translate('media.expires', {download: downloadText, expires: expiresAtText}),
        ];
        if ((context instanceof Command.Context || options.reuploading) && userMaybeHasNitro(context)) {
          warning.push(translate('media.nitro_upload_limits'));
        }
        container.addTextDisplay({content: `-# **${warning.join(' ')}**`});
      }
      if (showDetails) {
        container.addTextDisplay({content: `-# ${footer}`});
      }

      if (actions) {
        for (let row of actions.rows) {
          container.addActionRow(row);
        }
      }
      const buttons = [reuploadButton, ...(options.buttons || [])].filter((x): x is ComponentButton => !!x);
      if (buttons.length) {
        const actionRow = container.createActionRow();
        for (let button of buttons) {
          actionRow.addButton(button);
        }
      }

      componentsFile = file;
      return {isComponentsV2: true, message: {components, file}, replacesResponse: false};
    }
  }

  if (reuploadButton) {
    components.addButton(reuploadButton);
  }
  for (let button of [...(options.buttons || []), options.invokerButton]) {
    if (button) {
      components.addButton(button);
    }
  }
  // after the buttons, `addButton` would otherwise look for room in a select menu's row
  if (actions) {
    for (let row of actions.rows) {
      components.addActionRow(row);
    }
  }

  if (
    shouldBeEmbed &&
    (displaySettings === UserSettingsResponseDisplayTypes.DEFAULT || displaySettings === UserSettingsResponseDisplayTypes.LEGACY)
  ) {
    const embed = (isFromInteraction) ? new Embed() : createUserEmbed(context.user);
    embed.setColor(EmbedColors.DARK_MESSAGE_BACKGROUND);
    // the post's site and counts first, then our details, then discord's time after both
    const embedFooter = options.embedFooter;
    const footerText = [
      (embedFooter) ? embedFooter.text : undefined,
      (showDetails) ? footer : undefined,
    ].filter(Boolean).join(' • ');
    if (footerText) {
      embed.setFooter(footerText, (embedFooter && embedFooter.iconUrl) || undefined);
    }
    if (embedFooter && embedFooter.timestamp) {
      embed.setTimestamp(embedFooter.timestamp);
    }

    const embedDescription = (embedFooter) ? options.description : descriptionWithBelow;
    if (embedDescription || (options.storage && options.storage.expires_at)) {
      const description: Array<string> = [];
      if (embedDescription) {
        description.push(embedDescription);
      }
      if (options.storage && options.storage.expires_at) {
        const expiresAtText = Markup.timestamp(new Date(options.storage.expires_at), MarkupTimestampStyles.RELATIVE);
        const downloadText = Markup.url(translate('media.download_it'), `<${options.storage.urls.cdn}?download=true>`);
        const warning: Array<string> = [
          translate('media.expires', {download: downloadText, expires: expiresAtText}),
        ];
        if ((context instanceof Command.Context || options.reuploading) && userMaybeHasNitro(context)) {
          warning.push(translate('media.nitro_upload_limits'));
        }
        description.push(`-# **${warning.join(' ')}**`);
      }
      embed.setDescription(description.join('\n'));
    }

    let file: RequestTypes.File | undefined;
    if (options.storage) {
      embed.setImage(options.storage.urls.cdn);
    } else {
      embed.setImage(`attachment://${filename}`);
      file = {contentType: options.mimetype, description: options.altText, filename, hasSpoiler: options.spoiler, title, value};
    }

    return {isComponentsV2: false, message: {components, content: options.content || '', embed, file}, replacesResponse: false};
  }

  if (options.storage) {
    // the embed has the dimensions/duration/filesize already, we just want to display the took (after the page)
    footer = joinMediaDetails(options.details, tookText, options.hideDetails);

    // `?embed=true` gets nsb.gg's regular embed instead of its components v2 one, since this response is meant to be text.
    // In the same order as components v2: what it's about, the link, who used it, when it expires, then its details
    const vanityUrl = `${options.storage.urls.vanity}?embed=true`;
    const content: Array<string> = [];
    if (descriptionWithBelow) {
      content.push(descriptionWithBelow);
    }
    content.push(`> ${(options.spoiler) ? Markup.spoiler(vanityUrl) : vanityUrl}`);
    if (!isFromInteraction) {
      content.push(`> -# **${translate('media.invoked_by', {user: `<@${userId}>`})}**`);
    }
    if (options.storage.expires_at) {
      const expiresAtText = Markup.timestamp(new Date(options.storage.expires_at), MarkupTimestampStyles.RELATIVE);
      const downloadText = Markup.url(translate('media.download_it'), `<${options.storage.urls.cdn}?download=true>`);
      const warning: Array<string> = [
        translate('media.expires', {download: downloadText, expires: expiresAtText}),
      ];
      if (context instanceof Command.Context && userMaybeHasNitro(context)) {
        warning.push(translate('media.nitro_upload_limits'));
      }
      content.push(`> -# **${warning.join(' ')}**`);
    }
    if (footer) {
      content.push(`> ${footer}`);
    }
    // text above the media information, cut down so the link itself always fits
    if (options.content) {
      const remaining = 2000 - content.join('\n').length - 1;
      if (0 < remaining) {
        content.unshift(options.content.slice(0, remaining));
      }
    }
    return {
      isComponentsV2: false,
      message: {components, content: content.filter(Boolean).join('\n')},
      replacesResponse: false,
    };
  }

  // the default display's audio (attached for discord's player) can't be an edit of a response that's already
  // components v2 (the thinking text), it replaces it instead and loses the "used /command" header with it. only when
  // it really is components v2: a slow direct api call (like tts) is still discord's deferred "thinking", where the
  // followup becomes the response itself and deleting the response afterwards deleted the result
  const replacesResponse = (
    !options.context && context instanceof Interaction.InteractionContext && context.responded &&
    !!context.responseComponentsV2 && displaySettings === UserSettingsResponseDisplayTypes.DEFAULT
  );
  // a post's text (`.embed`) can be any length, it's cut down so the invoker and details lines still fit in 2000
  const invokerLine = (isFromInteraction && !replacesResponse) ? '' : `-# **${translate('media.invoked_by', {user: `<@${userId}>`})}**`;
  const detailsLine = (showDetails) ? `-# ${footer}` : '';
  const fixedLength = [options.content || '', invokerLine, detailsLine].filter(Boolean).join('\n').length;
  let fileDescription = descriptionWithBelow || '';
  if (2000 < fixedLength + fileDescription.length + 1) {
    const remaining = 2000 - fixedLength - 2;
    fileDescription = (0 < remaining) ? `${Array.from(fileDescription).slice(0, remaining).join('').trimEnd()}…` : '';
  }
  const message = {
    content: [
      options.content || '',
      fileDescription,
      invokerLine,
      detailsLine,
    ].filter(Boolean).join('\n').slice(0, 2000),
    file: {contentType: options.mimetype, description: options.altText, filename, hasSpoiler: options.spoiler, title, value},
    // the action rows (like pixel art's sprite buttons) and the reupload button, sent even when there are none like the
    // other displays: an edit that leaves them out keeps the message's old ones (a re-upload kept the Make Permanent
    // button that was just used), and an explicit `undefined` also overrode detritus' `components: []` default for an
    // edited trigger's reply
    components,
  };
  return {isComponentsV2: false, message, replacesResponse};
}


// Snowflakes cannot be larger than 9223372036854775807 (according to the api)
// discord ids are 17-20 digits right now, keep some slack on both ends. parseInt used to accept trailing garbage
// (`123...abc`), signs and hex
// discord refuses ids past a signed 64 bit integer (`NUMBER_TYPE_MAX`), a long number someone typed isn't one
const SNOWFLAKE_MAX = 9223372036854775807n;

export function isSnowflake(value: string): boolean {
  return /^[1-9]\d{15,18}$/.test(value) && BigInt(value) <= SNOWFLAKE_MAX;
}


// a tag directory link, like https://notsobot.com/tags/directory/123 (or /directory/tags/123)
const TAG_DIRECTORY_URL = /\/(?:directory\/tags|tags\/directory)\/(\d{15,21})(?:[/?#]|$)/;

// the tag id from a tag directory link, null if it isn't one
export function parseTagDirectoryUrl(value: string): string | null {
  const match = value.match(TAG_DIRECTORY_URL);
  return (match) ? match[1] : null;
}

// a directory entry shares its tag's id
export function createTagDirectoryUrl(tagId: string): string {
  return `${Endpoints.Domains.STABLE}/tags/directory/${tagId}`;
}

// Where a link to the website was (`bot-invite`), scrambled into letters that don't read as tracking: discord shows a
// link in full in its "leaving discord" prompt. Not a secret, the site unscrambles it in the open.
// The same steps and numbers as `encodeSource` in notsobot.com-web's src/lib/analyticsUrl.ts (its `decodeSource`
// reads these), the two have to change together
const SITE_SOURCE_KEY = [0x5a, 0x13, 0xc7, 0x2e, 0x91, 0x64, 0xb8, 0x3d];
const SITE_SOURCE_SEED = 0x6b;

export function encodeSiteSource(source: string): string {
  // one byte that depends on the whole source, first in the code and mixed into the rest
  let check = SITE_SOURCE_SEED;
  for (let i = 0; i < source.length; i++) {
    check = (check * 33 + source.charCodeAt(i)) & 0xff;
  }
  const bytes = Buffer.alloc(source.length + 1);
  bytes[0] = check;
  for (let i = 0; i < source.length; i++) {
    bytes[i + 1] = source.charCodeAt(i) ^ SITE_SOURCE_KEY[i % SITE_SOURCE_KEY.length] ^ check;
  }
  return bytes.toString('base64url');
}

// A link to a page of the website, shown as its address without the scheme: `notsobot.com/invite`.
// `source` is where the click came from (lowercase letters, digits, `-` and `_`), it goes on the link scrambled as
// `?i=` (the site's analytics read it, and its invite keeps it) without being part of what's shown. The shown text
// can't start with `https://`: discord doesn't make a link out of `[text](url)` when the text is a url itself, the
// whole thing would show as typed
export function createSiteLink(path: string, source?: string): string {
  const url = `${Endpoints.Domains.STABLE}${path}${(source) ? `?i=${encodeSiteSource(source)}` : ''}`;
  return Markup.url(`${new URL(Endpoints.Domains.STABLE).host}${path}`, `<${url}>`);
}


// a slash command (or subcommand, like `tag show`) as a clickable `</tag show:id>`, using the global command ids the
// interaction command client keeps from registering. `/tag show` in a code block when it doesn't have one
export function slashCommandMention(
  context: Command.Context | Interaction.InteractionContext,
  fullName: string,
): string {
  const [ topLevelName ] = fullName.split(' ');
  const commandId = slashCommandId(context, topLevelName);
  return (commandId) ? Markup.commandMention(fullName, commandId) : Markup.codestring(`/${fullName}`);
}

// a top-level slash command's global id (what its mention and the server's command permissions go by), null when the
// interaction command client hasn't registered it
export function slashCommandId(
  context: Command.Context | Interaction.InteractionContext | ComponentContext,
  topLevelName: string,
): string | null {
  const command = (context.interactionCommandClient) ? context.interactionCommandClient.commands.find((x) => {
    return x.type === ApplicationCommandTypes.CHAT_INPUT && x.name === topLevelName;
  }) : undefined;
  return (command && command.ids.get(LOCAL_GUILD_ID)) || null;
}


// the slash command (or subcommand) with a prefixed command's id, prefixed and slash versions of a command share one
export function findSlashCommandFullName(context: Command.Context, commandId: string): string | null {
  const client = context.interactionCommandClient;
  if (!client) {
    return null;
  }
  for (let command of client.commands) {
    if (command.type !== ApplicationCommandTypes.CHAT_INPUT) {
      continue;
    }
    for (let invoker of command.invokers) {
      if (getCommandIdFromInvoker(invoker) === commandId) {
        return invoker.fullName;
      }
    }
  }
  return null;
}


// discord won't give the message content intent to bots that use it for prefix commands, so they stop working on new
// year (a mention keeps working, discord still sends us messages that mention us). until then a prefixed command's reply
// says when they end and how else to run it, once a day per user, and in december counts down to the day
export const PREFIX_COMMANDS_END = Date.UTC(2027, 0, 1);
// for a month after that a prefixed command gets a notice in place of its result (why, and how else to run it), from
// this day on it gets nothing
export const PREFIX_COMMANDS_SILENT = Date.UTC(2027, 1, 1);

export enum PrefixCommandsPhases {
  RUNNING = 'running',
  NOTICE = 'notice',
  SILENT = 'silent',
}

export function getPrefixCommandsPhase(now: number = Date.now()): PrefixCommandsPhases {
  if (now < PREFIX_COMMANDS_END) {
    return PrefixCommandsPhases.RUNNING;
  }
  return (now < PREFIX_COMMANDS_SILENT) ? PrefixCommandsPhases.NOTICE : PrefixCommandsPhases.SILENT;
}

// the day itself, written out in the user's language. not a discord `<t:…:D>` timestamp: that shows midnight utc in
// the reader's timezone, so the whole americas would read "december 31, 2026"
export function formatPrefixCommandsEndDate(language: string, timestamp: number = PREFIX_COMMANDS_END): string {
  try {
    return new Intl.DateTimeFormat(language, {dateStyle: 'long', timeZone: 'UTC'}).format(timestamp);
  } catch(error) {
    return new Intl.DateTimeFormat('en-US', {dateStyle: 'long', timeZone: 'UTC'}).format(timestamp);
  }
}

// how to run a prefixed command without its prefix: its slash command when it has one, and a mention. the mention is
// written out in a codestring (a real mention can't sit inside one), typing "@name" picks the bot from autocomplete
function formatPrefixCommandAlternatives(
  context: Command.Context,
  command: Command.Command,
  translate: Translator['translate'],
): {commands: string, slashName: string | null} {
  const slashName = findSlashCommandFullName(context, getCommandIdFromInvoker(command));
  const botName = (context.client.user) ? context.client.user.username : 'NotSoBot';
  const mention = Markup.codestring(`@${botName} ${command.name}`);
  const commands = (slashName) ? translate('prefix_slash_tip.or', {mention, slash: slashCommandMention(context, slashName)}) : mention;
  return {commands, slashName};
}

// what a prefixed command gets in place of its result between `PREFIX_COMMANDS_END` and `PREFIX_COMMANDS_SILENT`
export async function createPrefixCommandsEndedNotice(context: Command.Context, command: Command.Command): Promise<string> {
  const { language, translate } = await getTranslator(context);
  const { commands } = formatPrefixCommandAlternatives(context, command, translate);
  const date = formatPrefixCommandsEndDate(language, PREFIX_COMMANDS_SILENT);
  return `${translate('prefix_ended.notice', {commands})}\n-# ${translate('prefix_ended.silent_on', {date})}`;
}
const PREFIX_SLASH_TIP_COUNTDOWN_START = Date.UTC(2026, 11, 1);
const PREFIX_SLASH_TIP_EVERY = 24 * 60 * 60 * 1000;
// discord's limits for a components v2 message, the tip is skipped instead of making the reply fail
const COMPONENTS_V2_MAX_COMPONENTS = 40;
const COMPONENTS_V2_MAX_TEXT = 4000;

// user id -> shown, per cluster (someone using us in servers on other clusters can see it once on each)
const prefixSlashTipShown = new Collections.BaseCollection<string, true>({expire: PREFIX_SLASH_TIP_EVERY});
// the tip text displays we added to a components v2 reply, so editing with the same components moves it instead of adding another
const prefixSlashTipDisplays = new WeakSet<object>();

// error and warning replies (`replyError`) don't get the tip, even when an earlier reply of the same run had it
export function skipPrefixSlashTip(context: ComponentContext | Command.Context | Interaction.InteractionContext): void {
  if (context instanceof Command.Context) {
    context.metadata = Object.assign(context.metadata || {}, {skipPrefixSlashTip: true});
  }
}

interface PrefixSlashTip {
  // the media reply's own "slash commands use your nitro upload limits" warning, the tip leaves its nitro part out when
  // the reply already says it
  mediaNitroWarning: string | null,
  text: string,
  textWithoutNitro: string,
}

// decided once per run (the first reply), so every edit of the reply keeps the same line or keeps leaving it out
function getPrefixSlashTip(context: Command.Context): Promise<PrefixSlashTip | null> {
  const metadata = context.metadata = context.metadata || {};
  if (!metadata.prefixSlashTip) {
    metadata.prefixSlashTip = createPrefixSlashTip(context);
  }
  return metadata.prefixSlashTip;
}

async function createPrefixSlashTip(context: Command.Context): Promise<PrefixSlashTip | null> {
  const now = Date.now();
  const { command, prefix } = context;
  // auto-embeds and replies to NotSoAI have no prefix, a mention is how to keep using them, custom commands have no name
  if (PREFIX_COMMANDS_END <= now || !command || !command.name || !prefix) {
    return null;
  }
  if ((context.commandClient as any).prefixes.mention.has(prefix) || prefixSlashTipShown.has(context.userId)) {
    return null;
  }
  prefixSlashTipShown.set(context.userId, true);

  const { language, translate } = await getTranslator(context);
  const { commands, slashName } = formatPrefixCommandAlternatives(context, command, translate);
  let textWithoutNitro: string;
  if (now < PREFIX_SLASH_TIP_COUNTDOWN_START) {
    textWithoutNitro = `-# ${translate('prefix_slash_tip.ending_on', {commands, date: formatPrefixCommandsEndDate(language)})}`;
  } else {
    const time = Markup.timestamp(PREFIX_COMMANDS_END, MarkupTimestampStyles.RELATIVE);
    textWithoutNitro = `-# ${translate('prefix_slash_tip.ending', {commands, time})}`;
  }
  // a slash command's reply can upload up to the user's own limit, a mention's reply only gets the server's
  if (slashName && userMaybeHasNitro(context)) {
    return {
      mediaNitroWarning: translate('media.nitro_upload_limits'),
      text: `${textWithoutNitro} · ${translate('prefix_slash_tip.nitro')}`,
      textWithoutNitro,
    };
  }
  return {mediaNitroWarning: null, text: textWithoutNitro, textWithoutNitro};
}

// the reply's text (content, embeds, components), only to look for a string in it
function replyIncludesText(options: Command.EditOrReply, value: string): boolean {
  const { content, components, embed, embeds } = options;
  const serialized = JSON.stringify({components, content, embed, embeds});
  return serialized.includes(JSON.stringify(value).slice(1, -1));
}

function countComponentsV2(components: Array<any>): {amount: number, text: number} {
  let amount = 0;
  let text = 0;
  for (let component of components) {
    amount++;
    if (typeof(component.content) === 'string') {
      text += component.content.length;
    }
    if (component.accessory) {
      const counted = countComponentsV2([component.accessory]);
      amount += counted.amount;
      text += counted.text;
    }
    if (Array.isArray(component.components)) {
      const counted = countComponentsV2(component.components);
      amount += counted.amount;
      text += counted.text;
    }
  }
  return {amount, text};
}

// the tip goes last: a text display at the end of a components v2 reply, otherwise a line under the content. an edit
// that doesn't set the content leaves the reply's content (and its tip) as it was
async function addPrefixSlashTip(context: Command.Context, options: Command.EditOrReply): Promise<Command.EditOrReply> {
  if (context.metadata && context.metadata.skipPrefixSlashTip) {
    return options;
  }
  // discord refuses any content on voice messages ("Voice messages do not support additional content")
  if (options.flags && (options.flags & MessageFlags.IS_VOICE_MESSAGE) === MessageFlags.IS_VOICE_MESSAGE) {
    return options;
  }
  const prefixSlashTip = await getPrefixSlashTip(context);
  if (!prefixSlashTip) {
    return options;
  }
  const { mediaNitroWarning } = prefixSlashTip;
  const tip = (mediaNitroWarning && replyIncludesText(options, mediaNitroWarning)) ? prefixSlashTip.textWithoutNitro : prefixSlashTip.text;

  const { components } = options;
  if (components instanceof Components && components.isV2) {
    const list = components.components as Array<any>;
    for (let i = list.length - 1; 0 <= i; i--) {
      if (prefixSlashTipDisplays.has(list[i])) {
        list.splice(i, 1);
      }
    }
    const { amount, text } = countComponentsV2(components.toJSON() as Array<any>);
    if (COMPONENTS_V2_MAX_COMPONENTS <= amount || COMPONENTS_V2_MAX_TEXT < text + tip.length) {
      return options;
    }
    components.addTextDisplay({content: tip});
    prefixSlashTipDisplays.add(list[list.length - 1]);
    markPrefixSlashTipShown(context);
    return options;
  }
  // raw components v2 we'd have to rebuild
  if (options.flags && (options.flags & MessageFlags.IS_COMPONENTS_V2) === MessageFlags.IS_COMPONENTS_V2) {
    return options;
  }
  if (typeof(options.content) === 'string') {
    if (2000 < options.content.length + tip.length + 1) {
      return options;
    }
    markPrefixSlashTipShown(context);
    return {...options, content: (options.content) ? `${options.content}\n${tip}` : tip};
  }
  if (context.response && !context.response.deleted) {
    return options;
  }
  markPrefixSlashTipShown(context);
  return {...options, content: tip};
}

// Select Media's `-# Used your selected media · clears in 3 minutes` on the replies of a run whose media came from it
// (`markSelectedMediaUsed`), placed like the prefix tip. an edit that doesn't set the content keeps the line it has
const selectedMediaLineDisplays = new WeakSet<object>();

async function addSelectedMediaUsedLine<T extends Command.EditOrReply | Structures.InteractionEditOrRespond>(
  context: Command.Context | Interaction.InteractionContext,
  options: T,
): Promise<T> {
  if (!context.metadata || !context.metadata.selectedMediaUsed) {
    return options;
  }
  // discord refuses any content on voice messages ("Voice messages do not support additional content")
  if (options.flags && (options.flags & MessageFlags.IS_VOICE_MESSAGE) === MessageFlags.IS_VOICE_MESSAGE) {
    return options;
  }
  const line = getSelectedMediaUsedLine(context, await getTranslator(context));
  if (!line) {
    return options;
  }
  const markShown = () => {
    context.metadata = Object.assign(context.metadata || {}, {selectedMediaLineShown: true});
  };

  const { components } = options;
  if (components instanceof Components && components.isV2) {
    const list = components.components as Array<any>;
    if (list.some((component) => selectedMediaLineDisplays.has(component))) {
      return options;
    }
    const { amount, text } = countComponentsV2(components.toJSON() as Array<any>);
    if (COMPONENTS_V2_MAX_COMPONENTS <= amount || COMPONENTS_V2_MAX_TEXT < text + line.length) {
      return options;
    }
    components.addTextDisplay({content: line});
    selectedMediaLineDisplays.add(list[list.length - 1]);
    markShown();
    return options;
  }
  // raw components v2 we'd have to rebuild
  if (options.flags && (options.flags & MessageFlags.IS_COMPONENTS_V2) === MessageFlags.IS_COMPONENTS_V2) {
    return options;
  }
  if (typeof(options.content) === 'string') {
    if (options.content.includes(line) || 2000 < options.content.length + line.length + 1) {
      return options;
    }
    markShown();
    return {...options, content: (options.content) ? `${options.content}\n${line}` : line};
  }
  if (context.metadata.selectedMediaLineShown) {
    return options;
  }
  markShown();
  return {...options, content: line};
}


// a reply of this run went out with the tip on it (it can be left off: no room, an error reply), recorded with the
// run's usage so who saw it can be compared with who moved to slash commands or mentions
function markPrefixSlashTipShown(context: Command.Context): void {
  context.metadata = Object.assign(context.metadata || {}, {prefixSlashTipShown: true});
}


// when this process started, as unix ms. `process.uptime()` so a `.refresh` (a module reload) keeps the cache's cutoff
const PROCESS_STARTED_AT = Date.now() - Math.round(process.uptime() * 1000);

// the context channel's cached messages, newest first by id. `context.messages` is the whole shard's cache (6 hours of
// every channel), the cache keeps an index per channel so this only goes through the ones in this channel.
// that index is in insertion order, not chat order: an edit, a pin or the bot editing its own old message
// (`MESSAGE_UPDATE`, `rest.editMessage`) inserts an old message at the end, where reversing it would make it the newest
// in the channel. so they're sorted by id, and anything posted before this process started is left out: only those
// stragglers can be that old (`rest.fetchMessages` never caches), and the media searches fetch history after the cache
export function getRecentCachedChannelMessages(
  context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
): Array<Structures.Message> {
  if (!context.channelId) {
    return [];
  }
  const messages: Array<Structures.Message> = [];
  for (const [ , message ] of context.client.messages.getChannelMessages(context.channelId)) {
    if (PROCESS_STARTED_AT <= Snowflake.timestamp(message.id)) {
      messages.push(message);
    }
  }
  return messages.sort((a, b) => {
    const x = BigInt(a.id), y = BigInt(b.id);
    return (x < y) ? 1 : (x > y) ? -1 : 0;
  });
}


// only our own links when going through chat, not any site's /tags/directory/<id>
const TAG_DIRECTORY_URLS_IN_TEXT = /notsobot\.com\/(?:directory\/tags|tags\/directory)\/(\d{15,21})(?=[/?#>)\s]|$)/g;

// tag directory ids linked in the channel's cached messages (content and embeds), newest first and without
// duplicates. only the cache, it never fetches messages
export function findCachedTagDirectoryIds(
  context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
  limit: number,
): Array<string> {
  const beforeId = (context instanceof Command.Context) ? BigInt(context.messageId) : null;
  const messages = getRecentCachedChannelMessages(context).filter((message) => {
    if (message.interaction && message.hasFlagEphemeral) {
      return message.interaction.user.id === context.userId;
    }
    if (beforeId) {
      return BigInt(message.id) <= beforeId;
    }
    return true;
  });

  const ids = new Set<string>();
  for (const message of messages) {
    const texts = [message.content];
    for (const [ , embed ] of message.embeds) {
      texts.push(embed.url || '', embed.description || '');
    }
    for (const text of texts) {
      for (const match of text.matchAll(TAG_DIRECTORY_URLS_IN_TEXT)) {
        ids.add(match[1]);
        if (limit <= ids.size) {
          return Array.from(ids);
        }
      }
    }
  }
  return Array.from(ids);
}


export function joinArrayWithNouns(values: Array<string>): string {
  if (values.length === 1) {
    return values.pop()!;
  } else if (values.length === 2) {
    return values.join(' and ');
  } else {
    return [
      ...values.slice(0, -2),
      values.slice(-2).join(' and '),
    ].join(', ');
  }
}


export function languageCodeToText(code: string): string {
  if (code in GoogleLocalesText) {
    return (GoogleLocalesText as any)[code];
  }
  if (code in LanguageCodesText) {
    return (LanguageCodesText as any)[code];
  }
  return code;
}


export function padCodeBlockFromColumns(
  strings: Array<Array<string>>,
  options: {
    join?: string,
    padding?: string,
    padFunc?: (targetLength: number, padString?: string) => string,
  } = {},
): Array<string> {
  const padding = (options.padding === undefined) ? ' ' : options.padding;
  const padFunc = (options.padFunc === undefined) ? String.prototype.padStart : options.padFunc;
  const join = (options.join === undefined) ? ' ' : options.join;

  const columns: Array<Array<string>> = [];
  const largestColumn = strings.reduce((x: number, column: Array<string>) => Math.max(x, column.length), 0);
  for (const column of strings) {
    const formatted: Array<string> = [];
    let max = 0;
    for (const row of column) {
      max = Math.max(max, row.length);
    }
    for (const row of column) {
      formatted.push(padFunc.call(row, max, padding));
    }
    columns.push(formatted);
  }

  const rows: Array<string> = [];
  for (let i = 0; i < largestColumn; i++) {
    const row: Array<string> = [];
    for (const column of columns) {
      if (i in column) {
        row.push(column[i]);
      }
    }
    rows.push(row.join(join));
  }
  return rows;
}


export function padCodeBlockFromRows(
  strings: Array<Array<string>>,
  options: {
    join?: string,
    padding?: string,
    padFunc?: (targetLength: number, padString?: string) => string,
  } = {},
): Array<string> {
  const padding = (options.padding === undefined) ? ' ' : options.padding;
  const padFunc = (options.padFunc === undefined) ? String.prototype.padStart : options.padFunc;
  const join = (options.join === undefined) ? ' ' : options.join;

  const columns: Array<Array<string>> = [];
  const columnsAmount = strings.reduce((x, row) => Math.max(x, row.length), 0);

  for (let i = 0; i < columnsAmount; i++) {
    const column: Array<string> = [];

    let max = 0;
    for (const row of strings) {
      if (i in row) {
        max = Math.max(max, row[i].length);
      }
    }
    for (const row of strings) {
      if (i in row) {
        column.push(padFunc.call(row[i], max, padding));
      }
    }
    columns.push(column);
  }

  const rows: Array<string> = [];
  for (let i = 0; i < strings.length; i++) {
    const row: Array<string> = [];
    for (const column of columns) {
      if (i in column) {
        row.push(column[i]);
      }
    }
    rows.push(row.join(join));
  }
  return rows;
}


export function parseContentDisposition(value: string): {disposition: string, filename: string} {
  let disposition = ''
  let filename = '';

  const parts = value.split(';');
  disposition = parts.shift()!.toLowerCase();
  for (let part of parts) {
    part = part.trim();
    if (part.startsWith('%20')) {
      part = decodeURIComponent(part).trim();
    }
    if (part.toLowerCase().startsWith('filename=')) {
      filename = part.slice(9);
      if (filename.startsWith('"') && filename.endsWith('"')) {
        filename = filename.slice(1, -1);
      }
      break;
    }
  }

  return {disposition, filename};
}


export function parseFilenameFromUrl(value: string, maxLength: number = 64): string {
  return (
      value.split('?').shift()!.split('#').shift()!.split('/').pop()! ||
      (value.split('//')[1] || '').split('/').shift()! ||
      'some-random-file'
  ).slice(0, maxLength);
}


export function permissionsToObject(permissions: bigint | number): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (let check of Object.values(Permissions)) {
    if (check === Permissions.NONE) {
      continue;
    }
    result[String(check)] = PermissionTools.checkPermissions(permissions, check);
  }
  return result;
}


export function replaceToken(context: Command.Context | Interaction.InteractionContext, text: string): string {
  return text.replace(new RegExp(context.client.token, 'g'), generateFakeToken(context.client.userId));
}


export function splitTextByAmount(text: string, amount: number, character = '\n'): Array<string> {
  const parts: Array<string> = [];

  if (character) {
    const split = text.split(character);
    if (split.length === 1) {
      return split;
    }
    while (split.length) {
      let newText: string = '';
      while (newText.length < amount && split.length) {
        let part = split.shift()!;
        if (part) {
          if (amount < newText.length + part.length + 2) {
            if (newText) {
              split.unshift(part);
              break;
            }
            // a single part bigger than the amount would never fit, it used to be put back forever, so hard split it
            const size = Math.max(amount - 1, 1);
            split.unshift(part.slice(size));
            part = part.slice(0, size);
          }
          newText += part + '\n';
        }
      }
      parts.push(newText);
    }
  } else {
    while (text.length) {
      parts.push(text.slice(0, amount));
      text = text.slice(amount);
    }
  }
  return parts;
}


export function splitTextToDiscordHandle(text: string): [string, string | null] {
  if (text.startsWith('@')) {
    text = text.slice(1);
  }
  const parts = text.split('#');
  const username = (parts.shift() as string).slice(0, 32).toLowerCase();
  let discriminator: null | string = null;
  if (parts.length) {
    discriminator = (parts.shift() as string).padStart(4, '0');
  }
  return [username, discriminator];
}


const TEXT_TO_BOOLEAN_TRUE = ['true', '+', 'y', 'yes'];
const TEXT_TO_BOOLEAN_FALSE = ['false', '-', 'n', 'no'];

export function textToBoolean(value: string, defaultValue: boolean = false): boolean {
  value = value.toLowerCase();
  if (TEXT_TO_BOOLEAN_TRUE.includes(value)) {
    return true;
  } else if (TEXT_TO_BOOLEAN_FALSE.includes(value)) {
    return false;
  }
  return defaultValue;
}


export function timezoneCodeToText(timezone: string): string {
  if (timezone in TimezonesToText) {
    return (TimezonesToText as any)[timezone];
  }
  return timezone;
}


// `+9`, `9`, `utc+9`, `gmt+09:00` and `+0900` all become `utc+9` (and `-3:30` becomes `utc-3:30`)
function timezoneOffsetTerm(term: string): string | null {
  const match = term.match(/^(?:utc|gmt)?([+-])?(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) {
    return null;
  }
  const hours = parseInt(match[2]);
  const minutes = (match[3]) ? parseInt(match[3]) : 0;
  if (14 < hours || 60 <= minutes) {
    return null;
  }
  const sign = (match[1] === '-' && (hours || minutes)) ? '-' : '+';
  return `utc${sign}${hours}` + ((minutes) ? `:${String(minutes).padStart(2, '0')}` : '');
}

function timezoneOffsetToTerm(offset: number): string {
  const minutes = Math.abs(offset);
  return timezoneOffsetTerm(`${(offset < 0) ? '-' : '+'}${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`) as string;
}

// sorted west to east by the `(GMT±HH:MM)` offset each label shows, then by name
// (search results with the same score keep this order)
export const TimezoneChoicesSortedByOffset: Array<{name: string, value: string}> = Object.entries(TimezonesToText).filter((x) => x[1]).map(([timezone, name]) => {
  const match = name.match(/^\(GMT([+-])(\d{2}):(\d{2})\)/);
  const offset = (match) ? (parseInt(match[2]) * 60 + parseInt(match[3])) * ((match[1] === '-') ? -1 : 1) : 0;
  return {name, offset, value: timezone};
}).sort((x, y) => {
  return (x.offset - y.offset) || x.name.localeCompare(y.name);
}).map(({name, value}) => {
  return {name, value};
});

const timezoneSearch = new MiniSearch<{id: string, name: string, aliases: string}>({
  fields: ['id', 'name', 'aliases'],
  storeFields: ['name'],
  // keep `+`, `-` and `:` so offsets survive, `America/Los_Angeles` still splits into words
  tokenize: (text) => text.split(/[\s()\/_,]+/).filter(Boolean),
  processTerm: (term) => {
    term = term.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    return timezoneOffsetTerm(term) || term || null;
  },
  searchOptions: {
    boost: {name: 2},
    // offsets and abbreviations have to match exactly, `est` shouldn't bring up `cst` and `+1` shouldn't bring up `+10`
    // (and a plain `utc` would prefix match every zone's offset alias)
    fuzzy: (term) => (5 <= term.length && !/^utc[+-]/.test(term)) ? 0.2 : false,
    prefix: (term) => term !== 'utc' && !/^utc[+-]\d/.test(term),
    combineWith: 'AND',
    // `term` is the indexed word that matched, so typing `pac` already ranks Pacific Time first
    boostDocument: (id, term) => ((TimezoneSearchPreferences as any)[term] === id) ? 10 : 1,
  },
});
timezoneSearch.addAll(TimezoneChoicesSortedByOffset.map(({name, value}) => {
  // also match the summer offset and abbreviations (`utc-4` and `edt` find New York), checked over the coming year
  // so zones that stop changing clocks (vancouver from 2026-11) don't keep their old offset
  const aliases = new Set<string>((TimezonesToAliases as any)[value] || []);
  for (let months of [0, 3, 6, 9]) {
    const date = moment.tz(Date.now(), value).add(months, 'months');
    aliases.add(timezoneOffsetToTerm(date.utcOffset()));
    const abbreviation = date.zoneAbbr();
    if (/^[a-z]+$/i.test(abbreviation)) {
      aliases.add(abbreviation);
    }
  }
  return {id: value, name, aliases: Array.from(aliases).join(' ')};
}));

// every word typed has to match, so `new zealand` finds nothing instead of New York
export function searchTimezones(query: string): Array<{name: string, value: string}> {
  return timezoneSearch.search(query).map((result) => {
    return {name: result.name, value: result.id};
  });
}


export function traverseJSON(data: any, path: string): any {
  if (!path || typeof(path) !== 'string') {
    return data;
  }

  const segments = traverseJSONParsePath(path);

  let current = data;
  try {
    for (const segment of segments) {
      current = current[segment];
    }
  } catch(error) {
    return undefined;
  }

  return current;
}


export function traverseJSONParsePath(path: string): Array<string> {
  const segments = [];
  let current = '';
  let i = 0;

  while (i < path.length) {
    const character = path[i];
    if (character === '.') {
      // first key is done being read from `keyone.keytwo`.
      if (current) {
        segments.push(current);
        current = '';
      }
      i++;
    } else if (character === '[') {
      // read characters in brackets, `[0]`, `[asd]`, `["asd.asd"]`, `['123']`
      if (current) {
        segments.push(current);
        current = '';
      }
      i++;

      let bracketContent = '';
      let quoteCharacter = null;
      if (path[i] === '"' || path[i] === '\'') {
        quoteCharacter = path[i];
        i++;

        // read characters in the brackets that are surrounded by quotes
        // ["asd.asd"], ['123']
        while (i < path.length && path[i] !== quoteCharacter) {
          if (path[i] === '\\' && i + 1 < path.length) {
            i++;
            bracketContent += path[i];
          } else {
            bracketContent += path[i];
          }
          i++;
        }
        i++;
      } else {
        // read the characters in the brackets, e.g. `[0]` or `[asd]`
        while (i < path.length && path[i] !== ']') {
          bracketContent += path[i];
          i++;
        }
      }

      segments.push(bracketContent);
      i++;
    } else {
      // read it as a normal key, e.g. `somekeyvalue`
      current += character;
      i++;
    }
  }
  if (current) {
    segments.push(current);
  }
  return segments;
}


export function toCodePoint(unicodeSurrogates: string, separator: string = '-'): string {
  const r: Array<string> = [];
  let c: number = 0;
  let p: number = 0;
  let i: number = 0;

  while (i < unicodeSurrogates.length) {
    c = unicodeSurrogates.charCodeAt(i++);
    if (p) {
      r.push((0x10000 + ((p - 0xD800) << 10) + (c - 0xDC00)).toString(16));
      p = 0;
    } else if (0xD800 <= c && c <= 0xDBFF) {
      p = c;
    } else {
      r.push(c.toString(16));
    }
  }
  return r.join(separator);
}


const U200D = String.fromCharCode(0x200D);
const UFE0F_REGEX = /\uFE0F/g;

export function toCodePointForTwemoji(unicodeSurrogates: string): string {
  // emojis like 2639-fe0f.svg must be converted to 2639.svg
  if (unicodeSurrogates.indexOf(U200D) < 0) {
    unicodeSurrogates = unicodeSurrogates.replace(UFE0F_REGEX, '');
  }
  return toCodePoint(unicodeSurrogates);
}


export function toTitleCase(value: string): string {
  return value.replace(/_/g, ' ').split(' ').map((word) => {
    return word.charAt(0).toUpperCase() + word.substr(1).toLowerCase();
  }).join(' ');
}


export function userMaybeHasNitro(context: Command.Context | Interaction.InteractionContext | ComponentContext): boolean {
  if (context instanceof Interaction.InteractionContext) {
    const { maxAttachmentSize } = context;
    if (maxAttachmentSize === MAX_ATTACHMENT_SIZE_PREMIUM) {
      // they have 500mb limit, they have full nitro
      return true;
    }

    if (maxAttachmentSize === PremiumUserLimits[PremiumUserTypes.TIER_1].attachment) {
      // if the max attachment size is 50mb and it doesn't match guild's boost, they probably have nitro level 1
      const { guild } = context;
      if (!guild || guild.maxAttachmentSize !== maxAttachmentSize) {
        return true;
      }
    }
  }

  const { user } = context;
  if (user.avatar && user.avatar.startsWith('a_')) {
    return true;
  }
  if (user.displayNameStyles) {
    return true;
  }

  const { member } = context;
  if (member) {
    if (member.avatar || member.banner || member.avatarDecorationData || member.collectibles || member.displayNameStyles) {
      return true;
    }
    if (member.premiumSinceUnix) {
      // user boosted the server, probably has nitro
      return true;
    }
  }

  return false;
}


export function bigIntGenerateBetween(value1: bigint, value2: bigint): bigint {
  const lowBigInt = bigIntMin(value1, value2);
  const highBigInt = bigIntMax(value1, value2);

  const difference = highBigInt - lowBigInt + 1n;
  const differenceLength = difference.toString().length;
  let multiplier = '';
  while (multiplier.length < differenceLength) {
    // `Math.random().toString()` can be in exponent form (`1e-7`) or just `0`, so build the digits one at a time
    multiplier += String(Math.floor(Math.random() * 10));
  }
  multiplier = multiplier.slice(0, differenceLength);
  const divisor = '1' + '0'.repeat(differenceLength);

  const randomDifference = (difference * BigInt(multiplier)) / BigInt(divisor);
  return lowBigInt + randomDifference;
}


export function bigIntMax(...args: Array<bigint>): bigint {
  let value = args[0];
  for (let x of args) {
    if (value < x) {
      value = x;
    }
  }
  return value;
}


export function bigIntMin(...args: Array<bigint>): bigint {
  let value = args[0];
  for (let x of args) {
    if (x < value) {
      value = x;
    }
  }
  return value;
}


export function chunkArray<T>(
  array: Array<T>,
  amount: number,
): Array<Array<T>> {
  const pages: Array<Array<T>> = [];
  for (let i = 0; i < array.length; i += amount) {
    const page: Array<T> = [];
    for (let disabled of array.slice(i, i + amount)) {
      page.push(disabled);
    }
    if (page.length) {
      pages.push(page);
    }
  }
  return pages;
}


export const MAX_BIGINT_DECIMAL_PLACES = 10;

export function convertToBigIntFloats(...args: Array<string>): [Array<bigint>, number] {
  const getDecimalPlaces = (str: string): number => {
    const decimalIndex = str.indexOf('.');
    return decimalIndex === -1 ? 0 : Math.min(str.length - decimalIndex - 1, MAX_BIGINT_DECIMAL_PLACES);
  };

  const stringToBigInt = (str: string, decimalPlaces: number): bigint => {
    const [integerPart = '0', fractionalPart = ''] = str.split('.');
    const paddedFractional = (fractionalPart + '0'.repeat(decimalPlaces)).slice(0, decimalPlaces);
    const combined = integerPart + paddedFractional;
    return BigInt(combined);
  };

  const maxDecimalPlaces = Math.max(...args.map(getDecimalPlaces));
  const hasDecimals = 0 < maxDecimalPlaces;
  const values = args.map((value) => {
    if (hasDecimals) {
      return stringToBigInt(value, maxDecimalPlaces);
    } else {
      return BigInt(value);
    }
  }) as Array<bigint>;
  return [values, maxDecimalPlaces];
}


export function randomFromArray<T>(
  array: Array<T>,
): T {
  return array[Math.floor(Math.random() * array.length)];
}


export function randomFromIterator<T>(
  size: number,
  iterator: IterableIterator<T>,
): T {
  const choice = Math.floor(Math.random() * size);
  let i = 0;
  for (let value of iterator) {
    if (i++ === choice) {
      return value;
    }
    if (i === size) {
      return value;
    }
  }
  return iterator.next().value;
}


export function shuffleArray<T>(
  array: Array<T>,
): Array<T> {
  for (let i = array.length - 1; 0 < i; i--) {
    let x = Math.floor(Math.random() * (i + 1));
    const current = array[i];
    array[i] = array[x];
    array[x] = current;
  }
  return array;
}


export function splitArray<T>(
  array: Array<T>,
  amount: number,
): Array<Array<T>> {
  const pages: Array<Array<T>> = [];

  const chunkAmount = Math.max(Math.round(array.length / amount), 1);
  for (let i = 0; i < amount; i++) {
    const position = i * chunkAmount;
    pages.push(array.slice(position, position + chunkAmount));
  }
  return pages;
}


// split string based on the splitter, but ignore splitters that start with `\`
export function splitString(
  value: string,
  splitter: string = '|',
): Array<string> {
  const splits: Array<string> = [];

  if (value.length) {
    let position = 0;
    let argStart = position;
    while (position !== value.length) {
      let nextSplitter = value.indexOf(splitter, position);
      if (nextSplitter === -1) {
        position = value.length;
        splits.push(value.slice(argStart, position));
      } else {
        position = nextSplitter + 1;
        if (value[nextSplitter - 1] !== '\\') {
          splits.push(value.slice(argStart, nextSplitter));
          argStart = position;
        } else if (position === value.length) {
          splits.push(value.slice(argStart, position));
        }
      }
    }
  } else {
    splits.push(value);
  }

  return splits;
}


export function stringOccurances(
  search: string,
  value: string,
): number {
  // an empty search would match at every position forever
  if (!search) {
    return 0;
  }
  let i = 0;
  let position = value.indexOf(search);
  while (position !== -1) {
    i++;
    position = value.indexOf(search, position + search.length);
  }
  return i;
}


export function validateUrl(value: string): boolean {
  return /^(?:(?:(?:https?):)?\/\/)(?:\S+(?::\S*)?@)?(?:(?!(?:10|127)(?:\.\d{1,3}){3})(?!(?:169\.254|192\.168)(?:\.\d{1,3}){2})(?!172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2})(?:[1-9]\d?|1\d\d|2[01]\d|22[0-3])(?:\.(?:1?\d{1,2}|2[0-4]\d|25[0-5])){2}(?:\.(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-4]))|(?:(?:[a-z\u00a1-\uffff0-9]-*)*[a-z\u00a1-\uffff0-9]+)(?:\.(?:[a-z\u00a1-\uffff0-9]-*)*[a-z\u00a1-\uffff0-9]+)*(?:\.(?:[a-z\u00a1-\uffff]{2,})))(?::\d{2,5})?(?:[/?#]\S*)?$/i.test(value);
}
