import { URL } from 'url';

import { Command, Interaction } from 'detritus-client';
import { MarkupTimestampStyles } from 'detritus-client/lib/constants';
import { ComponentContext, Components, InteractionModalContext, Markup } from 'detritus-client/lib/utils';
import { Response } from 'detritus-rest';

import { ApiErrorBody, CONTENT_BLOCKED_API_ERRORS, JobError, getApiError, getApiErrorTranslationKey, isApiDownError, isConnectionDropError, isDiscordEdgeRatelimitError, readErrorBody } from '../api/errors';
import { ApiErrorCodes, CodeLanguagesToName, DiscordSkuIds, EmbedColors, PermissionsText, StatusEmojis } from '../constants';
import { UpsellFeatures, recordUpsell } from '../usageevents';
import { SelectedMediaKindError } from '../utils/errors';
import { createSelectedMediaClearComponents, selectedMediaErrorComponents } from '../utils/selectedmedia';
import { isTagError } from '../utils/tags/exceptions';
import {
  DisplayPayload,
  I18n,
  displayReply,
  formatMemory,
  getPremiumSkuFromTier,
  getPremiumSkuName,
  getPremiumUpsellSku,
  isNoUpsellCommand,
  linkPremiumSkuName,
  skipPrefixSlashTip,
  toTitleCase,
} from '../utils';


// shared error formatting for prefixed and interaction commands, so both show the same messages
// every error is built as an `ErrorPayload` first, then rendered with `displayReply` like every other response
// (components v2 container, embed, or plain text, with the invoker and too long errors uploaded as a file)

const ERROR_FILENAME = 'error.txt';
// discord takes up to 4000, but walls of text (like a full ffmpeg log) are easier to read as a file
const ERROR_MAX_INLINE_LENGTH = 1000;
const TAG_ERROR_FILENAME = 'tag-error.txt';
const TAG_ERROR_MAX_INLINE_LINES = 25;
const TAG_ERROR_MAX_NAME_LENGTH = 64;

export type ErrorContext = Command.Context | Interaction.InteractionContext;

export interface ErrorField {
  name: string,
  value: string,
}

// the tier that lifts what the error hit, with a line on what it gets them. its name becomes a link to its store page,
// in that line or in the error itself when there isn't one
export interface ErrorUpsell {
  // what it's offered for, its impressions are counted by it (`recordUpsell`)
  feature: UpsellFeatures,
  skuId: DiscordSkuIds,
  text?: string,
}

export interface ErrorPayload {
  color?: number,
  // buttons under it (Select Media's Clear on its wrong-kind error)
  components?: Components,
  description: string,
  fields?: Array<ErrorField>,
  files?: DisplayPayload['files'],
  footer?: string,
  note?: string,
  title?: string,
  uploadFilename?: string,
  upsell?: ErrorUpsell | null,
}

export interface ErrorReplyOptions {
  // nobody by default
  allowedMentions?: Command.EditOrReply['allowedMentions'],
  ephemeral?: boolean,
  // a button press (or its modal) whose response the error goes on, like NotSoAI continuing from one of its buttons
  replyTo?: ComponentContext | InteractionModalContext,
}


export function warning(content: string): string {
  return `${StatusEmojis.WARNING} ${content}`;
}


export function formatPermissions(failed: Array<bigint>, translator: I18n.Translator): string {
  const { label, translate } = translator;
  return failed.map((permission) => {
    const key = String(permission);
    if (key in PermissionsText) {
      return Markup.codestring(label('permissions', PermissionsText[key]));
    }
    return Markup.codestring(`(${translate('common.unknown_value', {value: key})})`);
  }).join(', ');
}


function jsonField(value: unknown): string {
  return ['```json', JSON.stringify(value), '```'].join('\n');
}


// the payload's description with its upsell, the tier's name a link to its store page. everything showing an error
// formats it here, so this counts the upsell as shown
export function formatErrorDescription(context: ErrorContext, payload: ErrorPayload): string {
  const { upsell } = payload;
  if (!upsell) {
    return payload.description;
  }
  recordUpsell(context, upsell.feature);
  // the line goes in the description, not the note: embeds show the note in their footer, where links don't work
  return (upsell.text) ?
    `${payload.description}\n-# ${linkPremiumSkuName(context, upsell.text, upsell.skuId)}` :
    linkPremiumSkuName(context, payload.description, upsell.skuId);
}


export async function replyError(
  context: ErrorContext,
  payload: ErrorPayload,
  options: ErrorReplyOptions = {},
): Promise<any> {
  skipPrefixSlashTip(context);
  const { translate } = await I18n.getTranslator(context);
  const description = formatErrorDescription(context, payload);
  return displayReply(context, {
    allowedMentions: options.allowedMentions,
    color: (payload.color !== undefined) ? payload.color : EmbedColors.ERROR,
    components: payload.components,
    description,
    ephemeral: options.ephemeral,
    fields: payload.fields,
    files: payload.files,
    footer: payload.footer,
    note: payload.note,
    title: payload.title,
  }, {
    maxInlineLength: ERROR_MAX_INLINE_LENGTH,
    replyTo: options.replyTo,
    uploadDescription: translate('errors.uploaded'),
    uploadFilename: payload.uploadFilename || ERROR_FILENAME,
  });
}


export function replyWarning(context: ErrorContext, content: string, options?: ErrorReplyOptions) {
  return replyError(context, {description: warning(content)}, options);
}


// sizes from the api are raw bytes, show them like '8 MB' or '7.5 MB'
function formatBytes(bytes: number): string {
  return formatMemory(bytes, 2).replace(/\.?0+(?= )/, '');
}


// a job timeout whose job got less than the command's limit (`seconds` is what rq gave it), or stopped well before it.
// only rq's own timeouts say how long it ran, a render stopping itself (mediascript's ffmpeg) explains why in its message
function isEarlyJobTimeout(apiError: ApiErrorBody): boolean {
  const { max_seconds: maxSeconds, ran_seconds: ranSeconds, seconds } = apiError;
  if (typeof(maxSeconds) !== 'number' || typeof(ranSeconds) !== 'number') {
    return true;
  }
  if (typeof(seconds) === 'number' && seconds < maxSeconds) {
    return true;
  }
  return ranSeconds < maxSeconds - 2;
}


// limits that say how many with `limit`, and which one was hit with `scope` ('' for codes with only one, voice clones
// only say whether they're a server's). a scope not in here keeps the plain translation with the api's message as details
const LIMIT_API_ERROR_SCOPES: Partial<Record<ApiErrorCodes, ReadonlyArray<string>>> = {
  [ApiErrorCodes.MAX_APPLICATIONS]: [''],
  [ApiErrorCodes.MAX_CUSTOM_COMMANDS]: [''],
  [ApiErrorCodes.MAX_GUILD_LOGGERS]: ['', 'type'],
  [ApiErrorCodes.MAX_GUILD_PREFIXES]: [''],
  [ApiErrorCodes.MAX_GUILD_REPORTS]: [''],
  [ApiErrorCodes.MAX_GUILD_REPORT_MESSAGES]: ['hour'],
  [ApiErrorCodes.MAX_GUILD_RULES]: [''],
  [ApiErrorCodes.MAX_REMINDERS]: ['global', 'server', 'timeframe', 'timeframe_server'],
  [ApiErrorCodes.MAX_REPORTS]: ['hour', 'day'],
  [ApiErrorCodes.MAX_REPORT_MESSAGES]: ['hour'],
  [ApiErrorCodes.MAX_TAGS]: ['user', 'user_server', 'server'],
  // their `type` (the tag storage it's for) isn't used, every type has the same limit
  [ApiErrorCodes.MAX_TAG_BLOBS]: [''],
  [ApiErrorCodes.MAX_TAG_DIRECTORY]: [''],
  [ApiErrorCodes.MAX_TAG_VARIABLES]: [''],
  [ApiErrorCodes.MAX_TIMED_BANS]: ['server', 'timeframe_server'],
  [ApiErrorCodes.MAX_VOICE_CLONES]: ['', 'server'],
};

function getLimitScope(apiError: ApiErrorBody): string {
  if (apiError.code === ApiErrorCodes.MAX_VOICE_CLONES) {
    return (apiError.server === true) ? 'server' : '';
  }
  return (typeof(apiError.scope) === 'string') ? apiError.scope : '';
}


function formatAllowanceCodeTime(seconds: number): string {
  const rounded = Math.max(Math.round(seconds), 0);
  const hours = Math.floor(rounded / 3600);
  const rest = rounded % 3600;
  const minutes = Math.floor(rest / 60);
  const secs = rest % 60;
  if (hours) {
    return (minutes) ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes) {
    return (secs) ? `${minutes}m ${secs}s` : `${minutes}m`;
  }
  return `${secs}s`;
}


const CODE_LANGUAGE_DISPLAY_NAMES: Record<string, string> = {
  BASH: 'Bash',
  BRAINFUCK: 'Brainfuck',
  BUN: 'Bun',
  C: 'C',
  COFFEESCRIPT: 'CoffeeScript',
  COW: 'COW',
  C_PLUS_PLUS: 'C++',
  C_SHARP: 'C#',
  D: 'D',
  DART: 'Dart',
  DENO: 'Deno',
  ELIXIR: 'Elixir',
  EMOJI: 'Emojicode',
  EMOJICODE: 'Emojicode',
  ERLANG: 'Erlang',
  FORTRAN: 'Fortran',
  GOJQ: 'gojq',
  GOLANG: 'Go',
  GOLFSCRIPT: 'GolfScript',
  JAVA: 'Java',
  KOTLIN: 'Kotlin',
  LOLCODE: 'LOLCODE',
  LUA: 'Lua',
  NASM: 'NASM',
  NASM_64: 'NASM64',
  NODE: 'JavaScript',
  PERL: 'Perl',
  PHP: 'PHP',
  PROLOG: 'Prolog',
  PYTHON: 'Python',
  PYTHON_2: 'Python 2',
  RUBY: 'Ruby',
  RUST: 'Rust',
  SQLITE_3: 'SQLite3',
  SWIFT: 'Swift',
  TYPESCRIPT: 'TypeScript',
};

function formatCodeLanguageName(language: unknown): string | null {
  if (typeof(language) !== 'string') {
    return null;
  }
  const key = language.trim().toUpperCase();
  if (!key) {
    return null;
  }
  if (key in CODE_LANGUAGE_DISPLAY_NAMES) {
    return CODE_LANGUAGE_DISPLAY_NAMES[key];
  }
  if (key in CodeLanguagesToName) {
    return toTitleCase((CodeLanguagesToName as Record<string, ReadonlyArray<string>>)[key][0]);
  }
  return toTitleCase(key.toLowerCase().replace(/_plus_plus/g, '++').replace(/_sharp/g, '#').replace(/_/g, ' '));
}


// some codes come with metadata for a more specific message, which already says everything the api's message does
function translateApiError(
  apiError: ApiErrorBody,
  key: string,
  translator: I18n.Translator,
): {specific: boolean, text: string} {
  const hasMaxSize = (
    apiError.code === ApiErrorCodes.FILE_TOO_LARGE ||
    apiError.code === ApiErrorCodes.MEDIA_RESPONSE_TOO_LARGE
  );
  if (hasMaxSize && typeof(apiError.max_size) === 'number' && 0 < apiError.max_size) {
    const maxSize = formatBytes(apiError.max_size);
    if (typeof(apiError.size) === 'number' && 0 < apiError.size) {
      const size = formatBytes(apiError.size);
      const text = translator.translate(`${key}_max_size_with_size` as I18n.TranslationKey, {max_size: maxSize, size});
      return {specific: true, text};
    }
    const text = translator.translate(`${key}_max_size` as I18n.TranslationKey, {max_size: maxSize});
    return {specific: true, text};
  }
  // the tier it needs when that's above premium itself, or a premium server (a member with plus gives it). the api's
  // message stays as details, it says what needed it
  if (apiError.code === ApiErrorCodes.PREMIUM_REQUIRED) {
    // NotSoCredits unlock it too (NotSoAI, voice cloning): they don't need the tier if they buy (or are given) some
    if (apiError.credits === true) {
      const skuId = getPremiumSkuFromTier(apiError.tier);
      if (apiError.tier === 'premium_server') {
        return {specific: false, text: translator.translate(`${key}_server_credits` as I18n.TranslationKey)};
      }
      if (skuId) {
        return {specific: false, text: translator.translate(`${key}_tier_credits` as I18n.TranslationKey, {tier: getPremiumSkuName(skuId)})};
      }
    }
    if (apiError.tier === 'premium_server') {
      return {specific: false, text: translator.translate(`${key}_server` as I18n.TranslationKey)};
    }
    const skuId = getPremiumSkuFromTier(apiError.tier);
    if (skuId && skuId !== DiscordSkuIds.USER_NOTSOPREMIUM) {
      const text = translator.translate(`${key}_tier` as I18n.TranslationKey, {tier: getPremiumSkuName(skuId)});
      return {specific: false, text};
    }
  }
  if (apiError.code === ApiErrorCodes.CODE_EXECUTION_FAILED) {
    const codeLanguage = formatCodeLanguageName(apiError.language);
    if (codeLanguage) {
      return {
        specific: false,
        text: translator.translate('api_errors.code_execution_failed_language', {language: codeLanguage}),
      };
    }
  }
  if (apiError.code === ApiErrorCodes.CODE_EXECUTION_TIMEOUT) {
    const codeLanguage = formatCodeLanguageName(apiError.language);
    if (typeof(apiError.max_seconds) === 'number' && 0 < apiError.max_seconds) {
      const seconds = apiError.max_seconds.toLocaleString(translator.language);
      if (codeLanguage) {
        return {
          specific: true,
          text: translator.translate('api_errors.code_execution_timeout_language_max_seconds', {
            language: codeLanguage,
            seconds,
          }),
        };
      }
      return {
        specific: true,
        text: translator.translate(`${key}_max_seconds` as I18n.TranslationKey, {seconds}),
      };
    }
    if (codeLanguage) {
      return {
        specific: false,
        text: translator.translate('api_errors.code_execution_timeout_language', {language: codeLanguage}),
      };
    }
  }
  // the time limit it went over, for the caller's tier (what a higher one gives is in the upsell). a job timeout keeps
  // the api's message as details only when it timed out early (downloads used some of the limit, or it ran well short
  // of it), otherwise it just repeats the limit, so only the time it waited in the queue gets its own line
  if (apiError.code === ApiErrorCodes.JOB_TIMEOUT && typeof(apiError.max_seconds) === 'number' && 0 < apiError.max_seconds) {
    let text = translator.translate(`${key}_max_seconds` as I18n.TranslationKey, {
      seconds: apiError.max_seconds.toLocaleString(translator.language),
    });
    if (isEarlyJobTimeout(apiError)) {
      return {specific: false, text};
    }
    const queuedSeconds = (typeof(apiError.queued_seconds) === 'number') ? Math.round(apiError.queued_seconds) : 0;
    if (0 < queuedSeconds) {
      text += '\n' + translator.translate(`${key}_queued` as I18n.TranslationKey, {
        seconds: queuedSeconds.toLocaleString(translator.language),
      });
    }
    return {specific: true, text};
  }
  // the limit it hit, the api's message only says it again in english
  const limitScopes = LIMIT_API_ERROR_SCOPES[apiError.code];
  if (limitScopes && typeof(apiError.limit) === 'number') {
    const scope = getLimitScope(apiError);
    if (limitScopes.includes(scope)) {
      const text = translator.translate(((scope) ? `${key}_limit_${scope}` : `${key}_limit`) as I18n.TranslationKey, {
        limit: apiError.limit.toLocaleString(translator.language),
      });
      return {specific: true, text};
    }
  }
  // how many messages a server gets from its premium, and when they come back
  if (apiError.code === ApiErrorCodes.SERVER_AI_LIMIT && typeof(apiError.resets_at) === 'string') {
    const resetsAt = new Date(apiError.resets_at);
    if (!isNaN(resetsAt.getTime())) {
      const text = translator.translate(key as I18n.TranslationKey, {
        limit: String(apiError.limit),
        time: Markup.timestamp(resetsAt, MarkupTimestampStyles.RELATIVE),
      });
      return {specific: true, text};
    }
  }
  // out of credits: a server's can only be given more, a user's come back weekly (with premium) or from the store
  if (apiError.code === ApiErrorCodes.CREDITS_LIMIT && typeof(apiError.cost) === 'number') {
    if (apiError.scope === 'server') {
      return {specific: true, text: translator.translate(`${key}_server` as I18n.TranslationKey)};
    }
    const left = (Number(apiError.weekly_left) || 0) + (Number(apiError.rollover_left) || 0) + (Number(apiError.refill_left) || 0);
    const variables = {cost: apiError.cost.toLocaleString(translator.language), left: left.toLocaleString(translator.language)};
    const resetsAt = (typeof(apiError.resets_at) === 'string') ? new Date(apiError.resets_at) : null;
    if (apiError.weekly && resetsAt && !isNaN(resetsAt.getTime())) {
      const text = translator.translate(key as I18n.TranslationKey, {
        ...variables,
        time: Markup.timestamp(resetsAt, MarkupTimestampStyles.RELATIVE),
      });
      return {specific: true, text};
    }
    return {specific: true, text: translator.translate(`${key}_refill` as I18n.TranslationKey, variables)};
  }
  if (apiError.code === ApiErrorCodes.RENDER_LIMIT && typeof(apiError.limit) === 'number' && typeof(apiError.window) === 'string') {
    if (apiError.window === 'running') {
      return {
        specific: true,
        text: translator.translate('api_errors.render_limit_code_running', {
          limit: apiError.limit.toLocaleString(translator.language),
        }),
      };
    }
    if (typeof(apiError.next_at) === 'number' && 0 < apiError.next_at) {
      const time = Markup.timestamp(new Date(apiError.next_at), MarkupTimestampStyles.RELATIVE);
      if (apiError.kind === 'code') {
        const limit = formatAllowanceCodeTime(apiError.limit);
        const k = (apiError.window === 'hour') ? 'api_errors.render_limit_code_hour' : 'api_errors.render_limit_code_day';
        return {specific: true, text: translator.translate(k, {limit, time})};
      }
      const limit = apiError.limit.toLocaleString(translator.language);
      const k = (apiError.window === 'hour') ? 'api_errors.render_limit_hour' : 'api_errors.render_limit_day';
      return {specific: true, text: translator.translate(k, {limit, time})};
    }
  }
  return {specific: false, text: translator.translateMaybe(key, apiError.message)};
}


// the api's message for these only rewords the translation ('An outputted media was blocked...', 'Unknown Location'),
// it never adds anything
const API_ERRORS_WITHOUT_DETAILS: ReadonlyArray<ApiErrorCodes> = [
  ApiErrorCodes.CREDITS_LIMIT,
  ApiErrorCodes.DISCORD_FETCH_FAILED,
  ApiErrorCodes.DISCORD_INFO_UNAVAILABLE,
  ApiErrorCodes.DISCORD_RATELIMITED,
  ApiErrorCodes.GUILD_LOGGER_TYPE_CONFLICT,
  ApiErrorCodes.GUILD_REPORTS_DISABLED,
  ApiErrorCodes.NO_CLONED_VOICES,
  ApiErrorCodes.NO_LABELS_DETECTED,
  ApiErrorCodes.NO_TAGS_FOUND,
  ApiErrorCodes.NO_TEXT_DETECTED,
  // what can't be used is what they just picked ('This board is NSFW...')
  ApiErrorCodes.NSFW_CHANNEL_REQUIRED,
  ApiErrorCodes.OAUTH_CODE_MISSING,
  ApiErrorCodes.REMINDER_TIMESTAMP_IN_PAST,
  ApiErrorCodes.RENDER_LIMIT,
  ApiErrorCodes.SERVER_AI_LIMIT,
  ApiErrorCodes.TAG_DIRECTORY_ALREADY_PENDING,
  ApiErrorCodes.TAG_DIRECTORY_ALREADY_UNVERIFIED,
  ApiErrorCodes.TAG_DIRECTORY_ALREADY_VERIFIED,
  ApiErrorCodes.TAG_DIRECTORY_CANNOT_UNVERIFY_VERIFIED,
  ApiErrorCodes.TAG_DIRECTORY_VERIFICATION_REQUIRES_CATEGORY,
  ApiErrorCodes.TAG_DIRECTORY_VERIFICATION_REQUIRES_DESCRIPTION,
  ApiErrorCodes.TAG_LOCKED,
  ApiErrorCodes.TAG_REFERENCE_UNKNOWN,
  ApiErrorCodes.TAG_STORAGE_ID_MISMATCH,
  ApiErrorCodes.TIMED_BAN_TIMESTAMP_IN_PAST,
  ApiErrorCodes.TTS_LANGUAGE_NOT_SUPPORTED,
  ApiErrorCodes.UNKNOWN_GUILD_REPORT,
  ApiErrorCodes.UNKNOWN_GUILD_RULE,
  ApiErrorCodes.UNKNOWN_LOCATION,
  ApiErrorCodes.UNKNOWN_TTS_VOICE,
  ApiErrorCodes.UNKNOWN_VOICE,
  ApiErrorCodes.VANITY_GENERATION_FAILED,
  ...CONTENT_BLOCKED_API_ERRORS,
];


// the errors a higher tier lifts, only for users without it. job timeouts and the queue come from
// `enqueue_job` (premium gets the high queue and more time), weekly credits only come with plus (more with max). a
// file too large only gets `premium_max_size` when premium would've taken it (`.download`'s fetch job), time limits
// get `premium_tier`/`premium_seconds` for the cheapest tier above the user's own that gives more, none when nothing does
async function getApiErrorUpsell(
  context: ErrorContext,
  apiError: ApiErrorBody,
  translator: I18n.Translator,
): Promise<ErrorUpsell | null> {
  if (isNoUpsellCommand(context)) {
    return null;
  }
  let feature: UpsellFeatures;
  let wanted: DiscordSkuIds;
  let text: string | undefined;
  switch (apiError.code) {
    case ApiErrorCodes.MEDIA_TOO_MANY_FRAMES: {
      if (typeof(apiError.premium_max_frames) !== 'number' || apiError.premium_max_frames <= 0) {
        return null;
      }
      feature = UpsellFeatures.ANIMATED_FRAMES;
      wanted = DiscordSkuIds.USER_NOTSOPREMIUM;
      text = translator.translate('errors.upsell.animated_frames', {
        max_frames: apiError.premium_max_frames.toLocaleString(translator.language),
      });
    }; break;
    case ApiErrorCodes.PREMIUM_REQUIRED: {
      // the api's `tier`, older errors without one meant premium
      if (apiError.tier === 'premium_server') {
        feature = UpsellFeatures.PREMIUM_SERVER;
        wanted = DiscordSkuIds.USER_NOTSOPREMIUM_PLUS;
        text = translator.translate('errors.upsell.premium_server');
      } else {
        feature = UpsellFeatures.PREMIUM_REQUIRED;
        wanted = getPremiumSkuFromTier(apiError.tier) || DiscordSkuIds.USER_NOTSOPREMIUM;
      }
    }; break;
    case ApiErrorCodes.FILE_TOO_LARGE: {
      if (typeof(apiError.premium_max_size) !== 'number' || apiError.premium_max_size <= 0) {
        return null;
      }
      feature = UpsellFeatures.FILE_SIZE;
      wanted = DiscordSkuIds.USER_NOTSOPREMIUM;
      text = translator.translate('errors.upsell.file_size', {max_size: formatBytes(apiError.premium_max_size)});
    }; break;
    case ApiErrorCodes.CODE_EXECUTION_TIMEOUT: {
      const skuId = getPremiumSkuFromTier(apiError.premium_tier);
      if (!skuId || typeof(apiError.premium_seconds) !== 'number') {
        return null;
      }
      feature = UpsellFeatures.CODE_TIME;
      wanted = skuId;
      text = translator.translate('errors.upsell.code_time', {
        seconds: apiError.premium_seconds.toLocaleString(translator.language),
        tier: getPremiumSkuName(skuId),
      });
    }; break;
    case ApiErrorCodes.JOB_TIMEOUT: {
      feature = UpsellFeatures.JOB_TIME;
      const skuId = getPremiumSkuFromTier(apiError.premium_tier);
      if (skuId && typeof(apiError.premium_seconds) === 'number') {
        wanted = skuId;
        const seconds = apiError.premium_seconds.toLocaleString(translator.language);
        // only premium itself moves them to a faster queue, every tier above it shares the high one
        text = (skuId === DiscordSkuIds.USER_NOTSOPREMIUM) ?
          translator.translate('errors.upsell.job_time_seconds', {seconds}) :
          translator.translate('errors.upsell.job_time_seconds_tier', {seconds, tier: getPremiumSkuName(skuId)});
      } else if (typeof(apiError.max_seconds) === 'number') {
        // the api said what they got and no tier gives more
        return null;
      } else {
        // jobs queued without it (not through `enqueue_job`)
        wanted = DiscordSkuIds.USER_NOTSOPREMIUM;
        text = translator.translate('errors.upsell.job_time');
      }
    }; break;
    case ApiErrorCodes.CREDITS_LIMIT: {
      if (apiError.scope === 'server') {
        return null;
      }
      // NotSoAI's (`ai`) always points at max, a voice's at plus unless they already get weekly credits
      feature = UpsellFeatures.CREDITS;
      wanted = (apiError.weekly || apiError.ai === true) ? DiscordSkuIds.USER_NOTSOPREMIUM_MAX : DiscordSkuIds.USER_NOTSOPREMIUM_PLUS;
      text = translator.translate('errors.upsell.credits', {tier: getPremiumSkuName(wanted)});
    }; break;
    case ApiErrorCodes.SERVER_AI_LIMIT: {
      feature = UpsellFeatures.SERVER_AI;
      wanted = DiscordSkuIds.USER_NOTSOPREMIUM_MAX;
      text = translator.translate('errors.upsell.server_ai');
    }; break;
    case ApiErrorCodes.MUSIC_PREMIUM_REQUIRED: {
      feature = UpsellFeatures.MUSIC_PREMIUM_SERVER;
      wanted = DiscordSkuIds.USER_NOTSOPREMIUM_PLUS;
      text = translator.translate('errors.upsell.premium_server');
    }; break;
    case ApiErrorCodes.RENDER_LIMIT: {
      if (apiError.window !== 'day') {
        return null;
      }
      const skuId = getPremiumSkuFromTier(apiError.upsell_tier);
      if (!skuId) {
        return null;
      }
      feature = UpsellFeatures.RENDER_LIMIT;
      wanted = skuId;
      const key = (apiError.kind === 'code') ? 'errors.upsell.code_limit' : 'errors.upsell.render_limit';
      text = translator.translate(key, {tier: getPremiumSkuName(skuId)});
    }; break;
    default: {
      return null;
    };
  }
  const skuId = await getPremiumUpsellSku(context, wanted);
  return (skuId) ? {feature, skuId, text} : null;
}


// our translations drift from the api's wording a little ('No faces detected' vs 'No faces were detected.'), the api's
// message says nothing more when every word of it is in the english translation. always english, the api's is english
function getErrorMessageWords(message: string): Array<string> {
  return message.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function isSameErrorMessage(message: string, english: string): boolean {
  const words = new Set(getErrorMessageWords(english));
  return getErrorMessageWords(message).every((word) => words.has(word));
}


// notsobot api errors have a stable `code` we can translate, the api's own message is kept as the details
// returns false for codes without a translation
function describeApiError(
  apiError: ApiErrorBody,
  translator: I18n.Translator,
  description: Array<string>,
  fields: Array<ErrorField>,
): boolean {
  const apiErrorKey = getApiErrorTranslationKey(apiError.code);
  if (!apiErrorKey) {
    return false;
  }
  const { specific, text } = translateApiError(apiError, apiErrorKey, translator);
  description.push(text);
  const showDetails = !specific && !API_ERRORS_WITHOUT_DETAILS.includes(apiError.code);
  if (showDetails && apiError.message) {
    const english = (translator.language === I18n.Languages.ENGLISH) ?
      text :
      translateApiError(apiError, apiErrorKey, I18n.getTranslatorForLanguage(I18n.Languages.ENGLISH)).text;
    if (isSameErrorMessage(apiError.message, english)) {
      return true;
    }
    fields.push({name: translator.translate('errors.field.details'), value: apiError.message});
  }
  return true;
}


// the api and discord both nest form errors by field, like `{width: {_errors: [{code, message}]}}` or `{files: {0: {_errors: [...]}}}`
// show one line per field with just the messages instead of the raw json
export function formatFormErrors(errors: unknown, path: Array<string> = [], lines: Array<string> = []): Array<string> {
  const label = (path.length) ? `**${path.join('.')}**: ` : '';
  if (!errors || typeof(errors) !== 'object') {
    lines.push(label + String(errors));
    return lines;
  }
  for (let key in errors) {
    const value = (errors as Record<string, unknown>)[key];
    if (key === '_errors' && Array.isArray(value)) {
      const messages = value.map((error) => {
        return (error && typeof(error) === 'object' && error.message) ? String(error.message) : JSON.stringify(error);
      });
      lines.push(label + messages.join(' • '));
    } else {
      formatFormErrors(value, [...path, key], lines);
    }
  }
  return lines;
}


async function describeResponseError(
  context: ErrorContext,
  error: any,
  translator: I18n.Translator,
): Promise<{apiError?: ApiErrorBody | null, description: Array<string>, fields: Array<ErrorField>}> {
  const { translate } = translator;
  const response: Response = error.response;
  const description: Array<string> = [];
  const fields: Array<ErrorField> = [];

  if (await isApiDownError(error)) {
    return {description: [translate('errors.api_restarting')], fields};
  }

  let information: any;
  try {
    information = await readErrorBody(error);
  } catch(e) {
    description.push(translate('errors.http_exception', {status: response.statusCode}));
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.startsWith('text/html')) {
      description.push(translate('errors.unknown_error_data'));
      if (contentType) {
        description.push(`**${translate('errors.field.mimetype')}**: ${contentType}`);
      }
    }
    return {description, fields};
  }

  const apiError = await getApiError(error);
  if (!(apiError && describeApiError(apiError, translator, description, fields))) {
    description.push(error.message || error.stack);
  }
  if (information && typeof(information) === 'object' && 'errors' in information) {
    description.push(...formatFormErrors(information.errors));
  }

  // discord ratelimits, include the headers so we can debug them
  const { baseUrl } = context.rest.raw.restClient;
  if (response.statusCode === 429 && baseUrl instanceof URL && baseUrl.host === response.request.parsedUrl.host) {
    const headers: Record<string, string> = {};
    for (let [header, value] of response.headers) {
      if (header.startsWith('x-ratelimit')) {
        headers[header] = value;
      }
    }
    fields.push({name: translate('errors.field.ratelimit_info'), value: jsonField({body: information, headers})});
  }
  return {apiError, description, fields};
}


export function createTagErrorPayload(
  context: ErrorContext,
  error: any,
  translator: I18n.Translator,
): ErrorPayload {
  const { translate } = translator;
  const title = translate('errors.tag_title');
  const rawName = (context.metadata && context.metadata.tag && typeof(context.metadata.tag.name) === 'string') ?
    context.metadata.tag.name :
    '';
  const tagName = rawName.replace(/[`\r\n]+/g, ' ').trim().slice(0, TAG_ERROR_MAX_NAME_LENGTH);
  const footer = (tagName) ?
    translate('errors.tag_footer_named', {name: tagName}) :
    translate('errors.tag_footer');

  const raw = (typeof(error?.message) === 'string') ? error.message.trim() : '';
  let description: string;
  let files: DisplayPayload['files'];
  if (!raw) {
    description = translate('errors.tag_empty');
  } else {
    const lineCount = raw.split(/\r\n|\r|\n/).length;
    const codeblock = Markup.codeblock(raw);
    if (TAG_ERROR_MAX_INLINE_LINES < lineCount || ERROR_MAX_INLINE_LENGTH < codeblock.length) {
      description = translate('errors.uploaded');
      files = [{filename: TAG_ERROR_FILENAME, value: raw}];
    } else {
      description = codeblock;
    }
  }

  return {
    color: EmbedColors.TAG_ERROR,
    description,
    files,
    footer,
    title,
    uploadFilename: TAG_ERROR_FILENAME,
  };
}


export async function createRunErrorPayload(
  context: ErrorContext,
  title: string,
  error: any,
  translator: I18n.Translator,
): Promise<ErrorPayload> {
  if (isTagError(error)) {
    return createTagErrorPayload(context, error, translator);
  }
  const { translate } = translator;

  let apiError: ApiErrorBody | null | undefined;
  let description: Array<string>;
  let fields: Array<ErrorField> = [];
  if (error.response) {
    ({ apiError, description, fields } = await describeResponseError(context, error, translator));
  } else if (error instanceof JobError && error.apiError) {
    apiError = error.apiError;
    description = [];
    if (!describeApiError(error.apiError, translator, description, fields)) {
      description.push(error.message);
    }
  } else {
    const message = String(error.message || error.stack);
    if (message.includes('reason: connect ECONNREFUSED 127.0.0.1:80')) {
      description = [translate('errors.api_restarting')];
    } else if (isConnectionDropError(error)) {
      description = [translate('errors.connection_lost')];
    } else if (isDiscordEdgeRatelimitError(error)) {
      description = [translate('api_errors.discord_ratelimited')];
    } else {
      description = [message];
    }
  }

  if (error.metadata) {
    fields.push({name: translate('errors.field.metadata'), value: jsonField(error.metadata)});
  }
  const upsell = (apiError) ? await getApiErrorUpsell(context, apiError, translator) : null;
  const components = (error instanceof SelectedMediaKindError) ? createSelectedMediaClearComponents(error.messageId, translator) : undefined;
  return {components, description: description.join('\n'), fields, title, upsell};
}


export function createArgumentErrorPayload(
  title: string,
  errors: Record<string, {message: string}>,
  translator: I18n.Translator,
): ErrorPayload {
  const components = selectedMediaErrorComponents(errors, translator);
  const { translate } = translator;
  // message -> first argument that had it, so repeated errors point back to the first one
  const seen: Record<string, string> = {};

  const description: Array<string> = [translate('errors.invalid_arguments') + '\n'];
  for (let key in errors) {
    const { message } = errors[key];
    if (message in seen) {
      description.push(`**${key}**: ${translate('errors.same_error_as', {key: `**${seen[message]}**`})}`);
    } else {
      description.push(`**${key}**: ${message}`);
      seen[message] = key;
    }
  }
  return {components, description: description.join('\n'), title};
}
