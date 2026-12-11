import * as crypto from 'crypto';
import * as vm from 'vm';

import { Collections, Command, Interaction, Structures } from 'detritus-client';
import {
  DiscordRegexNames,
  MarkupTimestampStyles,
  MessageComponentButtonStyles,
  MessageComponentTypes,
  Permissions,
} from 'detritus-client/lib/constants';
import { Embed, isValidAttachmentUrl, Markup, Snowflake, regex as discordRegex } from 'detritus-client/lib/utils';
import { RequestFile } from 'detritus-rest';
import MiniSearch from 'minisearch';

import { log } from '../../log';
import CommunitySettingsStore from '../../stores/communitysettings';
import { getServerPremiumUsers } from '../../stores/premiumservers';
import UserStore from '../../stores/users';
import UserSettingsStore from '../../stores/usersettings';

import {
  createGuildLLMKnowledge,
  createReminder,
  createReport,
  createUserLLMMemory,
  deleteGuildLLMKnowledge,
  deleteTag,
  deleteUserLLMMemories,
  deleteUserLLMMemory,
  editGuildLLMKnowledge,
  editGuildMusic,
  editGuildSettings,
  editUserLLMMemory,
  deleteReminderPositional,
  editReminder,
  editUserSettings,
  fetchCommandsResponses,
  fetchGuildMusic,
  fetchTag,
  fetchTagBlobs,
  fetchTagId,
  fetchTagSpaceContext,
  fetchTagVariable,
  fetchReminderPositional,
  fetchTagVariables,
  fetchTags,
  fetchTagsDirectory,
  fetchUserReminders,
  fetchUserVoices,
  deleteTagVariable,
  generateTag,
  googleContentVisionOCR,
  googleTranslate,
  mediaAIVToolsExif,
  mediaAVToolsExtractAudio,
  mediaAVToolsIdentify,
  mediaAVToolsTranscribe,
  putTag,
  putTagBlobs,
  putTagVariable,
  putTagVariables,
  searchBing,
  searchBingImages,
  searchDuckDuckGo,
  searchDuckDuckGoImages,
  searchGoogle,
  searchGoogleImages,
  searchImgur,
  searchMusic,
  searchReddit,
  searchSteam,
  searchUrban,
  searchUrbanRandom,
  searchWikihow,
  searchWikihowRandom,
  searchWolframAlpha,
  searchYandex,
  searchYandexImages,
  searchYoutube,
  utilitiesCodeRun,
  utilitiesFetchMedia,
  utilitiesFetchText,
  utilitiesMediascript,
  utilitiesLocations,
  utilitiesMLEdit,
  utilitiesMLImagine,
  utilitiesMLInterrogate,
  utilitiesProxyRequest,
  utilitiesQrCreate,
  utilitiesQrScan,
  utilitiesScreenshot,
  utilitiesWeather,
} from '../../api';
import { getApiError, getApiErrorTranslationKey, getJobApiError } from '../../api/errors';
import { CommunitySettings } from '../../api/structures/communitysettings';
import { RestOptions, RestResponses, RestResponsesRaw } from '../../api/types';
import {
  ApiErrorCodes,
  CodeLanguages,
  CommandTypes,
  DEFAULT_MUSIC_SPEED,
  DEFAULT_MUSIC_VOLUME,
  DownloadQualities,
  GoogleLocales,
  GuildSettingsResponseDisplayTypes,
  MeasurementUnits,
  MusicLoopModes,
  Mimetypes,
  MLDiffusionModels,
  MLDiffusionModelsToText,
  MLInterrogateModels,
  ProxyRequestMethods,
  ReportTypes,
  ScreenshotBrowsers,
  SearchProvidersText,
  TagBlobStorageTypes,
  TagGenerationModels,
  TagGenerationModelsToText,
  TagVariableStorageTypes,
  Timezones,
  TimezonesToText,
  TTSVoices,
  TTSVoicesToText,
  UserSettingsApplicationCommandResponseTypes,
  UserSettingsFallbacksMediaImageTypes,
  UserSettingsResponseDisplayTypes,
  UserSettingsSearchProviders,
  UserSettingsUploadThresholdTypes,
  UserSettingsUploadTypes,
  YoutubeResultTypes,
  CODE_EXECUTION_FFMPEG_STDERR_BANNER,
  MAX_MEMBERS_SAFE,
  MAX_MUSIC_EFFECTS,
  MEDIA_HISTORY_LIMIT,
} from '../../constants';

import { ReminderInterval } from '../../listeners';
import VoiceNode from '../../voicenode';
import { MUSIC_EFFECTS_SORTED, parseMusicEffect, stackMusicEffects } from '../formatter/commands/music.effect';
import {
  MusicVoteKinds,
  clearMusicVotes,
  fetchMusicDjRefusal,
  musicDjRefusal,
  musicEffectName,
  musicItemPosition,
  musicKnownEffects,
  musicSkipTarget,
  musicSoundSettingRefusal,
  musicVote,
} from '../formatter/commands/music.shared';
import { parseMusicSpeed } from '../formatter/commands/music.speed';
import { stopListeningFor } from '../formatter/commands/ai.listen';
import { findVoiceChannel, musicResultRuledOut } from '../formatter/commands/music.play';
import { parseMusicVolume } from '../formatter/commands/music.volume';
import { getAIPersonality } from '../formatter/commands/tag.generate';
import { increaseUsage } from '../formatter/commands/tag.show';

import { CommandRunCancelledError, DiscordLinkError } from '../errors';
import * as DefaultParameters from '../defaultparameters';
import { Translator, getCachedTranslator } from '../i18n';
import { MathSession, MATH_ERROR_TIMEOUT_MESSAGE } from '../math';
import { PageObject } from '../paginator';
import * as Parameters from '../parameters';
import {
  bigIntGenerateBetween,
  checkNSFW,
  fetchMessageFromJumpLink,
  findMediaUrlsInMessage,
  generateCodeFromLanguage,
  generateCodeStdin,
  getCodeLanguage,
  getCommandRunSignal,
  getSearchProvider,
  getGuildObjectForJSONSerialization,
  htmlDecode,
  isSnowflake,
  jobWaitForResponse,
  jobWaitForResult,
  languageCodeToText,
  parseDiscordMessageLink,
  randomFromArray,
  randomFromIterator,
  requestAllGuildMembers,
  MEDIA_COMMAND_TIME,
  textToBoolean,
  TimeLimitTier,
  traverseJSON,
} from '../tools';

import { TagError, TagExitError, TagRequestError, TagTimeoutError } from './exceptions';
import { hasComponentAI, isAllowedMediaUrl, isAttachmentUrl, isDiscordAssetUrl, parseComponentFromData } from './tools';

export { TagError, TagExitError, TagRequestError, TagTimeoutError };
export { isTagError } from './exceptions';
export { COMPONENT_AI_INPUT, COMPONENT_AI_VALUES, breakInviteLinks, hasComponentAI } from './tools';
export type { ComponentAIInput } from './tools';



const findChannelParameter = Parameters.channel({inGuild: true});
// channel names are compared lowercased, so lowercase the query too
const findChannel = (
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Structures.Channel | null => findChannelParameter(value.toLowerCase(), context);
const findMemberOrUser = Parameters.memberOrUser();

// a message link the user can't use (or an invite) is no media in a tag, so the function's own `Cannot find any media`
// or MEDIA_IV_FALLBACK runs instead of the parser's `DiscordLinkError` failing the whole tag
function withoutDiscordLinkErrors<T, F>(
  parse: (value: string, context: Command.Context | Interaction.InteractionContext) => Promise<T>,
  fallback: F,
): (value: string, context: Command.Context | Interaction.InteractionContext) => Promise<T | F> {
  return async (value, context) => {
    try {
      return await parse(value, context);
    } catch(error) {
      if (error instanceof DiscordLinkError) {
        return fallback;
      }
      throw error;
    }
  };
}

const lastAudioUrl = withoutDiscordLinkErrors(Parameters.lastMediaUrl({image: false, video: false}), null);
const lastAudioOrVideoUrl = withoutDiscordLinkErrors(Parameters.lastMediaUrl({image: false}), null);
const lastImageUrl = withoutDiscordLinkErrors(Parameters.lastMediaUrl({audio: false, video: false}), null);
const lastImageOrVideoUrl = withoutDiscordLinkErrors(Parameters.lastMediaUrl({audio: false}), null);
const lastMediaUrl = withoutDiscordLinkErrors(Parameters.lastMediaUrl(), null);
const lastVideoUrl = withoutDiscordLinkErrors(Parameters.lastMediaUrl({audio: false, image: false}), null);

// `{medialist}`'s type argument, the same filters as {media}, {audio}, {av}, {image}, {iv} and {video}
const MEDIA_LIST_TYPES: Record<string, Parameters.FindMediaUrlsOptions> = {
  audio: {image: false, video: false},
  av: {image: false},
  image: {audio: false, video: false},
  iv: {audio: false},
  media: {},
  video: {audio: false, image: false},
};
const MEDIA_LIST_MAX = 10;


export const TagSymbols = Object.freeze({
  BRACKET_LEFT: '{',
  BRACKET_RIGHT: '}',
  IGNORE: '\\',
  SPLITTER_ARGUMENT: '|',
  SPLITTER_FUNCTION: ':',
});

export const ATTACHMENT_EXTENSIONS_IMAGE = [
  'bmp',
  'heic',
  'gif',
  'ico',
  'jpg',
  'jpeg',
  'png',
  'raw',
  'tiff',
  'webp',
];

export const ATTACHMENT_EXTENSIONS_MEDIA = [
  'flac',
  'mov',
  'mp3',
  'mp4',
  'txt',
  'wav',
  'webm',
];

export const ATTACHMENT_EXTENSIONS = [...ATTACHMENT_EXTENSIONS_IMAGE, ...ATTACHMENT_EXTENSIONS_MEDIA];

export interface TagLimits {
  MAX_AI_EXECUTIONS: number,
  MAX_API_MANIPULATIONS: number,
  MAX_ATTACHMENTS: number,
  MAX_BLOB_VALUE_LENGTH: number,
  MAX_COMPONENT_EXECUTIONS: number,
  MAX_EMBEDS: number,
  MAX_FUNCTION_CALLS: number,
  MAX_ITERATIONS: number,
  MAX_NETWORK_REQUESTS: number,
  MAX_NETWORK_REQUESTS_ML: number,
  MAX_NETWORK_REQUESTS_SAFETY: number,
  MAX_PAGES: number,
  MAX_STORAGE_GLOBAL_AMOUNT: number,
  MAX_STORAGE_GUILD_AMOUNT: number,
  MAX_STORAGE_CHANNEL_AMOUNT: number,
  MAX_STORAGE_USER_AMOUNT: number,
  MAX_STORAGE_KEY_LENGTH: number,
  MAX_STORAGE_VALUE_LENGTH: number,
  MAX_SYNC_TIME: number,
  MAX_TAG_EXECUTIONS: number,
  MAX_TEXT_LENGTH: number,
  MAX_TIME: number,
  MAX_TIME_PREMIUM: number,
  MAX_TIME_PREMIUM_FROM_SERVER: number,
  MAX_TIME_PREMIUM_PLUS: number,
  MAX_TIME_PREMIUM_MAX: number,
  MAX_TIME_REGEX: number,
  MAX_VARIABLE_KEY_LENGTH: number,
  MAX_VARIABLE_LENGTH: number,
  MAX_VARIABLES: number,
}

export const TagLimitDefaults: TagLimits = Object.freeze({
  MAX_AI_EXECUTIONS: 1,
  MAX_API_MANIPULATIONS: 1,
  MAX_ATTACHMENTS: 10,
  MAX_BLOB_VALUE_LENGTH: 256 * 1024,
  MAX_COMPONENT_EXECUTIONS: 2,
  MAX_EMBEDS: 10,
  // every function call, not just the ones that parse their argument. `{eval}` on a generated string of `{lower:a}`s
  // only used a couple iterations but ran hundreds of thousands of calls
  MAX_FUNCTION_CALLS: 10000,
  MAX_ITERATIONS: 450,
  MAX_NETWORK_REQUESTS: 15,
  MAX_NETWORK_REQUESTS_ML: 5,
  MAX_NETWORK_REQUESTS_SAFETY: 2,
  MAX_PAGES: 1000,
  MAX_STORAGE_GLOBAL_AMOUNT: 5,
  MAX_STORAGE_GUILD_AMOUNT: 5,
  MAX_STORAGE_CHANNEL_AMOUNT: 5,
  MAX_STORAGE_USER_AMOUNT: 5,
  MAX_STORAGE_KEY_LENGTH: 128,
  MAX_STORAGE_VALUE_LENGTH: 16384,
  // total ms a tag (and the tags it calls) can spend in {math}/{replace}, they block the bot while running
  MAX_SYNC_TIME: 2000,
  MAX_TAG_EXECUTIONS: 2,
  // total output text, on top of the attachment size limit (which can be hundreds of mb)
  MAX_TEXT_LENGTH: 10 * 1024 * 1024,
  // wall-clock ms a tag (and everything it calls) can run for, picked by the invoking user's premium tier, or the
  // server's (a member who gave it a premium server slot, or a group dm's owner) when they have none
  MAX_TIME: 40 * 1000,
  MAX_TIME_PREMIUM: 70 * 1000,
  MAX_TIME_PREMIUM_FROM_SERVER: 60 * 1000,
  MAX_TIME_PREMIUM_PLUS: 100 * 1000,
  MAX_TIME_PREMIUM_MAX: 130 * 1000,
  MAX_TIME_REGEX: 25,
  MAX_VARIABLE_KEY_LENGTH: 64,
  MAX_VARIABLE_LENGTH: 1 * 1024 * 1024,
  MAX_VARIABLES: 100,
});

export function getMaxTextLength(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
): number {
  return Math.min(context.maxAttachmentSize, tag.limits.MAX_TEXT_LENGTH);
}


// check before appending so one function (like {foreach} running {repeat}) can't build a huge string first
export function appendTagText(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  text: string,
): void {
  const maxTextLength = getMaxTextLength(context, tag);
  if (maxTextLength < tag.text.length + text.length) {
    throw new TagError(tag.translate('tagscript.text_exceeded_bytes', {max: maxTextLength}));
  }
  tag.text += text;
}


// {replace} and {if:...|?|...} run user regexes in a sandbox for its timeout (a regex can't be interrupted otherwise).
// a new context for every call cost a fresh v8 context each time, the calls are synchronous so one shared context
// can't be used by two at once. only strings go in and out, a regex can't run code to touch anything in it
const REGEX_SANDBOX = vm.createContext({regex: '', replaceWith: '', source: ''});
const REGEX_REPLACE_SCRIPT = new vm.Script(`source.replace(new RegExp(regex, 'gi'), replaceWith);`);
const REGEX_TEST_SCRIPT = new vm.Script(`new RegExp(regex, 'i').test(source);`);

function runRegexScript<T>(script: vm.Script, values: {regex: string, replaceWith?: string, source: string}, timeout: number): T {
  Object.assign(REGEX_SANDBOX, values);
  try {
    return script.runInContext(REGEX_SANDBOX, {timeout});
  } finally {
    // don't keep the last (possibly huge) strings around
    Object.assign(REGEX_SANDBOX, {regex: '', replaceWith: '', source: ''});
  }
}

const REGEX_SPECIAL_CHARACTERS = /[\\^$.*+?()[\]{}|]/;

// a pattern without regex syntax or anything with a case is the same with or without `gi`, so it doesn't need a
// regex at all. a `$` in the replacement means a regex replacement pattern (`$1`, `$&`), so those still use one
function isLiteralReplace(regex: string, replaceWith: string): boolean {
  return (
    !!regex &&
    !REGEX_SPECIAL_CHARACTERS.test(regex) &&
    regex.toLowerCase() === regex.toUpperCase() &&
    !replaceWith.includes('$')
  );
}


export const PRIVATE_VARIABLE_PREFIX = '__';

export const ATTACHMENT_URL_REGEX = /(https?:\/\/(?:media\.discordapp\.net|cdn.discordapp.com)\/attachments\/[0-9]*\/[0-9]*\/[A-Za-z0-9_.-]*(?:\?[a-zA-Z0-9&=]*)?)/g;
export const MATH_NON_NUMERIC_REGEX = /[^+\-*\/()0-9.n><&]/g;
export const SCRIPT_REGEX = /\{((?:(?!:)(?:.|\s))*):([\s\S]+)\}/;
export const URL_FILE_REPLACEMENT_REGEX = /FILE_([0-9]+)(_COPY)?/g;

export const REGEX_ARGUMENT_SPLITTER = new RegExp(`(?<!\\\\)[${TagSymbols.SPLITTER_ARGUMENT}]`, 'g');
export const REGEX_ARGUMENT_SPLITTER_ESCAPE_REPLACEMENT = new RegExp(`\\\\\\${TagSymbols.SPLITTER_ARGUMENT}`, 'g');
export const REGEX_BRACKET_OR_SPLITTER_ESCAPE_REPLACEMENT = /\\([{}|])/g;
// the characters the parse loop acts on inside a function, used with `lastIndex` (one shared instance, `exec` is sync)
const REGEX_SCRIPT_SYMBOL = /[{}\\]/g;

// {newline} inserts this (a unicode noncharacter, reserved for internal use) and it gets replaced with `\n` at the end
// so trimming in between does not eat the newlines
export const NEWLINE_SENTINEL = '\uFDD0';
export const REGEX_NEWLINE_SENTINEL = /\uFDD0/g;

// for whatever leaves the tag (storage, NotSoAI, reminders, created tags, translate, requests): the placeholder used to
// get saved or sent as is, only the final text turned it back into a newline
export function withRealNewlines<T>(value: T): T {
  if (typeof(value) === 'string') {
    return value.replace(REGEX_NEWLINE_SENTINEL, '\n') as T;
  }
  if (Array.isArray(value)) {
    return value.map(withRealNewlines) as T;
  }
  if (value && typeof(value) === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === Object.prototype || prototype === null) {
      const copy: Record<string, any> = (prototype === null) ? Object.create(null) : {};
      for (const key in value) {
        copy[key] = withRealNewlines((value as any)[key]);
      }
      return copy as T;
    }
  }
  return value;
}

// an invite code, or an invite link (discord.gg/x, discord.com/invite/x)
const REGEX_INVITE_CODE = /^(?:(?:https?:\/\/)?(?:www\.)?discord(?:app)?\.(?:gg|com\/invite)\/)?([a-z0-9-]{2,64})\/?$/i;


export enum PrivateVariables {
  AI_EXECUTIONS = '__aiExecutions',
  AI_MUSIC_PLAYED = '__aiMusicPlayed',
  AI_PROMPT_UNTRUSTED = '__aiPromptUntrusted',
  AI_CONFIRMATIONS = '__aiConfirmations',
  AI_WRITES_BLOCKED = '__aiWritesBlocked',
  AI_WRITES_DECLINED = '__aiWritesDeclined',
  API_MANIPULATIONS = '__apiManipulations',
  ARGS = '__args',
  ARGS_STRING = '__argsString',
  COMPONENT_EXECUTIONS = '__componentExecutions',
  DEADLINE = '__deadline',
  FILE_SIZE = '__fileSize',
  FILES = '__files',
  FUNCTION_CALLS = '__functionCalls',
  IS_FROM_AI = '__isFromAI',
  IS_FROM_CHILD_PARSING = '__isFromChildParsing',
  ITERATIONS_REMAINING = '__iterationsRemaining',
  NETWORK_REQUESTS = '__networkRequests',
  NETWORK_REQUESTS_ML = '__networkRequestsML',
  NETWORK_REQUESTS_SAFETY = '__networkRequestsSafety',
  PARENT_TAG_ID = '__parentTagId',
  RESULTS = '__results',
  SETTINGS = '__settings',
  SYNC_TIME = '__syncTime',
  TAG_EXECUTIONS = '__tagExecutions',
  VALUES = '__values',
  ERROR = 'error',
  ID_X = 'idx',
  VALUE_X = 'valuex',
}


// counters that enforce a tag's limits, these carry over from called tags even when they error
export const TAG_LIMIT_VARIABLES: ReadonlyArray<string> = Object.freeze([
  PrivateVariables.AI_EXECUTIONS,
  PrivateVariables.API_MANIPULATIONS,
  PrivateVariables.COMPONENT_EXECUTIONS,
  PrivateVariables.FILE_SIZE,
  PrivateVariables.FUNCTION_CALLS,
  PrivateVariables.ITERATIONS_REMAINING,
  PrivateVariables.NETWORK_REQUESTS,
  PrivateVariables.NETWORK_REQUESTS_ML,
  PrivateVariables.NETWORK_REQUESTS_SAFETY,
  PrivateVariables.SYNC_TIME,
  PrivateVariables.TAG_EXECUTIONS,
]);


export const AllowedDiscordProperties = Object.freeze({
  [Structures.Member.constructor.name]: {
    functions: [],
    variables: ['avatar', 'avatarUrl', 'color', 'colorRole', 'deaf', 'discriminator', 'highestRole', 'hoistedRole', 'id', 'isBoosting', 'isOffline', 'isOwner', 'joinedAt', 'joinedAtUnix', 'mention', 'mute', 'nick', 'name', 'username'],
  },
  [Structures.Role.constructor.name]: {
    functions: [],
    variables: ['botId', 'color', 'createdAt', 'createdAtUnix', 'flags', 'hoist', 'id', 'integrationId', 'isBoosterRole', 'isDefault', 'isInPrompt', 'isPurchasable', 'managed', 'mention', 'mentionable', 'name', 'permissions', 'position', 'subscriptionListingId'],
  },
});


export enum TagIfComparisons {
  EQUAL = '=',
  EQUAL_NOT = "!=",
  GREATER_THAN = '>',
  GREATER_THAN_OR_EQUAL = '>=',
  LESS_THAN = '<',
  LESS_THAN_OR_EQUAL = '<=',
  REGEX = '?',
  TILDE = '~',
}


export const TAG_IF_COMPARISONS = [
  TagIfComparisons.EQUAL,
  TagIfComparisons.EQUAL_NOT,
  TagIfComparisons.GREATER_THAN,
  TagIfComparisons.GREATER_THAN_OR_EQUAL,
  TagIfComparisons.LESS_THAN,
  TagIfComparisons.LESS_THAN_OR_EQUAL,
  TagIfComparisons.REGEX,
  TagIfComparisons.TILDE,
];


// maybe make {argattachment}
export enum TagFunctions {
  AI = 'AI',
  AI_KNOWLEDGE_ADD = 'AI_KNOWLEDGE_ADD',
  AI_KNOWLEDGE_DELETE = 'AI_KNOWLEDGE_DELETE',
  AI_KNOWLEDGE_EDIT = 'AI_KNOWLEDGE_EDIT',
  AI_LISTEN_STOP = 'AI_LISTEN_STOP',
  AI_MEMORY_ADD = 'AI_MEMORY_ADD',
  AI_MEMORY_CLEAR = 'AI_MEMORY_CLEAR',
  AI_MEMORY_DELETE = 'AI_MEMORY_DELETE',
  AI_MEMORY_EDIT = 'AI_MEMORY_EDIT',
  API_AUDIO_IDENTIFY = 'API_AUDIO_IDENTIFY',
  API_CREATE_REMINDER = 'API_CREATE_REMINDER',
  API_CREATE_REPORT = 'API_CREATE_REPORT',
  API_DELETE_REMINDER = 'API_DELETE_REMINDER',
  API_EDIT_REMINDER = 'API_EDIT_REMINDER',
  API_FETCH_COMMANDS = 'API_FETCH_COMMANDS',
  API_FETCH_MUSIC = 'API_FETCH_MUSIC',
  API_FETCH_REMINDERS = 'API_FETCH_REMINDERS',
  API_FETCH_TAGS = 'API_FETCH_TAGS',
  API_INFO_INVITE = 'API_INFO_INVITE',
  API_SEARCH_DUCKDUCKGO_IMAGES = 'API_SEARCH_DUCKDUCKGO_IMAGES',
  API_SEARCH_IMAGES = 'API_SEARCH_IMAGES',
  API_SEARCH_IMGUR = 'API_SEARCH_IMGUR',
  API_SEARCH_REDDIT = 'API_SEARCH_REDDIT',
  API_SEARCH_STEAM = 'API_SEARCH_STEAM',
  API_SEARCH_TAGS = 'API_SEARCH_TAGS',
  API_SEARCH_URBAN = 'API_SEARCH_URBAN',
  API_SEARCH_WEB = 'API_SEARCH_WEB',
  API_SEARCH_WIKIHOW = 'API_SEARCH_WIKIHOW',
  API_SEARCH_WOLFRAM_ALPHA = 'API_SEARCH_WOLFRAM_ALPHA',
  API_UTILITIES_EXIF = 'API_UTILITIES_EXIF',
  API_UTILITIES_LOCATIONS = 'API_UTILITIES_LOCATIONS',
  API_UTILITIES_QR_CREATE = 'API_UTILITIES_QR_CREATE',
  API_UTILITIES_QR_SCAN = 'API_UTILITIES_QR_SCAN',
  API_UTILITIES_SCREENSHOT = 'API_UTILITIES_SCREENSHOT',
  API_UTILITIES_WEATHER = 'API_UTILITIES_WEATHER',
  ARG = 'ARG',
  ARG_SAFE = 'ARG_SAFE',
  ARGS = 'ARGS',
  ARGS_LEN = 'ARGS_LEN',
  ARGS_SAFE = 'ARGS_SAFE',
  ATTACHMENT = 'ATTACHMENT',
  ATTACHMENT_LAST = 'ATTACHMENT_LAST',
  ATTACHMENT_SPOILER = 'ATTACHMENT_SPOILER',
  ATTACHMENT_TEXT = 'ATTACHMENT_TEXT',
  ATTACHMENT_VOICE = 'ATTACHMENT_VOICE',
  AVATAR = 'AVATAR',
  CHANNEL = 'CHANNEL',
  CHANNEL_ID = 'CHANNEL_ID',
  CHANNEL_MENTION = 'CHANNEL_MENTION',
  CHANNEL_RANDOM = 'CHANNEL_RANDOM',
  CHANNEL_RANDOM_ID = 'CHANNEL_RANDOM_ID',
  CHANNEL_RANDOM_MENTION = 'CHANNEL_RANDOM_MENTION',
  COMPONENT_JSON = 'COMPONENT_JSON',
  COMPONENTS_ON_TIMEOUT = 'COMPONENTS_ON_TIMEOUT',
  EMBED_JSON = 'EMBED_JSON',
  ERROR = 'ERROR',
  EVAL = 'EVAL',
  EVAL_SILENT = 'EVAL_SILENT',
  EXIT = 'EXIT',
  EXIT_SILENT = 'EXIT_SILENT',
  GUILD = 'GUILD',
  GUILD_COUNT = 'GUILD_COUNT',
  GUILD_ID = 'GUILD_ID',
  IMAGE_INTERROGATE = 'IMAGE_INTERROGATE',
  IMAGE_OCR = 'IMAGE_OCR',
  INSERT_BRACKET_LEFT = 'INSERT_BRACKET_LEFT',
  INSERT_BRACKET_RIGHT = 'INSERT_BRACKET_RIGHT',
  INSERT_NEWLINE = 'INSERT_NEWLINE',
  INSERT_SPLITTER_ARGUMENT = 'INSERT_SPLITTER_ARGUMENT',
  INSERT_SPLITTER_FUNCTION = 'INSERT_SPLITTER_FUNCTION',
  IS_DM = 'IS_DM',
  JSON_CHANNEL = 'JSON_CHANNEL',
  JSON_GUILD = 'JSON_GUILD',
  JSON_MEMBER = 'JSON_MEMBER',
  JSON_MEMBER_OR_USER = 'JSON_MEMBER_OR_USER',
  JSON_MESSAGE = 'JSON_MESSAGE',
  JSON_MESSAGE_REPLY = 'JSON_MESSAGE_REPLY',
  JSON_ROLE = 'JSON_ROLE',
  JSON_USER = 'JSON_USER',
  LIMITS = 'LIMITS',
  LOGICAL_AND = 'LOGICAL_AND',
  LOGICAL_DELETE = 'LOGICAL_DELETE',
  LOGICAL_DELETE_CHANNEL = 'LOGICAL_DELETE_CHANNEL',
  LOGICAL_DELETE_SERVER = 'LOGICAL_DELETE_SERVER',
  LOGICAL_DELETE_USER = 'LOGICAL_DELETE_USER',
  LOGICAL_FOR_EACH = 'LOGICAL_FOR_EACH',
  LOGICAL_GET = 'LOGICAL_GET',
  LOGICAL_GET_CHANNEL = 'LOGICAL_GET_CHANNEL',
  LOGICAL_GET_FILE_NAME = 'LOGICAL_GET_FILE_NAME',
  LOGICAL_GET_GLOBAL = 'LOGICAL_GET_GLOBAL',
  LOGICAL_GET_SERVER = 'LOGICAL_GET_SERVER',
  LOGICAL_GET_USER = 'LOGICAL_GET_USER',
  LOGICAL_INCLUDES = 'LOGICAL_INCLUDES',
  LOGICAL_IF = 'LOGICAL_IF',
  LOGICAL_IF_ERROR = 'LOGICAL_IF_ERROR',
  LOGICAL_IS_FROM_AI = 'LOGICAL_IS_FROM_AI',
  LOGICAL_IS_FROM_COMPONENT = 'LOGICAL_IS_FROM_COMPONENT',
  LOGICAL_IS_MAIN_TAG = 'LOGICAL_IS_MAIN_TAG',
  LOGICAL_OR = 'LOGICAL_OR',
  LOGICAL_SET = 'LOGICAL_SET',
  LOGICAL_SET_CHANNEL = 'LOGICAL_SET_CHANNEL',
  LOGICAL_SET_FILE_NAME = 'LOGICAL_SET_FILE_NAME',
  LOGICAL_SET_GLOBAL = 'LOGICAL_SET_GLOBAL',
  LOGICAL_SET_SERVER = 'LOGICAL_SET_SERVER',
  LOGICAL_SET_USER = 'LOGICAL_SET_USER',
  MATH = 'MATH',
  MATH_ABS = 'MATH_ABS',
  MATH_COS = 'MATH_COS',
  MATH_E = 'MATH_E',
  MATH_MAX = 'MATH_MAX',
  MATH_MIN = 'MATH_MIN',
  MATH_PI = 'MATH_PI',
  MATH_SIN = 'MATH_SIN',
  MATH_TAN = 'MATH_TAN',
  MEDIA = 'MEDIA',
  MEDIA_AUDIO = 'MEDIA_AUDIO',
  MEDIA_AUDIO_OR_VIDEO = 'MEDIA_AUDIO_OR_VIDEO',
  MEDIA_IMAGE = 'MEDIA_IMAGE',
  MEDIA_IMAGE_EDIT = 'MEDIA_IMAGE_EDIT',
  MEDIA_IMAGE_EDIT_URL = 'MEDIA_IMAGE_EDIT_URL',
  MEDIA_IMAGE_IMAGINE = 'MEDIA_IMAGE_IMAGINE',
  MEDIA_IMAGE_IMAGINE_URL = 'MEDIA_IMAGE_IMAGINE_URL',
  MEDIA_IMAGE_OR_VIDEO = 'MEDIA_IMAGE_OR_VIDEO',
  MEDIA_LIST = 'MEDIA_LIST',
  MEDIA_VIDEO = 'MEDIA_VIDEO',
  MEDIASCRIPT = 'MEDIASCRIPT',
  MEDIASCRIPT_MAYBE_URL = 'MEDIASCRIPT_MAYBE_URL',
  MEDIASCRIPT_URL = 'MEDIASCRIPT_URL',
  MESSAGE_CONTENT = 'MESSAGE_CONTENT',
  MESSAGE_LAST_ID = 'MESSAGE_LAST_ID',
  MESSAGE_RANDOM_ID = 'MESSAGE_RANDOM_ID',
  MESSAGE_USER_ID = 'MESSAGE_USER_ID',
  NOTSOSPACE_COMMUNITY_ID = 'NOTSOSPACE_COMMUNITY_ID',
  NOTSOSPACE_USER_ID = 'NOTSOSPACE_USER_ID',
  NOTSOSPACE_COMMUNITY_NAME = 'NOTSOSPACE_COMMUNITY_NAME',
  NOTSOSPACE_COMMUNITY_URL = 'NOTSOSPACE_COMMUNITY_URL',
  NOTSOSPACE_USER_NAME = 'NOTSOSPACE_USER_NAME',
  NOTSOSPACE_USER_HANDLE = 'NOTSOSPACE_USER_HANDLE',
  NOTSOSPACE_USER_URL = 'NOTSOSPACE_USER_URL',
  NSFW = 'NSFW',
  MUSIC_CONTROL = 'MUSIC_CONTROL',
  MUSIC_IDENTIFY = 'MUSIC_IDENTIFY',
  MUSIC_PLAY = 'MUSIC_PLAY',
  NSFW_FILTER = 'NSFW_FILTER',
  PAGE_JSON = 'PAGE_JSON',
  PLATFORM = 'PLATFORM',
  PREFIX = 'PREFIX',
  REPLY_CONTENT = 'REPLY_CONTENT',
  REPLY_USER_ID = 'REPLY_USER_ID',
  REQUEST = 'REQUEST',
  RNG_CHOOSE = 'RNG_CHOOSE',
  RNG_RANGE = 'RNG_RANGE',
  RNG_UUID = 'RNG_UUID',
  SEARCH_DUCKDUCKGO_IMAGES = 'SEARCH_DUCKDUCKGO_IMAGES',
  SEARCH_GOOGLE_IMAGES = 'SEARCH_GOOGLE_IMAGES',
  SEARCH_IMAGES = 'SEARCH_IMAGES',
  SEARCH_WEB = 'SEARCH_WEB',
  SEARCH_YOUTUBE = 'SEARCH_YOUTUBE',
  SETTINGS = 'SETTINGS',
  SETTINGS_SET_SERVER = 'SETTINGS_SET_SERVER',
  SETTINGS_SET_SERVER_AI_PERSONALITY = 'SETTINGS_SET_SERVER_AI_PERSONALITY',
  SETTINGS_SET_USER = 'SETTINGS_SET_USER',
  SETTINGS_SET_USER_AI_PERSONALITY = 'SETTINGS_SET_USER_AI_PERSONALITY',
  SETTINGS_SET_USER_LOCALE = 'SETTINGS_SET_USER_LOCALE',
  SETTINGS_SET_USER_TIMEZONE = 'SETTINGS_SET_USER_TIMEZONE',
  STRING_INDEX_OF = 'STRING_INDEX_OF',
  STRING_JSONIFY = 'STRING_JSONIFY',
  STRING_LENGTH = 'STRING_LENGTH',
  STRING_LOWER = 'STRING_LOWER',
  STRING_MARKUP_BOLD = 'STRING_MARKUP_BOLD',
  STRING_MARKUP_CODEBLOCK = 'STRING_MARKUP_CODEBLOCK',
  STRING_MARKUP_CODESTRING = 'STRING_MARKUP_CODESTRING',
  STRING_MARKUP_ESCAPE = 'STRING_MARKUP_ESCAPE',
  STRING_MARKUP_HEADER_BIG = 'STRING_MARKUP_HEADER_BIG',
  STRING_MARKUP_HEADER_MEDIUM = 'STRING_MARKUP_HEADER_MEDIUM',
  STRING_MARKUP_HEADER_SMALL = 'STRING_MARKUP_HEADER_SMALL',
  STRING_MARKUP_ITALICS = 'STRING_MARKUP_ITALICS',
  STRING_MARKUP_LIST_DOTTED = 'STRING_MARKUP_LIST_DOTTED',
  STRING_MARKUP_LIST_NUMBERED = 'STRING_MARKUP_LIST_NUMBERED',
  STRING_MARKUP_QUOTE = 'STRING_MARKUP_QUOTE',
  STRING_MARKUP_SPOILER = 'STRING_MARKUP_SPOILER',
  STRING_MARKUP_STRIKE = 'STRING_MARKUP_STRIKE',
  STRING_MARKUP_SUBTEXT = 'STRING_MARKUP_SUBTEXT',
  STRING_MARKUP_TIME = 'STRING_MARKUP_TIME',
  STRING_MARKUP_UNDERLINE = 'STRING_MARKUP_UNDERLINE',
  STRING_MARKUP_URL = 'STRING_MARKUP_URL',
  STRING_ONE_OF = 'STRING_ONE_OF',
  STRING_REPEAT = 'STRING_REPEAT',
  STRING_REPLACE = 'STRING_REPLACE',
  STRING_REVERSE = 'STRING_REVERSE',
  STRING_SUB = 'STRING_SUB',
  STRING_TRANSLATE = 'STRING_TRANSLATE',
  STRING_UPPER = 'STRING_UPPER',
  STRING_URL_ENCODE = 'STRING_URL_ENCODE',
  TAG = 'TAG',
  TAG_CONTENT = 'TAG_CONTENT',
  TAG_CREATE = 'TAG_CREATE',
  TAG_DELETE = 'TAG_DELETE',
  TAG_EDIT = 'TAG_EDIT',
  TAG_ID = 'TAG_ID',
  TAG_NAME = 'TAG_NAME',
  TAG_OWNER_ID = 'TAG_OWNER_ID',
  TEXT = 'TEXT',
  TEXT_FROM_HTML = 'TEXT_FROM_HTML',
  TIME_UNIX = 'TIME_UNIX',
  TIME_UNIX_FROM_SNOWFLAKE = 'TIME_UNIX_FROM_SNOWFLAKE',
  TIME_UNIX_SECONDS = 'TIME_UNIX_SECONDS',
  TRANSCRIBE = 'TRANSCRIBE',
  TRAVERSE_JSON = 'TRAVERSE_JSON',
  TYPE = 'TYPE',
  USER_AVATAR = 'USER_AVATAR',
  USER_DISCRIMINATOR = 'USER_DISCRIMINATOR',
  USER_ID = 'USER_ID',
  USER_MENTION = 'USER_MENTION',
  USER_NAME = 'USER_NAME',
  USER_NICK = 'USER_NICK',
  USER_RANDOM = 'USER_RANDOM',
  USER_RANDOM_ID = 'USER_RANDOM_ID',
  USER_RANDOM_ONLINE = 'USER_RANDOM_ONLINE',
  USER_RANDOM_ONLINE_ID = 'USER_RANDOM_ONLINE_ID',
  USER_RANDOM_ONLINE_TAG = 'USER_RANDOM_ONLINE_TAG',
  USER_RANDOM_TAG = 'USER_RANDOM_TAG',
  USER_STATUS = 'USER_STATUS',
  USER_TAG = 'USER_TAG',
  VARIABLES = 'VARIABLES',
  VARIABLES_CHANNEL = 'VARIABLES_CHANNEL',
  VARIABLES_GLOBAL = 'VARIABLES_GLOBAL',
  VARIABLES_SERVER = 'VARIABLES_SERVER',
  VARIABLES_USER = 'VARIABLES_USER',
}


export const TagFunctionsToString = Object.freeze({
  IGNORE: ['ignore'],
  NOTE: ['note'],

  [TagFunctions.AI]: ['ai'],
  [TagFunctions.AI_KNOWLEDGE_ADD]: ['ai.knowledge.add'],
  [TagFunctions.AI_KNOWLEDGE_DELETE]: ['ai.knowledge.delete'],
  [TagFunctions.AI_KNOWLEDGE_EDIT]: ['ai.knowledge.edit'],
  [TagFunctions.AI_LISTEN_STOP]: ['ai.listen.stop'],
  [TagFunctions.AI_MEMORY_ADD]: ['ai.memory.add'],
  [TagFunctions.AI_MEMORY_CLEAR]: ['ai.memory.clear'],
  [TagFunctions.AI_MEMORY_DELETE]: ['ai.memory.delete'],
  [TagFunctions.AI_MEMORY_EDIT]: ['ai.memory.edit'],
  [TagFunctions.API_AUDIO_IDENTIFY]: ['api.audio.identify'],
  [TagFunctions.API_CREATE_REMINDER]: ['api.create.reminder'],
  [TagFunctions.API_CREATE_REPORT]: ['api.create.report'],
  [TagFunctions.API_DELETE_REMINDER]: ['api.delete.reminder'],
  [TagFunctions.API_EDIT_REMINDER]: ['api.edit.reminder'],
  [TagFunctions.API_FETCH_COMMANDS]: ['api.fetch.commands'],
  [TagFunctions.API_FETCH_MUSIC]: ['api.fetch.music'],
  [TagFunctions.API_FETCH_REMINDERS]: ['api.fetch.reminders'],
  [TagFunctions.API_FETCH_TAGS]: ['api.fetch.tags'],
  [TagFunctions.API_INFO_INVITE]: ['api.info.invite'],
  [TagFunctions.API_SEARCH_DUCKDUCKGO_IMAGES]: ['api.search.duckduckgo.images'],
  [TagFunctions.API_SEARCH_IMAGES]: ['api.search.images'],
  [TagFunctions.API_SEARCH_IMGUR]: ['api.search.imgur'],
  [TagFunctions.API_SEARCH_REDDIT]: ['api.search.reddit'],
  [TagFunctions.API_SEARCH_STEAM]: ['api.search.steam'],
  [TagFunctions.API_SEARCH_TAGS]: ['api.search.tags'],
  [TagFunctions.API_SEARCH_URBAN]: ['api.search.urban'],
  [TagFunctions.API_SEARCH_WEB]: ['api.search.web'],
  [TagFunctions.API_SEARCH_WIKIHOW]: ['api.search.wikihow'],
  [TagFunctions.API_SEARCH_WOLFRAM_ALPHA]: ['api.search.wolframalpha'],
  [TagFunctions.API_UTILITIES_EXIF]: ['api.utilities.exif'],
  [TagFunctions.API_UTILITIES_LOCATIONS]: ['api.utilities.locations'],
  [TagFunctions.API_UTILITIES_QR_CREATE]: ['api.utilities.qr.create'],
  [TagFunctions.API_UTILITIES_QR_SCAN]: ['api.utilities.qr.scan'],
  [TagFunctions.API_UTILITIES_SCREENSHOT]: ['api.utilities.screenshot'],
  [TagFunctions.API_UTILITIES_WEATHER]: ['api.utilities.weather'],
  [TagFunctions.ARG]: ['arg'],
  [TagFunctions.ARG_SAFE]: ['argsafe'],
  [TagFunctions.ARGS]: ['args'],
  [TagFunctions.ARGS_LEN]: ['argslen'],
  [TagFunctions.ARGS_SAFE]: ['argssafe'],
  [TagFunctions.ATTACHMENT]: ['attachment', 'attach', 'file'],
  [TagFunctions.ATTACHMENT_LAST]: ['last_attachment', 'lastattachment', 'lattachment', 'lattach'],
  [TagFunctions.ATTACHMENT_SPOILER]: ['attachmentspoiler', 'attachspoiler', 'filespoiler'],
  [TagFunctions.ATTACHMENT_TEXT]: ['attachmenttext', 'attachtext', 'filetext'],
  [TagFunctions.ATTACHMENT_VOICE]: ['attachmentvoice', 'attachvoice', 'filevoice'],
  [TagFunctions.AVATAR]: ['avatar'],
  [TagFunctions.CHANNEL]: ['channel'],
  [TagFunctions.CHANNEL_ID]: ['channelid'],
  [TagFunctions.CHANNEL_MENTION]: ['channelmention'],
  [TagFunctions.CHANNEL_RANDOM]: ['randchannel'],
  [TagFunctions.CHANNEL_RANDOM_ID]: ['randchannelid'],
  [TagFunctions.CHANNEL_RANDOM_MENTION]: ['randchannelmention'],
  [TagFunctions.COMPONENT_JSON]: ['componentjson'],
  [TagFunctions.COMPONENTS_ON_TIMEOUT]: ['componentsontimeout'],
  [TagFunctions.EMBED_JSON]: ['embedjson'],
  [TagFunctions.ERROR]: ['error'],
  [TagFunctions.EVAL]: ['eval'],
  [TagFunctions.EVAL_SILENT]: ['evalsilent'],
  [TagFunctions.EXIT]: ['exit'],
  [TagFunctions.EXIT_SILENT]: ['exitsilent'],
  [TagFunctions.GUILD]: ['guild', 'server'],
  [TagFunctions.GUILD_COUNT]: ['guildcount', 'membercount', 'servercount'],
  [TagFunctions.GUILD_ID]: ['guildid', 'serverid', 'sid', 'gid'],
  [TagFunctions.IMAGE_INTERROGATE]: ['identify', 'interrogate'],
  [TagFunctions.IMAGE_OCR]: ['ocr'],
  [TagFunctions.INSERT_BRACKET_LEFT]: ['bracketleft'],
  [TagFunctions.INSERT_BRACKET_RIGHT]: ['bracketright'],
  [TagFunctions.INSERT_NEWLINE]: ['newline'],
  [TagFunctions.INSERT_SPLITTER_ARGUMENT]: ['splitterargument'],
  [TagFunctions.INSERT_SPLITTER_FUNCTION]: ['splitterfunction'],
  [TagFunctions.IS_DM]: ['isdm'],
  [TagFunctions.JSON_CHANNEL]: ['json.channel', 'channeljson'],
  [TagFunctions.JSON_GUILD]: ['json.guild'],
  [TagFunctions.JSON_MEMBER]: ['json.member'],
  [TagFunctions.JSON_MEMBER_OR_USER]: ['json.memberoruser'],
  [TagFunctions.JSON_MESSAGE]: ['json.message'],
  [TagFunctions.JSON_MESSAGE_REPLY]: ['json.messagereply'],
  [TagFunctions.JSON_ROLE]: ['json.role'],
  [TagFunctions.JSON_USER]: ['json.user', 'userjson'],
  [TagFunctions.LIMITS]: ['limits'],
  [TagFunctions.LOGICAL_AND]: ['and'],
  [TagFunctions.LOGICAL_DELETE]: ['delete'],
  [TagFunctions.LOGICAL_DELETE_CHANNEL]: ['deletechannel'],
  [TagFunctions.LOGICAL_DELETE_SERVER]: ['deleteserver'],
  [TagFunctions.LOGICAL_DELETE_USER]: ['deleteuser'],
  [TagFunctions.LOGICAL_FOR_EACH]: ['foreach'],
  [TagFunctions.LOGICAL_GET]: ['get'],
  [TagFunctions.LOGICAL_GET_CHANNEL]: ['getchannel'],
  [TagFunctions.LOGICAL_GET_FILE_NAME]: ['getfilename'],
  [TagFunctions.LOGICAL_GET_GLOBAL]: ['getglobal'],
  [TagFunctions.LOGICAL_GET_SERVER]: ['getserver'],
  [TagFunctions.LOGICAL_GET_USER]: ['getuser'],
  [TagFunctions.LOGICAL_INCLUDES]: ['includes'],
  [TagFunctions.LOGICAL_IF]: ['if'],
  [TagFunctions.LOGICAL_IF_ERROR]: ['iferror'],
  [TagFunctions.LOGICAL_IS_FROM_AI]: ['isfromai'],
  [TagFunctions.LOGICAL_IS_FROM_COMPONENT]: ['isfromcomponent'],
  [TagFunctions.LOGICAL_IS_MAIN_TAG]: ['ismaintag'],
  [TagFunctions.LOGICAL_OR]: ['or'],
  [TagFunctions.LOGICAL_SET]: ['set'],
  [TagFunctions.LOGICAL_SET_CHANNEL]: ['setchannel'],
  [TagFunctions.LOGICAL_SET_FILE_NAME]: ['setfilename'],
  [TagFunctions.LOGICAL_SET_GLOBAL]: ['setglobal'],
  [TagFunctions.LOGICAL_SET_SERVER]: ['setserver'],
  [TagFunctions.LOGICAL_SET_USER]: ['setuser'],
  [TagFunctions.MATH]: ['math'],
  [TagFunctions.MATH_ABS]: ['abs'],
  [TagFunctions.MATH_COS]: ['cos'],
  [TagFunctions.MATH_E]: ['e'],
  [TagFunctions.MATH_MAX]: ['max'],
  [TagFunctions.MATH_MIN]: ['min'],
  [TagFunctions.MATH_PI]: ['pi'],
  [TagFunctions.MATH_SIN]: ['sin'],
  [TagFunctions.MATH_TAN]: ['tan'],
  [TagFunctions.MEDIA]: ['media'],
  [TagFunctions.MEDIA_AUDIO]: ['audio'],
  [TagFunctions.MEDIA_AUDIO_OR_VIDEO]: ['av'],
  [TagFunctions.MEDIA_IMAGE]: ['image'],
  [TagFunctions.MEDIA_IMAGE_EDIT]: ['edit'],
  [TagFunctions.MEDIA_IMAGE_EDIT_URL]: ['editurl'],
  [TagFunctions.MEDIA_IMAGE_IMAGINE]: ['imagine'],
  [TagFunctions.MEDIA_IMAGE_IMAGINE_URL]: ['imagineurl'],
  [TagFunctions.MEDIA_IMAGE_OR_VIDEO]: ['iv'],
  [TagFunctions.MEDIA_LIST]: ['medialist', 'media.list'],
  [TagFunctions.MEDIASCRIPT]: ['mediascript', 'mscript', 'imagescript', 'iscript'],
  [TagFunctions.MEDIASCRIPT_MAYBE_URL]: ['mediascriptmaybeurl', 'mscriptmaybeurl', 'imagescriptmaybeurl', 'iscriptmaybeurl'],
  [TagFunctions.MEDIASCRIPT_URL]: ['mediascripturl', 'mscripturl', 'imagescripturl', 'iscripturl'],
  [TagFunctions.MEDIA_VIDEO]: ['video'],
  [TagFunctions.MESSAGE_CONTENT]: ['messagecontent'],
  [TagFunctions.MESSAGE_LAST_ID]: ['messagelastid'],
  [TagFunctions.MESSAGE_RANDOM_ID]: ['randmessageid'],
  [TagFunctions.MESSAGE_USER_ID]: ['messageuserid'],
  [TagFunctions.NOTSOSPACE_COMMUNITY_ID]: ['notsospace.community.id'],
  [TagFunctions.NOTSOSPACE_USER_ID]: ['notsospace.user.id'],
  [TagFunctions.NOTSOSPACE_COMMUNITY_NAME]: ['notsospace.community.name'],
  [TagFunctions.NOTSOSPACE_COMMUNITY_URL]: ['notsospace.community.url'],
  [TagFunctions.NOTSOSPACE_USER_NAME]: ['notsospace.user.name'],
  [TagFunctions.NOTSOSPACE_USER_HANDLE]: ['notsospace.user.handle'],
  [TagFunctions.NOTSOSPACE_USER_URL]: ['notsospace.user.url'],
  [TagFunctions.NSFW]: ['nsfw'],
  [TagFunctions.MUSIC_CONTROL]: ['music.control'],
  [TagFunctions.MUSIC_IDENTIFY]: ['music.identify'],
  [TagFunctions.MUSIC_PLAY]: ['music.play'],
  [TagFunctions.NSFW_FILTER]: ['nsfwfilter'],
  [TagFunctions.PAGE_JSON]: ['pagejson'],
  [TagFunctions.PLATFORM]: ['platform'],
  [TagFunctions.PREFIX]: ['prefix'],
  [TagFunctions.REPLY_CONTENT]: ['replycontent'],
  [TagFunctions.REPLY_USER_ID]: ['replyuserid'],
  [TagFunctions.REQUEST]: ['request'],
  [TagFunctions.RNG_CHOOSE]: ['choose'],
  [TagFunctions.RNG_RANGE]: ['range', 'random', 'rnd'],
  [TagFunctions.RNG_UUID]: ['uuid'],
  [TagFunctions.SEARCH_DUCKDUCKGO_IMAGES]: ['search.duckduckgo.images', 'search.ddg.images', 's.duckduckgo.images', 's.ddg.images'],
  [TagFunctions.SEARCH_GOOGLE_IMAGES]: ['search.google.images', 'search.g.images', 's.google.images', 's.g.images'],
  [TagFunctions.SEARCH_IMAGES]: ['search.images', 's.images'],
  [TagFunctions.SEARCH_WEB]: ['search.web', 's.web'],
  [TagFunctions.SEARCH_YOUTUBE]: ['search.youtube', 'search.yt', 's.youtube', 's.yt'],
  [TagFunctions.SETTINGS]: ['settings'],
  [TagFunctions.SETTINGS_SET_SERVER]: ['settings.set.server'],
  [TagFunctions.SETTINGS_SET_SERVER_AI_PERSONALITY]: ['settings.set.server.ai.personality'],
  [TagFunctions.SETTINGS_SET_USER]: ['settings.set.user'],
  [TagFunctions.SETTINGS_SET_USER_AI_PERSONALITY]: ['settings.set.user.ai.personality'],
  [TagFunctions.SETTINGS_SET_USER_LOCALE]: ['settings.set.user.locale'],
  [TagFunctions.SETTINGS_SET_USER_TIMEZONE]: ['settings.set.user.timezone'],
  [TagFunctions.STRING_INDEX_OF]: ['indexof'],
  [TagFunctions.STRING_JSONIFY]: ['jsonify'],
  [TagFunctions.STRING_LENGTH]: ['len', 'length'],
  [TagFunctions.STRING_LOWER]: ['lower'],
  [TagFunctions.STRING_MARKUP_BOLD]: ['markupbold'],
  [TagFunctions.STRING_MARKUP_CODEBLOCK]: ['code', 'markupcodeblock'],
  [TagFunctions.STRING_MARKUP_CODESTRING]: ['markupcodestring'],
  [TagFunctions.STRING_MARKUP_ESCAPE]: ['markupescape'],
  [TagFunctions.STRING_MARKUP_HEADER_BIG]: ['markupheaderbig'],
  [TagFunctions.STRING_MARKUP_HEADER_MEDIUM]: ['markupheadermedium'],
  [TagFunctions.STRING_MARKUP_HEADER_SMALL]: ['markupheadersmall'],
  [TagFunctions.STRING_MARKUP_ITALICS]: ['markupitalics'],
  [TagFunctions.STRING_MARKUP_LIST_DOTTED]: ['markuplistdotted'],
  [TagFunctions.STRING_MARKUP_LIST_NUMBERED]: ['markuplistnumbered'],
  [TagFunctions.STRING_MARKUP_QUOTE]: ['markupquote'],
  [TagFunctions.STRING_MARKUP_SPOILER]: ['markupspoiler'],
  [TagFunctions.STRING_MARKUP_STRIKE]: ['markupstrike'],
  [TagFunctions.STRING_MARKUP_SUBTEXT]: ['markupsubtext'],
  [TagFunctions.STRING_MARKUP_TIME]: ['markuptime'],
  [TagFunctions.STRING_MARKUP_UNDERLINE]: ['markupunderline'],
  [TagFunctions.STRING_MARKUP_URL]: ['markupurl'],
  [TagFunctions.STRING_ONE_OF]: ['oneof'],
  [TagFunctions.STRING_REPEAT]: ['repeat'],
  [TagFunctions.STRING_REPLACE]: ['replace', 'replaceregex'],
  [TagFunctions.STRING_REVERSE]: ['reverse'],
  [TagFunctions.STRING_SUB]: ['substring'],
  [TagFunctions.STRING_TRANSLATE]: ['translate'],
  [TagFunctions.STRING_UPPER]: ['upper'],
  [TagFunctions.STRING_URL_ENCODE]: ['url', 'urlencode'],
  [TagFunctions.TAG]: ['tag'],
  [TagFunctions.TAG_CONTENT]: ['tagcontent'],
  [TagFunctions.TAG_CREATE]: ['tag.create'],
  [TagFunctions.TAG_DELETE]: ['tag.delete'],
  [TagFunctions.TAG_EDIT]: ['tag.edit'],
  [TagFunctions.TAG_ID]: ['tagid'],
  [TagFunctions.TAG_NAME]: ['tagname'],
  [TagFunctions.TAG_OWNER_ID]: ['tagownerid'],
  [TagFunctions.TEXT]: ['download', 'text'],
  [TagFunctions.TEXT_FROM_HTML]: ['downloadfromhtml', 'textfromhtml'],
  [TagFunctions.TIME_UNIX]: ['unix'],
  [TagFunctions.TIME_UNIX_FROM_SNOWFLAKE]: ['unixsnowflake'],
  [TagFunctions.TIME_UNIX_SECONDS]: ['unixs'],
  [TagFunctions.TRANSCRIBE]: ['transcribe'],
  [TagFunctions.TRAVERSE_JSON]: ['traversejson'],
  [TagFunctions.TYPE]: ['type'],
  [TagFunctions.USER_AVATAR]: ['useravatar'],
  [TagFunctions.USER_DISCRIMINATOR]: ['userdiscriminator', 'userdiscrim', 'discrim'],
  [TagFunctions.USER_ID]: ['userid', 'id'],
  [TagFunctions.USER_MENTION]: ['usermention', 'mention'],
  [TagFunctions.USER_NAME]: ['username', 'name', 'user'],
  [TagFunctions.USER_NICK]: ['usernick', 'nick'],
  [TagFunctions.USER_RANDOM]: ['randomuser', 'randuser'],
  [TagFunctions.USER_RANDOM_ID]: ['randomuserid', 'randuserid'],
  [TagFunctions.USER_RANDOM_ONLINE]: ['randomonline', 'randonline'],
  [TagFunctions.USER_RANDOM_ONLINE_ID]: ['randomonlineid', 'randonlineid'],
  [TagFunctions.USER_RANDOM_ONLINE_TAG]: ['randomonlinetag', 'randonlinetag'],
  [TagFunctions.USER_RANDOM_TAG]: ['randomusertag', 'randusertag'],
  [TagFunctions.USER_STATUS]: ['userstatus'],
  [TagFunctions.USER_TAG]: ['usertag'],
  [TagFunctions.VARIABLES]: ['variables'],
  [TagFunctions.VARIABLES_CHANNEL]: ['variableschannel'],
  [TagFunctions.VARIABLES_GLOBAL]: ['variablesglobal'],
  [TagFunctions.VARIABLES_SERVER]: ['variablesserver'],
  [TagFunctions.VARIABLES_USER]: ['variablesuser'],
});

// name -> function, built once. this used to scan every function's names on every call
const TAG_FUNCTION_BY_NAME: Map<string, TagFunctions> = (() => {
  const map = new Map<string, TagFunctions>();
  for (let TAG_FUNCTION of Object.values(TagFunctions)) {
    for (let name of TagFunctionsToString[TAG_FUNCTION]) {
      if (!map.has(name)) {
        map.set(name, TAG_FUNCTION);
      }
    }
  }
  return map;
})();

export function getTagFunctionByName(name: string): TagFunctions | undefined {
  return TAG_FUNCTION_BY_NAME.get(name);
}

// functions that get their argument unparsed and parse (only the parts they need of) it themselves, like {if}'s
// branches. the parser used to check every one of these by name before looking a function up
const RAW_ARGUMENT_FUNCTIONS: ReadonlySet<TagFunctions> = new Set([
  TagFunctions.COMPONENT_JSON,
  TagFunctions.COMPONENTS_ON_TIMEOUT,
  TagFunctions.EVAL_SILENT,
  TagFunctions.LOGICAL_AND,
  TagFunctions.LOGICAL_FOR_EACH,
  TagFunctions.LOGICAL_GET,
  TagFunctions.LOGICAL_GET_CHANNEL,
  TagFunctions.LOGICAL_GET_GLOBAL,
  TagFunctions.LOGICAL_GET_SERVER,
  TagFunctions.LOGICAL_GET_USER,
  TagFunctions.LOGICAL_IF,
  TagFunctions.LOGICAL_IF_ERROR,
  TagFunctions.LOGICAL_INCLUDES,
  TagFunctions.LOGICAL_OR,
  TagFunctions.LOGICAL_SET,
  TagFunctions.LOGICAL_SET_CHANNEL,
  TagFunctions.LOGICAL_SET_FILE_NAME,
  TagFunctions.LOGICAL_SET_GLOBAL,
  TagFunctions.LOGICAL_SET_SERVER,
  TagFunctions.LOGICAL_SET_USER,
  TagFunctions.RNG_CHOOSE,
  TagFunctions.STRING_INDEX_OF,
  TagFunctions.STRING_SUB,
]);


export enum TagSettings {
  AI_MODEL = 'AI_MODEL',
  AI_PERSONALITY = 'AI_PERSONALITY',
  ALLOW_COMPONENT_EXECUTIONS_FROM_EVERYONE = 'ALLOW_COMPONENT_EXECUTIONS_FROM_EVERYONE',
  DISPLAY_MEDIA_AS_NATIVE = 'DISPLAY_MEDIA_AS_NATIVE',
  MEDIA_AV_FALLBACK = 'MEDIA_AV_FALLBACK',
  MEDIA_IV_FALLBACK = 'MEDIA_IV_FALLBACK',
  ML_IMAGINE_DO_NOT_ERROR = 'ML_IMAGINE_DO_NOT_ERROR',
  ML_IMAGINE_MODEL = 'ML_IMAGINE_MODEL',
}


// the user settings {settings.set.user} can change, the locale/timezone/ai personality have their own functions
export enum TagUserSettings {
  AI_MEMORY = 'AI_MEMORY',
  AI_MODEL = 'AI_MODEL',
  APP_COMMAND_RESPONSE_TYPE = 'APP_COMMAND_RESPONSE_TYPE',
  DOWNLOAD_QUALITY = 'DOWNLOAD_QUALITY',
  FALLBACKS_MEDIA_IMAGE = 'FALLBACKS_MEDIA_IMAGE',
  FILE_UPLOAD_THRESHOLD = 'FILE_UPLOAD_THRESHOLD',
  FILE_UPLOAD_TYPE = 'FILE_UPLOAD_TYPE',
  FILE_VANITY = 'FILE_VANITY',
  IMAGINE_MODEL = 'IMAGINE_MODEL',
  MEDIA_FONT = 'MEDIA_FONT',
  RESPONSE_DISPLAY = 'RESPONSE_DISPLAY',
  SEARCH_PROVIDER_IMAGES = 'SEARCH_PROVIDER_IMAGES',
  SEARCH_PROVIDER_WEB = 'SEARCH_PROVIDER_WEB',
  TTS_VOICE = 'TTS_VOICE',
  UNITS = 'UNITS',
}

// how a setting's value is read from and written as text, shared by {settings.set.user} and {settings.set.server}
interface TagSettingValue {
  parse: (value: string, context: Command.Context | Interaction.InteractionContext) => any | Promise<any>,
  text: (value: any, context: Command.Context | Interaction.InteractionContext) => string | Promise<string>,
}

interface TagUserSetting extends TagSettingValue {
  // what `clear` saves
  cleared: any,
  field: keyof RestResponsesRaw.UserSettings,
  option: keyof RestOptions.EditUserSettings,
}

function createEnumUserSetting(
  field: keyof RestResponsesRaw.UserSettings,
  option: keyof RestOptions.EditUserSettings,
  enumObject: Record<string, string | number>,
  cleared: null | string | number,
  descriptions?: Record<string, string>,
): TagUserSetting {
  return {cleared, field, option, ...createEnumSetting(enumObject, descriptions)};
}

function createEnumSetting(enumObject: Record<string, string | number>, descriptions?: Record<string, string>): TagSettingValue {
  // numeric enums also map their values back to their names, only keep the names
  const choices = Object.fromEntries(Object.entries(enumObject).filter(([key]) => isNaN(Number(key))));
  const search = Parameters.oneOf({choices, descriptions});
  return {
    parse: (value, context) => {
      // exact names/values first, the fuzzy search can rank a close one higher
      const lower = value.toLowerCase();
      const exact = Object.entries(choices).find(([key, x]) => key.toLowerCase() === lower || String(x).toLowerCase() === lower);
      return (exact) ? exact[1] : search(value, context);
    },
    // numeric settings output their name, string ones their value
    text: (value) => {
      if (value === null || value === undefined) {
        return '';
      }
      if (typeof(value) === 'number') {
        const entry = Object.entries(choices).find(([key, x]) => x === value);
        return (entry) ? entry[0] : String(value);
      }
      return String(value);
    },
  };
}

const AI_MEMORY_ON = ['on', 'true', 'yes', 'y', '+', 'enable', 'enabled'];
const AI_MEMORY_OFF = ['off', 'false', 'no', 'n', '-', 'disable', 'disabled'];

const TAG_USER_SETTINGS: Record<TagUserSettings, TagUserSetting> = {
  [TagUserSettings.AI_MEMORY]: {
    // saved as disabled, but read and written as ON/OFF
    cleared: false,
    field: 'ml_llm_memory_disabled',
    option: 'mlLLMMemoryDisabled',
    parse: (value) => {
      const lower = value.toLowerCase();
      if (AI_MEMORY_ON.includes(lower)) {
        return false;
      }
      if (AI_MEMORY_OFF.includes(lower)) {
        return true;
      }
      throw new TagError('`AI_MEMORY` must be `on` or `off`');
    },
    text: (value) => (value) ? 'OFF' : 'ON',
  },
  [TagUserSettings.AI_MODEL]: createEnumUserSetting('ml_llm_model', 'mlLLMModel', TagGenerationModels, null, TagGenerationModelsToText),
  [TagUserSettings.APP_COMMAND_RESPONSE_TYPE]: createEnumUserSetting(
    'application_command_response_type',
    'applicationCommandResponseType',
    UserSettingsApplicationCommandResponseTypes,
    UserSettingsApplicationCommandResponseTypes.AUTOMATIC,
  ),
  [TagUserSettings.DOWNLOAD_QUALITY]: createEnumUserSetting('download_quality', 'downloadQuality', DownloadQualities, null),
  [TagUserSettings.FALLBACKS_MEDIA_IMAGE]: createEnumUserSetting(
    'fallbacks_media_image',
    'fallbacksMediaImage',
    UserSettingsFallbacksMediaImageTypes,
    UserSettingsFallbacksMediaImageTypes.SEARCH_GOOGLE_IMAGES,
  ),
  [TagUserSettings.FILE_UPLOAD_THRESHOLD]: createEnumUserSetting(
    'file_upload_threshold',
    'fileUploadThreshold',
    UserSettingsUploadThresholdTypes,
    UserSettingsUploadThresholdTypes.EXCEEDS_DISCORD_LIMIT,
  ),
  [TagUserSettings.FILE_UPLOAD_TYPE]: createEnumUserSetting('file_upload_type', 'fileUploadType', UserSettingsUploadTypes, UserSettingsUploadTypes.AUTOMATIC),
  [TagUserSettings.FILE_VANITY]: {
    // the api checks the format
    cleared: null,
    field: 'file_upload_vanity',
    option: 'vanity',
    parse: (value) => value.slice(0, 64),
    text: (value) => value || '',
  },
  [TagUserSettings.IMAGINE_MODEL]: createEnumUserSetting('ml_diffusion_model', 'mlDiffusionModel', MLDiffusionModels, null, MLDiffusionModelsToText),
  // cleared follows the server's setting
  [TagUserSettings.MEDIA_FONT]: {
    cleared: null,
    field: 'media_font',
    option: 'mediaFont',
    parse: (value, context) => parseMediaFontSetting(value, context, 'user'),
    text: (value) => value || '',
  },
  // cleared follows the server's setting
  [TagUserSettings.RESPONSE_DISPLAY]: createEnumUserSetting('response_display', 'responseDisplay', UserSettingsResponseDisplayTypes, null),
  // cleared follows the server's setting, then the default (Google for images, DuckDuckGo for web)
  [TagUserSettings.SEARCH_PROVIDER_IMAGES]: createEnumUserSetting(
    'search_provider_images',
    'searchProviderImages',
    UserSettingsSearchProviders,
    null,
    SearchProvidersText,
  ),
  [TagUserSettings.SEARCH_PROVIDER_WEB]: createEnumUserSetting(
    'search_provider_web',
    'searchProviderWeb',
    UserSettingsSearchProviders,
    null,
    SearchProvidersText,
  ),
  [TagUserSettings.TTS_VOICE]: {
    // the api saves cloned voices as `CLONED_<id>`, NotSoAI only knows them by name
    cleared: null,
    field: 'tts_voice',
    option: 'ttsVoice',
    parse: async (value, context) => {
      const lower = value.toLowerCase();
      const cloned = (await fetchTTSVoicesSafe(context)).find((voice) => voice.name.toLowerCase() === lower);
      return (cloned) ? `${CLONED_TTS_VOICE_PREFIX}${cloned.id}` : TTS_VOICE_BUILT_IN.parse(value, context);
    },
    text: async (value, context) => {
      if (typeof(value) === 'string' && value.startsWith(CLONED_TTS_VOICE_PREFIX)) {
        const id = value.slice(CLONED_TTS_VOICE_PREFIX.length);
        const cloned = (await fetchTTSVoicesSafe(context)).find((voice) => voice.id === id);
        return (cloned) ? cloned.name : value;
      }
      return TTS_VOICE_BUILT_IN.text(value, context);
    },
  },
  [TagUserSettings.UNITS]: createEnumUserSetting('units', 'units', MeasurementUnits, null),
};

// the Default Font settings: a bundled font or one of their own saved fonts (or the server's for the server setting)
async function parseMediaFontSetting(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
  scope: 'guild' | 'user',
): Promise<string> {
  const font = await Parameters.mediaFont(value, context, scope);
  if (!font) {
    throw new TagError(`Unknown font \`${value.slice(0, 64)}\``);
  }
  return font;
}

const CLONED_TTS_VOICE_PREFIX = `${TTSVoices.CLONED}_`;
// `CLONED` alone isn't a voice you can save
const TTS_VOICE_BUILT_IN = createEnumSetting(
  Object.fromEntries(Object.entries(TTSVoices).filter(([key]) => key !== TTSVoices.CLONED)),
  TTSVoicesToText,
);

// their cloned voices (anyone can clone now), a failed fetch just leaves the built-in ones
async function fetchTTSVoicesSafe(context: Command.Context | Interaction.InteractionContext): Promise<Array<{id: string, name: string}>> {
  try {
    const user = await UserStore.getOrFetch(context, context.userId);
    if (!user) {
      return [];
    }
    return (await fetchUserVoices(context, user.id)).voices;
  } catch(error) {
    return [];
  }
}


// the server settings {settings.set.server} can change, `clear` always goes back to each user's setting/the default
export enum TagServerSettings {
  AI_MODEL = 'AI_MODEL',
  AI_PERSONALITY = 'AI_PERSONALITY',
  IMAGINE_MODEL = 'IMAGINE_MODEL',
  LOCALE = 'LOCALE',
  MEDIA_FONT = 'MEDIA_FONT',
  RESPONSE_DISPLAY = 'RESPONSE_DISPLAY',
  SEARCH_PROVIDER_IMAGES = 'SEARCH_PROVIDER_IMAGES',
  SEARCH_PROVIDER_WEB = 'SEARCH_PROVIDER_WEB',
  TIMEZONE = 'TIMEZONE',
}

interface TagServerSetting extends TagSettingValue {
  get: (settings: CommunitySettings) => any,
  option: keyof RestOptions.EditGuildSettings,
}

function createEnumServerSetting(
  option: keyof RestOptions.EditGuildSettings,
  get: (settings: CommunitySettings) => any,
  enumObject: Record<string, string | number>,
  descriptions?: Record<string, string>,
): TagServerSetting {
  return {get, option, ...createEnumSetting(enumObject, descriptions)};
}

const TAG_SERVER_SETTINGS: Record<TagServerSettings, TagServerSetting> = {
  [TagServerSettings.AI_MODEL]: createEnumServerSetting(
    'mlLLMModel',
    (settings) => settings.settings.mlLLMModel,
    TagGenerationModels,
    TagGenerationModelsToText,
  ),
  [TagServerSettings.AI_PERSONALITY]: {
    // the api censors it
    get: (settings) => settings.settings.mlLLMPersonality,
    option: 'mlLLMPersonality',
    parse: (value) => value.slice(0, 1024),
    text: (value) => value || '',
  },
  [TagServerSettings.IMAGINE_MODEL]: createEnumServerSetting(
    'mlDiffusionModel',
    (settings) => settings.settings.mlDiffusionModel,
    MLDiffusionModels,
    MLDiffusionModelsToText,
  ),
  [TagServerSettings.LOCALE]: {
    get: (settings) => settings.locale,
    option: 'locale',
    parse: (value, context) => Parameters.locale(value, context),
    text: (value) => value || '',
  },
  [TagServerSettings.MEDIA_FONT]: {
    get: (settings) => settings.settings.mediaFont,
    option: 'mediaFont',
    parse: (value, context) => parseMediaFontSetting(value, context, 'guild'),
    text: (value) => value || '',
  },
  [TagServerSettings.RESPONSE_DISPLAY]: createEnumServerSetting(
    'responseDisplay',
    (settings) => settings.settings.responseDisplay,
    GuildSettingsResponseDisplayTypes,
  ),
  [TagServerSettings.SEARCH_PROVIDER_IMAGES]: createEnumServerSetting(
    'searchProviderImages',
    (settings) => settings.settings.searchProviderImages,
    UserSettingsSearchProviders,
    SearchProvidersText,
  ),
  [TagServerSettings.SEARCH_PROVIDER_WEB]: createEnumServerSetting(
    'searchProviderWeb',
    (settings) => settings.settings.searchProviderWeb,
    UserSettingsSearchProviders,
    SearchProvidersText,
  ),
  [TagServerSettings.TIMEZONE]: {
    get: (settings) => settings.timezone,
    option: 'timezone',
    parse: (value) => {
      const timezone = resolveTimezone(value);
      if (!timezone) {
        throw new TagError(`Unknown timezone \`${value.slice(0, 64)}\`, use an IANA name like \`America/New_York\``);
      }
      return timezone;
    },
    text: (value) => value || '',
  },
};


// {api.search.web}/{api.search.images}/{search.web}/{search.images} use the user's provider, then the server's, then
// the default, like `/search web` and `/search images`. every provider is cut down to the same few fields
export interface TagSearchResults<T> {
  provider: string,
  results: Array<T>,
}

export interface TagSearchWebResult {
  description: string,
  title: string,
  url: string,
}

export interface TagSearchImageResult {
  // the image itself
  image: string,
  title: string,
  // the page it's on
  url: string,
}

// what `{api.search.*}` outputs, `{search.*}` picks from every result
const MAX_TAG_SEARCH_RESULTS = 10;

async function searchWebWithProvider(
  context: Command.Context | Interaction.InteractionContext,
  query: string,
): Promise<TagSearchResults<TagSearchWebResult>> {
  const { provider } = await getSearchProvider(context, 'web');
  const safe = DefaultParameters.safe(context);
  let results: Array<TagSearchWebResult>;
  switch (provider) {
    case UserSettingsSearchProviders.BING: results = (await searchBing(context, {query, safe})).results; break;
    case UserSettingsSearchProviders.GOOGLE: results = (await searchGoogle(context, {query, safe})).results; break;
    case UserSettingsSearchProviders.YANDEX: results = (await searchYandex(context, {query, safe})).results; break;
    default: results = (await searchDuckDuckGo(context, {query, safe})).results;
  }
  return {
    provider: UserSettingsSearchProviders[provider],
    results: results.map((x) => ({description: x.description, title: x.title, url: x.url})),
  };
}

async function searchImagesWithProvider(
  context: Command.Context | Interaction.InteractionContext,
  query: string,
): Promise<TagSearchResults<TagSearchImageResult>> {
  const { provider } = await getSearchProvider(context, 'images');
  const safe = DefaultParameters.safe(context);
  let results: Array<TagSearchImageResult>;
  switch (provider) {
    case UserSettingsSearchProviders.BING: {
      const response = await searchBingImages(context, {query, safe});
      results = response.results.map((x) => ({image: x.image.url, title: x.header, url: x.url}));
    }; break;
    case UserSettingsSearchProviders.DUCK_DUCK_GO: {
      const response = await searchDuckDuckGoImages(context, {query, safe});
      results = response.results.map((x) => ({image: x.image.url, title: x.header, url: x.url}));
    }; break;
    case UserSettingsSearchProviders.YANDEX: {
      const response = await searchYandexImages(context, {query, safe});
      results = response.results.map((x) => ({image: x.image.url, title: x.header, url: x.url}));
    }; break;
    default: {
      const response = await searchGoogleImages(context, {query, safe});
      results = response.map((x) => ({image: x.imageUrl, title: x.header, url: x.url}));
    };
  }
  return {provider: UserSettingsSearchProviders[provider], results};
}

type TagResultsCaches = TagVariables[PrivateVariables.RESULTS];
type TagResultsCacheKey = Exclude<
  keyof TagResultsCaches,
  | TagFunctions.AI
  | TagFunctions.AI_KNOWLEDGE_ADD
  | TagFunctions.AI_MEMORY_ADD
  | TagFunctions.API_CREATE_REPORT
  | TagFunctions.MUSIC_CONTROL
  | TagFunctions.MUSIC_PLAY
  | TagFunctions.TAG_CREATE
  | TagFunctions.TAG_EDIT
>;

// a function's responses this execution, by query. no prototype, `{api.search.web:constructor}` found
// `Object.prototype.constructor` in a plain `{}` and used it as the response
function getResultsCache<K extends TagResultsCacheKey>(tag: TagResult, key: K): NonNullable<TagResultsCaches[K]> {
  const results = tag.variables[PrivateVariables.RESULTS];
  if (!results[key]) {
    results[key] = Object.create(null);
  }
  return results[key]!;
}

// shared by the json and single result versions so `{api.search.web:cat}{search.web:cat}` is one request
async function fetchTagSearchResults<T>(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  kind: TagFunctions.API_SEARCH_IMAGES | TagFunctions.API_SEARCH_WEB,
  query: string,
): Promise<TagSearchResults<T>> {
  const cachedResults = getResultsCache(tag, kind) as Record<string, TagSearchResults<any>>;
  if (!(query in cachedResults)) {
    increaseNetworkRequests(tag);
    cachedResults[query] = await withDeadline<TagSearchResults<any>>(context, tag, () => {
      return (kind === TagFunctions.API_SEARCH_WEB) ? searchWebWithProvider(context, query) : searchImagesWithProvider(context, query);
    });
  }
  return cachedResults[query];
}

// `{search.web:2|cat}` -> `[2, 'cat']`, no number (or `random`) picks a random one
function parseTagSearchPage(arg: string): [number, string] {
  let page = -1;
  if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
    const firstSplitter = arg.indexOf(TagSymbols.SPLITTER_ARGUMENT);
    const firstValue = arg.slice(0, firstSplitter).trim().toLowerCase() || '0';
    if (firstValue === 'random' || !isNaN(firstValue as any)) {
      page = (firstValue === 'random') ? -1 : (parseInt(firstValue) || 0);
      arg = arg.slice(firstSplitter + 1);
    }
  }
  return [page, arg];
}

function pickTagSearchResult<T>(results: Array<T>, page: number): T | undefined {
  // past the end gives the last result
  page = Math.min(page, results.length - 1);
  if (page === -1) {
    page = Math.floor(Math.random() * results.length);
  }
  return results[Math.max(page, 0)];
}

// the member who asked NotSoAI needs Manage Server, the same as `/server set`
function canManageServer(context: Command.Context | Interaction.InteractionContext): boolean {
  return context.user.isClientOwner || (!!context.member && context.member.can(Permissions.MANAGE_GUILD));
}

async function setServerSetting(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  settingText: string,
  valueText: string,
): Promise<boolean> {
  if (!context.guildId) {
    throw new TagError('Server settings can only be changed in a server');
  }
  // reading needs it too, the server's ai personality isn't for every member
  if (!canManageServer(context)) {
    throw new TagError('You need the Manage Server permission to read or change this server\'s settings');
  }

  // `ai model` and `ai-model` work too
  const name = settingText.trim().toUpperCase().replace(/[\s.-]+/g, '_');
  if (name && !(name in TagServerSettings)) {
    throw new TagError(`Unknown server setting \`${settingText.trim().slice(0, 64)}\`, must be one of ${Object.values(TagServerSettings).join(', ')}`);
  }

  const oldSettings = await withDeadline(context, tag, () => CommunitySettingsStore.getOrFetch(context, context.guildId!));
  if (!oldSettings) {
    throw new Error('Error fetching this server\'s settings');
  }

  if (!name) {
    const settings: Record<string, string> = {};
    for (const [key, setting] of Object.entries(TAG_SERVER_SETTINGS)) {
      settings[key] = await setting.text(setting.get(oldSettings), context);
    }
    tag.text += JSON.stringify(settings);
    return true;
  }

  const setting = TAG_SERVER_SETTINGS[name as TagServerSettings];
  const value = valueText.trim();
  if (!value) {
    tag.text += await setting.text(setting.get(oldSettings), context);
    return true;
  }

  // every server setting clears to null, which falls back to each user's own setting and then the default
  const newValue = (value.toLowerCase() === 'clear') ? null : await setting.parse(value, context);
  const oldValue = setting.get(oldSettings);
  if ((oldValue ?? null) === newValue) {
    tag.text += String(false);
  } else {
    increaseNetworkRequests(tag);
    await withDeadline(context, tag, () => editGuildSettings(context, context.guildId!, {[setting.option]: newValue}));
    tag.text += String(true);
  }
  return true;
}


export interface TagVariables {
  [PrivateVariables.AI_EXECUTIONS]: number,
  [PrivateVariables.AI_PROMPT_UNTRUSTED]: number,
  // how many times NotSoAI asked the user to confirm this run, -1 once they cancelled one (it stops asking)
  [PrivateVariables.AI_CONFIRMATIONS]: number,
  [PrivateVariables.AI_WRITES_BLOCKED]: number,
  [PrivateVariables.AI_WRITES_DECLINED]: number,
  [PrivateVariables.API_MANIPULATIONS]: number,
  [PrivateVariables.ARGS]: Array<string>,
  [PrivateVariables.ARGS_STRING]: string,
  [PrivateVariables.COMPONENT_EXECUTIONS]: number,
  [PrivateVariables.DEADLINE]: number,
  [PrivateVariables.FILE_SIZE]: number,
  [PrivateVariables.FUNCTION_CALLS]: number,
  [PrivateVariables.IS_FROM_AI]: number,
  [PrivateVariables.IS_FROM_CHILD_PARSING]: number,
  [PrivateVariables.ITERATIONS_REMAINING]: number,
  [PrivateVariables.NETWORK_REQUESTS]: number,
  [PrivateVariables.NETWORK_REQUESTS_ML]: number,
  [PrivateVariables.NETWORK_REQUESTS_SAFETY]: number,
  [PrivateVariables.PARENT_TAG_ID]: string,
  [PrivateVariables.RESULTS]: {
    [TagFunctions.AI]?: RestResponsesRaw.GenerateTag,
    // how many times NotSoAI changed the server's knowledge this execution
    [TagFunctions.AI_KNOWLEDGE_ADD]?: number,
    // every change to the ai's memory this execution, for the limit and the receipt under NotSoAI's reply
    [TagFunctions.AI_MEMORY_ADD]?: AIMemoryChanges,
    [TagFunctions.API_AUDIO_IDENTIFY]?: Record<string, Array<Record<string, any>>>,
    // the report NotSoAI sent this execution, it can only send one
    [TagFunctions.API_CREATE_REPORT]?: string,
    [TagFunctions.API_INFO_INVITE]?: Record<string, Record<string, any>>,
    [TagFunctions.API_SEARCH_DUCKDUCKGO_IMAGES]?: Record<string, RestResponsesRaw.SearchDuckDuckGoImages>,
    [TagFunctions.API_SEARCH_IMAGES]?: Record<string, TagSearchResults<TagSearchImageResult>>,
    [TagFunctions.API_SEARCH_IMGUR]?: Record<string, RestResponsesRaw.SearchImgur>,
    [TagFunctions.API_SEARCH_REDDIT]?: Record<string, {results: Array<Record<string, any>>}>,
    [TagFunctions.API_SEARCH_STEAM]?: Record<string, RestResponsesRaw.SearchSteam>,
    [TagFunctions.API_SEARCH_TAGS]?: Record<string, {count: number, tags: Array<Record<string, any>>}>,
    [TagFunctions.API_SEARCH_URBAN]?: Record<string, RestResponsesRaw.SearchUrbanDictionary>,
    [TagFunctions.API_SEARCH_WEB]?: Record<string, TagSearchResults<TagSearchWebResult>>,
    [TagFunctions.API_SEARCH_WIKIHOW]?: Record<string, RestResponsesRaw.SearchWikihow>,
    [TagFunctions.API_SEARCH_WOLFRAM_ALPHA]?: Record<string, any>,
    [TagFunctions.API_UTILITIES_EXIF]?: Record<string, Record<string, any>>,
    [TagFunctions.API_UTILITIES_LOCATIONS]?: Record<string, RestResponsesRaw.UtilitiesLocations>,
    [TagFunctions.API_UTILITIES_WEATHER]?: Record<string, RestResponsesRaw.UtilitiesWeather>,
    // how many times NotSoAI controlled the music this execution
    [TagFunctions.MUSIC_CONTROL]?: number,
    // the playing link's songs by `url@second`, {music.identify}
    [TagFunctions.MUSIC_IDENTIFY]?: Record<string, Array<Record<string, any>>>,
    // how many times NotSoAI queued music this execution
    [TagFunctions.MUSIC_PLAY]?: number,
    // what it queued, posted under a voice reply (its spoken line isn't in the text channel)
    [PrivateVariables.AI_MUSIC_PLAYED]?: Array<AIMusicPlayed>,
    [TagFunctions.SEARCH_GOOGLE_IMAGES]?: Record<string, RestResponses.SearchGoogleImages>,
    [TagFunctions.SEARCH_YOUTUBE]?: Record<string, RestResponsesRaw.SearchYoutube>,
    // the tag NotSoAI created this execution, it can only make one
    [TagFunctions.TAG_CREATE]?: string,
    // how many of the command user's tags NotSoAI edited or deleted this execution
    [TagFunctions.TAG_EDIT]?: number,
  },
  [PrivateVariables.SETTINGS]: {
    [TagSettings.AI_MODEL]?: string,
    [TagSettings.AI_PERSONALITY]?: string,
    [TagSettings.ALLOW_COMPONENT_EXECUTIONS_FROM_EVERYONE]?: boolean,
    [TagSettings.DISPLAY_MEDIA_AS_NATIVE]?: boolean,
    [TagSettings.MEDIA_AV_FALLBACK]?: TagFunctions.SEARCH_YOUTUBE,
    [TagSettings.MEDIA_IV_FALLBACK]?: TagFunctions.MEDIA_IMAGE_IMAGINE_URL | TagFunctions.SEARCH_DUCKDUCKGO_IMAGES | TagFunctions.SEARCH_GOOGLE_IMAGES,
    [TagSettings.ML_IMAGINE_DO_NOT_ERROR]?: boolean,
    [TagSettings.ML_IMAGINE_MODEL]?: MLDiffusionModels,
  },
  [PrivateVariables.TAG_EXECUTIONS]: number,
  [key: string]: number | string | Array<string> | Record<string, any>,
}

// why NotSoAI asks before a function runs: someone else's text was in its prompt, or it can't be undone
export enum AIConfirmReasons {
  DESTRUCTIVE = 'DESTRUCTIVE',
  UNTRUSTED = 'UNTRUSTED',
}

// shows `call` (the function exactly as it'll run) to the command user and resolves with whether they allowed it
export type AIConfirmAction = (call: string, reason: AIConfirmReasons) => Promise<boolean>;

export interface TagContext {
  // functions that error instead of running, for callers that run user scripts somewhere tags normally can't (like nick-mass)
  blockedFunctions?: ReadonlySet<TagFunctions>,
  // whether code blocks (`{js:...}`, `{py:...}`) error instead of running
  blocksCode?: boolean,
  // the ids of the memories NotSoAI's prompt listed (`GenerateTag.memory_ids`), `{ai.memory.edit:N}` changes the one at
  // N by id since positions shift (an earlier delete in the same reply, or one on the dashboard meanwhile)
  aiMemoryIds?: ReadonlyArray<string>,
  // the same for the server knowledge it listed (`GenerateTag.knowledge_ids`), `{ai.knowledge.delete:N}` and
  // `{ai.knowledge.edit:N|...}`: `{ai.knowledge.delete:1}{ai.knowledge.delete:2}` removes the prompt's first and second,
  // not the first and the one that moved up into second
  aiKnowledgeIds?: ReadonlyArray<string>,
  // NotSoAI's reply can ask the command user before some functions run (`confirmAIAction`), only `tag generate` has one
  confirmAction?: AIConfirmAction,
  // the tag being run is a verified directory listing (staff reviewed it), it gets premium limits like a premium user's
  // run would. Tags it calls share the caller's context, so only the tag that was run decides
  directoryVerified?: boolean,
  mathWorker?: MathSession,
  // who `{user}`, `{nick}`, `{id}` and the other user functions describe when given no argument, instead of whoever ran it
  targetMember?: Structures.Member,
}

export interface TagResultComponents {
  components: Array<any>,
  onTimeout?: string,
}

export interface TagResult {
  components: TagResultComponents | null,
  context: TagContext,
  embeds: Array<Embed>,
  files: Array<{
    buffer: null | string | Buffer,
    deleted?: boolean,
    description?: string,
    durationSecs?: number,
    filename: string,
    // the api's response this file came from (without the base64 value, that's `buffer`), so the reply can use its metadata
    response?: RestResponsesRaw.FileResponse,
    spoiler?: boolean,
    waveform?: string,
    url: string,
  }>,
  limits: TagLimits,
  pages: Array<PageObject & {filenames?: Array<string>}>,
  replacement: string | null,
  text: string,
  // for error messages, in the language of whoever is running the tag
  translate: Translator['translate'],
  // whether `\{`, `\}` and `\|` in this script's own text become the literal characters, see `ParseOptions`
  unescapesText: boolean,
  variables: TagVariables,
}

export interface ParseOptions {
  // a separate script that shares the tag's variables, like a button's or the timeout's script. it gets the same
  // treatment as the tag itself: its text is unescaped and `{exit}` ends it instead of erroring
  isRoot?: boolean,
  // a called tag (`{tag:name}`) whose output goes straight into the caller's text, it's unescaped like the caller's
  // own text would be. `{exit}` still stops the caller too
  unescapeText?: boolean,
}

type SpaceFields = Awaited<ReturnType<typeof fetchTagSpaceContext>>;
const tagSpaceFields = new WeakMap<TagVariables, Promise<SpaceFields>>();

function spaceContextField(field: keyof SpaceFields) {
  return async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    let fields = tagSpaceFields.get(tag.variables);
    if (!fields) {
      fields = withDeadline(context, tag, () => fetchTagSpaceContext(context)).catch(error => {
        tagSpaceFields.delete(tag.variables);
        throw error;
      });
      tagSpaceFields.set(tag.variables, fields);
    }
    tag.text += (await fields)[field];
    return true;
  };
}

const tagContextIdsCache = new WeakMap<TagVariables, Promise<{communityId?: string, userId: string}>>();

async function resolveTagContextIds(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
): Promise<{communityId?: string, userId: string}> {
  let promise = tagContextIdsCache.get(tag.variables);
  if (!promise) {
    promise = (async () => {
      const [user, community] = await Promise.all([
        withDeadline(context, tag, () => UserStore.getOrFetch(context, context.userId)),
        withDeadline(context, tag, () => CommunitySettingsStore.resolveContextCommunity(context)),
      ]);
      if (!user) {
        throw new Error('Failed to resolve current user');
      }
      return {communityId: community?.id, userId: user.id};
    })().catch((error) => {
      tagContextIdsCache.delete(tag.variables);
      throw error;
    });
    tagContextIdsCache.set(tag.variables, promise);
  }
  return promise;
}

export async function parse(
  context: Command.Context | Interaction.InteractionContext,
  value: string,
  args: string = '',
  variables: TagVariables = Object.create(null),
  tagContext: TagContext = Object.create(null),
  limits: Partial<TagLimits> = Object.create(null),
  files: Array<{
    buffer: null | string | Buffer,
    deleted?: boolean,
    description?: string,
    durationSecs?: number,
    filename: string,
    // the api's response this file came from (without the base64 value, that's `buffer`), so the reply can use its metadata
    response?: RestResponsesRaw.FileResponse,
    spoiler?: boolean,
    waveform?: string,
    url: string,
  }> = [],
  shouldTrim: boolean = true,
  parseOptions: ParseOptions = {},
): Promise<TagResult> {
  const tagLimits: TagLimits = Object.assign({}, TagLimitDefaults);
  for (let key in limits) {
    if (key in tagLimits) {
      (tagLimits as any)[key] = (limits as any)[key];
    }
  }

  // shared variables mean this is a function's argument, a called tag, or a button/timeout script. only the last kind
  // is treated like the tag itself (they used to all be treated like arguments)
  // callers like NotSoAI's tag generation pass a plain `{...}`, where `key in variables` also finds the prototype's
  // properties (`{get:constructor}` printed `function Object()...`). variables never need a prototype
  if (Object.getPrototypeOf(variables) !== null) {
    Object.setPrototypeOf(variables, null);
  }
  const hasSharedVariables = PrivateVariables.ITERATIONS_REMAINING in variables;
  const isFirstParse = !hasSharedVariables || !!parseOptions.isRoot;
  // Component and timeout scripts can reuse variables after a profile was hidden or renamed.
  if (isFirstParse) tagSpaceFields.delete(variables);
  if (!hasSharedVariables) {
    (variables as any)[PrivateVariables.ITERATIONS_REMAINING] = tagLimits.MAX_ITERATIONS;
    (variables as any)[PrivateVariables.ARGS_STRING] = args;
    (variables as any)[PrivateVariables.ARGS] = Parameters.stringArguments(args);
  }
  if (!(PrivateVariables.AI_EXECUTIONS in variables)) {
    (variables as any)[PrivateVariables.AI_EXECUTIONS] = 0;
  }
  if (!(PrivateVariables.AI_PROMPT_UNTRUSTED in variables)) {
    (variables as any)[PrivateVariables.AI_PROMPT_UNTRUSTED] = 0;
  }
  if (!(PrivateVariables.AI_WRITES_BLOCKED in variables)) {
    (variables as any)[PrivateVariables.AI_CONFIRMATIONS] = 0;
    (variables as any)[PrivateVariables.AI_WRITES_DECLINED] = 0;
    (variables as any)[PrivateVariables.AI_WRITES_BLOCKED] = 0;
  }
  if (!(PrivateVariables.API_MANIPULATIONS in variables)) {
    (variables as any)[PrivateVariables.API_MANIPULATIONS] = 0;
  }
  if (!(PrivateVariables.COMPONENT_EXECUTIONS in variables)) {
    (variables as any)[PrivateVariables.COMPONENT_EXECUTIONS] = 0;
  }
  if (!(PrivateVariables.FILE_SIZE in variables)) {
    (variables as any)[PrivateVariables.FILE_SIZE] = 0;
  }
  if (!(PrivateVariables.FUNCTION_CALLS in variables)) {
    (variables as any)[PrivateVariables.FUNCTION_CALLS] = 0;
  }
  if (!(PrivateVariables.IS_FROM_AI in variables)) {
    (variables as any)[PrivateVariables.IS_FROM_AI] = 0;
  }
  if (!(PrivateVariables.IS_FROM_CHILD_PARSING in variables)) {
    (variables as any)[PrivateVariables.IS_FROM_CHILD_PARSING] = 0;
  }
  if (!(PrivateVariables.NETWORK_REQUESTS in variables)) {
    (variables as any)[PrivateVariables.NETWORK_REQUESTS] = 0;
  }
  if (!(PrivateVariables.NETWORK_REQUESTS_ML in variables)) {
    (variables as any)[PrivateVariables.NETWORK_REQUESTS_ML] = 0;
  }
  if (!(PrivateVariables.NETWORK_REQUESTS_SAFETY in variables)) {
    (variables as any)[PrivateVariables.NETWORK_REQUESTS_SAFETY] = 0;
  }
  if (!(PrivateVariables.PARENT_TAG_ID in variables)) {
    (variables as any)[PrivateVariables.PARENT_TAG_ID] = '';
  }
  if (!(PrivateVariables.RESULTS in variables)) {
    (variables as any)[PrivateVariables.RESULTS] = {};
  }
  if (!(PrivateVariables.SETTINGS in variables)) {
    (variables as any)[PrivateVariables.SETTINGS] = {};
  }
  if (!(PrivateVariables.SYNC_TIME in variables)) {
    (variables as any)[PrivateVariables.SYNC_TIME] = 0;
  }
  if (!(PrivateVariables.TAG_EXECUTIONS in variables)) {
    (variables as any)[PrivateVariables.TAG_EXECUTIONS] = 0;
  }
  // button/timeout scripts run long after the tag did, they get their own time instead of the tag's leftover time
  if (!(PrivateVariables.DEADLINE in variables) || parseOptions.isRoot) {
    // stored on the limits so the timeout error can say what the max was, called tags get passed the same limits
    tagLimits.MAX_TIME = await getMaxTime(context, tagLimits, tagContext);
    (variables as any)[PrivateVariables.DEADLINE] = Date.now() + tagLimits.MAX_TIME;
  }

  let replacement: string | null = null;
  if (!hasSharedVariables) {
    // go through the text and replace

    // expired, unsigned or badly signed (`ex`/`is`/`hm`) urls all get refreshed, discord signs them again
    const expired = new Set<string>();
    for (let text of [value, args]) {
      for (let match of text.matchAll(ATTACHMENT_URL_REGEX)) {
        if (!isValidAttachmentUrl(match[0])) {
          expired.add(match[0]);
        }
      }
    }

    // discord refreshes 50 urls per request. this used to skip refreshing entirely past 50, only replaced the first
    // occurrence of each url, didn't count as a network request and failed the whole tag if discord errored
    const oldValue = value;
    const urls = Array.from(expired).slice(0, ATTACHMENT_REFRESH_MAX_URLS);
    for (let i = 0; i < urls.length; i += ATTACHMENT_REFRESH_CHUNK_SIZE) {
      if (tagLimits.MAX_NETWORK_REQUESTS <= (variables as any)[PrivateVariables.NETWORK_REQUESTS]) {
        break;
      }
      (variables as any)[PrivateVariables.NETWORK_REQUESTS] += 1;

      let refreshedUrls: Array<{original: string, refreshed: string}> = [];
      try {
        // the deadline still stops the tag waiting on it, the request itself just isn't cancelled
        ({ refreshed_urls: refreshedUrls } = await withDeadline(context, {limits: tagLimits, variables}, () => {
          return context.rest.refreshAttachmentUrls(urls.slice(i, i + ATTACHMENT_REFRESH_CHUNK_SIZE));
        }));
      } catch(error) {
        // the urls just stay expired
        break;
      }
      for (let item of refreshedUrls) {
        value = value.split(item.original).join(item.refreshed);
        args = args.split(item.original).join(item.refreshed);
      }
    }
    if (oldValue !== value) {
      replacement = value;
    }
    if ((variables as any)[PrivateVariables.ARGS_STRING] !== args) {
      (variables as any)[PrivateVariables.ARGS_STRING] = args;
      (variables as any)[PrivateVariables.ARGS] = Parameters.stringArguments(args);
    }
  }

  const tag: TagResult = {
    components: null,
    context: tagContext,
    embeds: [],
    files,
    limits: tagLimits,
    pages: [],
    replacement,
    text: '',
    translate: getCachedTranslator(context).translate,
    unescapesText: isFirstParse || !!parseOptions.unescapeText,
    variables,
  };
  tag.variables[PrivateVariables.ITERATIONS_REMAINING]--;

  const maxTextLength = getMaxTextLength(context, tag);

  let depth = 0;
  let scriptBuffer = '';
  let position = 0;
  let steps = 0;
  while (position < value.length) {
    if (maxTextLength < tag.text.length) {
      throw new TagError(getCachedTranslator(context).translate('tagscript.text_exceeded_bytes', {max: maxTextLength}));
    }
    checkDeadline(context, tag);
    // a huge argument full of brackets that never close a function (`{eval:{repeat:5000000|{bracketleft}}}`, and again for
    // every level it's nested in) is scanned without a single function call, so the yield in those never happened
    if (++steps % PARSE_STEPS_PER_YIELD_CHECK === 0 && await yieldEventLoopIfBlocking()) {
      checkDeadline(context, tag);
    }

    if (tag.variables[PrivateVariables.ITERATIONS_REMAINING] <= 0) {
      tag.text += value.slice(position);
      position = value.length;
      continue;
    }

    if (depth === 0) {
      // in the main tag's own text (not inside a function), `\{`, `\}` and `\|` output the literal character and `\{` does not start a function
      // arguments keep their escapes as-is since `split()` and functions like {replace} rely on them
      const shouldUnescape = tag.unescapesText;

      // find next left bracket
      let nextLeftBracket = value.indexOf(TagSymbols.BRACKET_LEFT, position);
      if (shouldUnescape) {
        while (nextLeftBracket !== -1 && position < nextLeftBracket && value[nextLeftBracket - 1] === TagSymbols.IGNORE) {
          nextLeftBracket = value.indexOf(TagSymbols.BRACKET_LEFT, nextLeftBracket + 1);
        }
      }

      let text = (nextLeftBracket === -1) ? value.slice(position) : value.slice(position, nextLeftBracket);
      if (shouldUnescape && text.includes(TagSymbols.IGNORE)) {
        text = text.replace(REGEX_BRACKET_OR_SPLITTER_ESCAPE_REPLACEMENT, '$1');
      }
      tag.text += text;

      if (nextLeftBracket === -1) {
        position = value.length;
        continue;
      }
      position = nextLeftBracket;

      // a function that swallowed a limit error (like inside {iferror}) can't let the next one run. the counters only
      // change inside functions, so once per function is enough (this ran for every character of every function)
      increaseAIExecutions(tag, 0);
      increaseAPIManipulations(tag, 0);
      increaseComponentExecutions(tag, 0);
      increaseNetworkRequests(tag, 0);
      increaseNetworkRequestsML(tag, 0);
      increaseNetworkRequestsSafety(tag, 0);
      increaseTagExecutions(tag, 0);
    } else {
      // inside a function only brackets and escapes matter, take everything before the next one at once instead of
      // going through it a character at a time
      REGEX_SCRIPT_SYMBOL.lastIndex = position;
      const nextSymbol = (REGEX_SCRIPT_SYMBOL.exec(value) || {index: value.length}).index;
      if (position < nextSymbol) {
        scriptBuffer += value.slice(position, nextSymbol);
        position = nextSymbol;
        if (position === value.length) {
          continue;
        }
      }
    }

    try {
      let result = value.slice(position, ++position);
      scriptBuffer += result;
      switch (result) {
        case TagSymbols.IGNORE: {
          const nextValue = value.slice(position, position + 1);
          if (nextValue === TagSymbols.BRACKET_LEFT) {
            depth--;
          } else if (nextValue === TagSymbols.BRACKET_RIGHT) {
            depth++;
          }
        }; break;
        case TagSymbols.BRACKET_LEFT: {
          // start of the script
          depth++;
        }; break;
        case TagSymbols.BRACKET_RIGHT: {
          // end of the script
          depth--;
          if (depth <= 0) {
            await increaseFunctionCalls(context, tag);
            let [scriptName, arg] = parseInnerScript(scriptBuffer, shouldTrim);
            checkFunctionAllowed(tag, scriptName);
            const TAG_FUNCTION = getTagFunctionByName(scriptName);
            if (TagFunctionsToString.IGNORE.includes(scriptName)) {
              tag.text += arg;
            } else if (TagFunctionsToString.NOTE.includes(scriptName)) {
              // do nothing
            } else if (TAG_FUNCTION && RAW_ARGUMENT_FUNCTIONS.has(TAG_FUNCTION)) {
              // do this separate because we dont want to parse args yet
              const wasValid = await ScriptTags[TAG_FUNCTION](context, arg, tag);
              if (!wasValid) {
                tag.text += scriptBuffer;
              }
            } else {
              // check the other tags now
              let codeLanguage = getCodeLanguage(scriptName);
              // restore whatever it was before, not 0 (that let `{tag}` run inside of a {componentjson} after a code block)
              // and in a finally, so an error inside of {iferror} can't leave it set and block every later {tag}
              const wasChildParsing = tag.variables[PrivateVariables.IS_FROM_CHILD_PARSING];
              if (codeLanguage) {
                // check code languages first to stop {tag} parsing
                tag.variables[PrivateVariables.IS_FROM_CHILD_PARSING] = 1;
              }

              let text: string;
              try {
                text = await parseValue(context, tag, arg);
              } finally {
                tag.variables[PrivateVariables.IS_FROM_CHILD_PARSING] = wasChildParsing;
              }
              if (arg !== text) {
                arg = text;
                const firstSplitter = scriptBuffer.indexOf(TagSymbols.SPLITTER_FUNCTION);
                if (firstSplitter !== -1) {
                  scriptBuffer = scriptBuffer.slice(0, firstSplitter) + TagSymbols.SPLITTER_FUNCTION + arg + TagSymbols.BRACKET_RIGHT;
                }
              }

              let found = !!codeLanguage;
              if (codeLanguage) {
                const wasValid = await ScriptTags._code(context, arg, tag, codeLanguage.language, codeLanguage.version);
                if (!wasValid) {
                  tag.text += scriptBuffer;
                }
              }

              if (!found) {
                if (TAG_FUNCTION) {
                  found = true;
                  const wasValid = await ScriptTags[TAG_FUNCTION](context, arg, tag);
                  if (!wasValid) {
                    tag.text += scriptBuffer;
                  }
                }
              }

              if (!found) {
                tag.text += scriptBuffer;
              }
            }

            scriptBuffer = '';
          }
        }; break;
      }
    } catch(error) {
      if (isFirstParse && error instanceof TagExitError) {
        if (error.isSilent) {
          tag.text += error.message;
        } else {
          tag.components = null;
          tag.embeds = (tag.embeds.length) ? [] : tag.embeds;
          tag.files = (tag.files.length) ? [] : tag.files;
          tag.pages = (tag.pages.length) ? [] : tag.pages;
          tag.text = error.message || 'Tag Exited';
        }
        scriptBuffer = '';
        break;
      } else {
        throw error;
      }
    }
  }

  // a function that swallowed the timeout (most of them catch network errors) would otherwise let the tag finish
  checkDeadline(context, tag);

  tag.text = (tag.text + scriptBuffer);
  // the loop only checks before each step, so a function at the very end (like {replace}) could return a huge string
  if (maxTextLength < tag.text.length) {
    throw new TagError(getCachedTranslator(context).translate('tagscript.text_exceeded_bytes', {max: maxTextLength}));
  }
  if (isFirstParse) {
    tag.text = tag.text.replace(REGEX_NEWLINE_SENTINEL, '\n');
  }
  return tag;
}


// discord limits the whole message, not just each file. the old running total (`FILE_SIZE`) never went down when a
// file was used up by a mediascript/code call, so this checks the files the message will actually carry
function assertTotalFileSize(context: Command.Context | Interaction.InteractionContext, tag: TagResult, adding: number): void {
  const maxFileSize = context.maxAttachmentSize;
  let total = adding;
  for (let file of tag.files) {
    if (!file.deleted && file.buffer) {
      total += (typeof(file.buffer) === 'string') ? Buffer.byteLength(file.buffer) : file.buffer.length;
    }
  }
  if (maxFileSize < total) {
    throw new TagError(tag.translate('tagscript.attachments_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
  }
}


const ATTACHMENT_REFRESH_CHUNK_SIZE = 50;
const ATTACHMENT_REFRESH_MAX_URLS = 200;


// sets a variable from data (not tagscript), with the same limits `{set}` has
function setVariableRaw(tag: TagResult, key: string, value: any): void {
  if (key.startsWith(PRIVATE_VARIABLE_PREFIX)) {
    return;
  }
  if (tag.limits.MAX_VARIABLE_KEY_LENGTH < key.length) {
    throw new TagError(tag.translate('tagscript.variable_cannot_be_more_than_characters', {max: tag.limits.MAX_VARIABLE_KEY_LENGTH}));
  }
  if (!(key in tag.variables)) {
    if (tag.limits.MAX_VARIABLES <= Object.keys(tag.variables).filter((x) => !x.startsWith(PRIVATE_VARIABLE_PREFIX)).length) {
      throw new TagError(tag.translate('tagscript.reached_max_variable_amount_max_variables', {max: tag.limits.MAX_VARIABLES.toLocaleString()}));
    }
  }
  tag.variables[key] = stringifyStorageValue(value).slice(0, tag.limits.MAX_VARIABLE_LENGTH).trim();
}


function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch(e) {
    return false;
  }
}


// `load FILE_n NAME` lines in code: files with a buffer are sent as uploads (and the line dropped), url-only files get
// their url. a second line for the same file used to be dropped entirely, so its name never existed in the code
function collectCodeFiles(tag: TagResult, urls: Record<string, {filename?: string, url: string}>): Array<RequestFile> {
  const files: Array<RequestFile> = [];
  const uploadedNames = new Map<number, Set<string>>();
  for (let urlObj of Object.values(urls)) {
    const match = urlObj.url.matchAll(URL_FILE_REPLACEMENT_REGEX).next().value;
    if (!match) {
      // `load 1` from a bad arg would otherwise reach the api and come back as a raw pydantic union error
      if (!isHttpUrl(urlObj.url)) {
        throw new TagError(`${tag.translate('errors.invalid_url')}: ${Markup.codestring(`load ${urlObj.url}`)}`);
      }
      continue;
    }
    const fileKey = parseInt(match[1]) - 1;
    const file = tag.files[fileKey];
    if (!file) {
      throw new TagError(tag.translate('tagscript.invalid_file_provied'));
    }
    if (!file.buffer) {
      urlObj.url = file.url;
      continue;
    }

    const filename = urlObj.filename || file.filename;
    const names = uploadedNames.get(fileKey) || new Set<string>();
    uploadedNames.set(fileKey, names);
    if (!names.has(filename)) {
      names.add(filename);
      files.push({filename, value: file.buffer});
    }
    if (!match[2]) {
      file.deleted = true;
    }
    urlObj.url = '';
  }
  return files;
}


const PLAIN_DECIMAL_REGEX = /^([+-]?)(\d*)(?:\.(\d*))?$/;

// turns a number into a canonical plain decimal string (no exponent, no leading/trailing zeros) so huge integers and
// decimals compare exactly, or null if it isn't a number. empty strings are 0 like they were with BigInt('')
export function toPlainDecimal(value: string): string | null {
  let text = value.trim();
  if (!PLAIN_DECIMAL_REGEX.test(text) || text === '.' || /^[+-]\.?$/.test(text)) {
    const number = Number(text);
    if (!text || !Number.isFinite(number)) {
      return (text) ? null : '0';
    }
    if (Number.isInteger(number) && 1e21 <= Math.abs(number)) {
      text = BigInt(number).toString();
    } else {
      text = (String(number).includes('e')) ? number.toFixed(20) : String(number);
    }
  }
  const [ , sign, integer, fraction ] = text.match(PLAIN_DECIMAL_REGEX)!;
  const integerPart = integer.replace(/^0+/, '') || '0';
  // trimmed by hand, `/0+$/` retries from every zero and was quadratic (`0.` + 100k zeros + `1` took 4.5s)
  let fractionEnd = (fraction || '').length;
  while (fractionEnd && fraction[fractionEnd - 1] === '0') {
    fractionEnd--;
  }
  const fractionPart = (fraction || '').slice(0, fractionEnd);
  const isZero = integerPart === '0' && !fractionPart;
  return ((sign === '-' && !isZero) ? '-' : '') + integerPart + ((fractionPart) ? `.${fractionPart}` : '');
}

// compares two strings from `toPlainDecimal`
export function compareDecimals(x: string, y: string): number {
  const xNegative = x.startsWith('-'), yNegative = y.startsWith('-');
  if (xNegative !== yNegative) {
    return (xNegative) ? -1 : 1;
  }
  const direction = (xNegative) ? -1 : 1;
  const [ xInteger, xFraction = '' ] = x.replace('-', '').split('.');
  const [ yInteger, yFraction = '' ] = y.replace('-', '').split('.');
  if (xInteger.length !== yInteger.length) {
    return (xInteger.length < yInteger.length) ? -direction : direction;
  }
  const length = Math.max(xFraction.length, yFraction.length);
  const xDigits = xInteger + xFraction.padEnd(length, '0');
  const yDigits = yInteger + yFraction.padEnd(length, '0');
  if (xDigits === yDigits) {
    return 0;
  }
  return (xDigits < yDigits) ? -direction : direction;
}


// storage values are strings, objects/arrays from code get stored as json instead of `[object Object]`
function stringifyStorageValue(value: any): string {
  if (typeof(value) === 'string') {
    return value;
  }
  if (value && typeof(value) === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}


// the api does not store empty values, so they do not count towards the storage amount limits
function countStorageValues(values: Record<string, any>): number {
  return Object.values(values).filter((value) => stringifyStorageValue(value)).length;
}


// the tagscript being ran was written by NotSoAI (not a user's tag)
// `PrivateVariables.IS_FROM_AI` is set by the NotSoAI command when it parses the AI's response, and by {ai} when it parses its response outside of a tag
// users cannot set private variables, and {tag} clears it for the tag it calls
export function isFromAI(context: Command.Context | Interaction.InteractionContext, tag: TagResult): boolean {
  if (context.metadata && context.metadata.tag) {
    return false;
  }
  return !!tag.variables[PrivateVariables.IS_FROM_AI];
}

// a button/select press or the onTimeout script (tag.show's `resetTagLimits` then `increaseComponentExecutions`), not
// the run that made the message. Private like every `__` variable, and it carries over into called tags with the limits
export function isComponentRun(tag: TagResult): boolean {
  return 0 < tag.variables[PrivateVariables.COMPONENT_EXECUTIONS];
}

// `{ai}` sent as `from_ai`, which the api doesn't charge: only inside NotSoAI's own reply on its first run, that
// message was already paid for. Its buttons' scripts and its onTimeout script run again on every press (the listener
// re-arms each time), their `{ai}` is charged like a message, as is every user tag's
export function isFreeAICall(context: Command.Context | Interaction.InteractionContext, tag: TagResult): boolean {
  return isFromAI(context, tag) && !isComponentRun(tag);
}


export interface AIMemoryChanges {
  added: number,
  changed: number,
}

export const MAX_AI_MEMORY_CHANGES = 3;
// same as the api's `PutTag`
export const MAX_AI_TAG_NAME_LENGTH = 64;
export const MAX_AI_TAG_CONTENT_LENGTH = 2000;
// same as the api's `MAX_LLM_MEMORY_LENGTH`
export const MAX_AI_MEMORY_LENGTH = 200;
// changes to the server's knowledge and to their existing tags, each per message
export const MAX_AI_KNOWLEDGE_CHANGES = 3;
export const MAX_AI_TAG_CHANGES = 3;
// same as the api's `MAX_GUILD_LLM_KNOWLEDGE_TOTAL_LENGTH`, every fact together
export const MAX_AI_KNOWLEDGE_LENGTH = 1000;
// what {api.fetch.tags} lists, newest first
const MAX_AI_FETCH_TAGS = 50;
const MAX_AI_FETCH_TAG_CONTENT_LENGTH = 100;
// {api.fetch.commands}: their last few commands in this channel, each one's text cut down (the files are kept whole)
const MAX_AI_FETCH_COMMANDS = 5;
const MAX_AI_FETCH_COMMAND_TEXT_LENGTH = 200;
// {api.fetch.music}'s queue, {api.search.tags}'s results
const MAX_AI_FETCH_MUSIC_QUEUE = 10;
const MAX_AI_SEARCH_TAGS = 10;
const MAX_AI_SEARCH_TAG_DESCRIPTION_LENGTH = 200;
// same as `report`'s
const MAX_AI_REPORT_LENGTH = 2000;
export const MAX_AI_MUSIC_CONTROLS = 3;
// {music.play}, "play these three songs"
export const MAX_AI_MUSIC_PLAYS = 3;

// what a {music.play} queued: its first track (an album's or playlist's too), where that landed (1 is playing now, null
// when the queue couldn't be fetched), and how many tracks a collection added
export interface AIMusicPlayed {
  added: number,
  collection: null | string,
  item: RestResponsesRaw.GuildMusicQueueItem,
  position: null | number,
}

export function getAIMusicPlayed(tag: TagResult): Array<AIMusicPlayed> {
  return tag.variables[PrivateVariables.RESULTS][PrivateVariables.AI_MUSIC_PLAYED] || [];
}

// only NotSoAI's own reply can touch the command user's memory, settings, reminders and tags, not a button it made. a
// press still runs with the command user's context, and NotSoAI can let everyone press its buttons
// (`ALLOW_COMPONENT_EXECUTIONS_FROM_EVERYONE`), so anyone could have changed their settings or deleted their reminders
// when someone else's text was in its prompt (a message it replied to, a file or link, or tagscript made while running
// like {ai}'s answer or {eval}'s result), they could have told it to change or read out the command user's things, so
// it asks the command user first (`confirmAIAction`). ones it couldn't ask about are counted so NotSoAI's reply can say
// it skipped them. `deferConfirm` is for the functions that check their arguments first and confirm themselves
// (`confirmAIDestructive`), so nobody is asked about something that would error anyway
export async function canChangeAIMemory(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  func: TagFunctions,
  arg: string,
  options: {deferConfirm?: boolean} = {},
): Promise<boolean> {
  if (!isFromAI(context, tag) || isComponentRun(tag)) {
    return false;
  }
  if (tag.variables[PrivateVariables.AI_PROMPT_UNTRUSTED] && !options.deferConfirm) {
    return confirmAIAction(context, tag, func, arg, AIConfirmReasons.UNTRUSTED);
  }
  return true;
}

// at most this many questions per run, and none after they cancel one
export const MAX_AI_CONFIRMATIONS = 3;
const MAX_AI_CONFIRM_CALL_LENGTH = 400;

// the function as it'll run, `{tag.delete:greet}`, so the question is only ever what we'll do and never NotSoAI's own
// description of it
function formatAIFunctionCall(func: TagFunctions, arg: string): string {
  const name = TagFunctionsToString[func][0];
  const call = (arg) ? `{${name}${TagSymbols.SPLITTER_FUNCTION}${arg}}` : `{${name}}`;
  return (MAX_AI_CONFIRM_CALL_LENGTH < call.length) ? `${call.slice(0, MAX_AI_CONFIRM_CALL_LENGTH - 1)}…` : call;
}

// asks the command user with the reply's buttons (`TagContext.confirmAction`), the run waits and its time limit is
// pushed back by how long they took. without a way to ask (or out of questions) an untrusted call is blocked like it
// always was, and a destructive one just runs. a cancel (or no answer) stops every later question this run too
export async function confirmAIAction(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  func: TagFunctions,
  arg: string,
  reason: AIConfirmReasons,
): Promise<boolean> {
  const variables = tag.variables;
  const confirm = tag.context.confirmAction;
  if (variables[PrivateVariables.AI_CONFIRMATIONS] < 0) {
    variables[PrivateVariables.AI_WRITES_DECLINED]++;
    return false;
  }
  if (!confirm || MAX_AI_CONFIRMATIONS <= variables[PrivateVariables.AI_CONFIRMATIONS]) {
    if (reason === AIConfirmReasons.UNTRUSTED) {
      variables[PrivateVariables.AI_WRITES_BLOCKED]++;
      return false;
    }
    return true;
  }

  checkDeadline(context, tag);
  variables[PrivateVariables.AI_CONFIRMATIONS]++;
  const startedAt = Date.now();
  let allowed = false;
  try {
    allowed = await confirm(formatAIFunctionCall(func, arg), reason);
  } catch(error) {
    // the reply couldn't be edited (deleted, no permissions), nobody could have answered
  } finally {
    variables[PrivateVariables.DEADLINE] += Date.now() - startedAt;
  }
  if (!allowed) {
    variables[PrivateVariables.AI_CONFIRMATIONS] = -1;
    variables[PrivateVariables.AI_WRITES_DECLINED]++;
  }
  return allowed;
}

// the functions that can't be undone ask even with a trusted prompt, once their arguments checked out
async function confirmAIDestructive(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  func: TagFunctions,
  arg: string,
): Promise<boolean> {
  const reason = (tag.variables[PrivateVariables.AI_PROMPT_UNTRUSTED]) ? AIConfirmReasons.UNTRUSTED : AIConfirmReasons.DESTRUCTIVE;
  return confirmAIAction(context, tag, func, arg, reason);
}

// runs tagscript that only exists at runtime (not what NotSoAI wrote) with the NotSoAI-only functions locked
async function parseUntrustedValue(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  value: string,
): Promise<string> {
  const wasUntrusted = tag.variables[PrivateVariables.AI_PROMPT_UNTRUSTED];
  tag.variables[PrivateVariables.AI_PROMPT_UNTRUSTED] = 1;
  try {
    return await parseValue(context, tag, value);
  } finally {
    tag.variables[PrivateVariables.AI_PROMPT_UNTRUSTED] = wasUntrusted;
  }
}

export function getAIMemoryChanges(tag: TagResult): AIMemoryChanges | null {
  return tag.variables[PrivateVariables.RESULTS][TagFunctions.AI_MEMORY_ADD] || null;
}

function checkAIMemoryChanges(tag: TagResult): void {
  const changes = getAIMemoryChanges(tag);
  if (changes && MAX_AI_MEMORY_CHANGES <= changes.added + changes.changed) {
    throw new TagError(`NotSoAI can only change its memory ${MAX_AI_MEMORY_CHANGES} times per message`);
  }
}

function recordAIMemoryChange(tag: TagResult, kind: keyof AIMemoryChanges): void {
  const results = tag.variables[PrivateVariables.RESULTS];
  const changes = results[TagFunctions.AI_MEMORY_ADD] = results[TagFunctions.AI_MEMORY_ADD] || {added: 0, changed: 0};
  changes[kind]++;
}

function parseAIMemoryPosition(value: string): number {
  const position = parseInt(value.trim());
  if (isNaN(position) || position < 1) {
    throw new TagError('Memory position must be a positive number');
  }
  return position;
}

// the id of the memory the prompt showed at that position, undefined (the api uses the position) from an older api or
// for a position the prompt didn't have
function getAIMemoryId(tag: TagResult, position: number): string | undefined {
  const ids = tag.context.aiMemoryIds;
  return (ids) ? ids[position - 1] : undefined;
}

// the id of the server knowledge entry the prompt showed at that position, undefined (the api uses the position) from an
// older api or for a position the prompt didn't have (one added earlier in this reply)
function getAIKnowledgeId(tag: TagResult, position: number): string | undefined {
  const ids = tag.context.aiKnowledgeIds;
  return (ids) ? ids[position - 1] : undefined;
}

function parseAIPosition(value: string, what: string): number {
  const position = parseInt(value.trim());
  if (isNaN(position) || position < 1) {
    throw new TagError(`${what} position must be a positive number`);
  }
  return position;
}

// changing the server's knowledge needs Manage Server, like its settings
function checkAIKnowledgeChange(context: Command.Context | Interaction.InteractionContext, tag: TagResult): void {
  if (!context.guildId) {
    throw new TagError('Server knowledge can only be changed in a server');
  }
  if (!canManageServer(context)) {
    throw new TagError('You need the Manage Server permission to change what NotSoAI knows about this server');
  }
  const results = tag.variables[PrivateVariables.RESULTS];
  if (MAX_AI_KNOWLEDGE_CHANGES <= (results[TagFunctions.AI_KNOWLEDGE_ADD] || 0)) {
    throw new TagError(`NotSoAI can only change this server's knowledge ${MAX_AI_KNOWLEDGE_CHANGES} times per message`);
  }
  results[TagFunctions.AI_KNOWLEDGE_ADD] = (results[TagFunctions.AI_KNOWLEDGE_ADD] || 0) + 1;
}

async function withAIKnowledgeNotFound<T>(position: number, callback: () => Promise<T>): Promise<T> {
  try {
    return await callback();
  } catch(error) {
    if (error.response && error.response.statusCode === 404) {
      throw new TagError(`Unknown server knowledge at position ${position}`);
    }
    throw error;
  }
}

// one of the command user's own tags in this server for {tag.edit} and {tag.delete}, never someone else's (no force
// removing like `tag remove` has for moderators), a locked one or a global one
async function fetchAIOwnTag(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  nameText: string,
): Promise<RestResponsesRaw.Tag> {
  const name = Parameters.tagName(nameText || '').trim().toLowerCase();
  if (!name) {
    throw new TagError('A tag name is needed');
  }

  const results = tag.variables[PrivateVariables.RESULTS];
  if (MAX_AI_TAG_CHANGES <= (results[TagFunctions.TAG_EDIT] || 0)) {
    throw new TagError(`NotSoAI can only edit or delete ${MAX_AI_TAG_CHANGES} tags per message`);
  }

  const { communityId, userId } = await resolveTagContextIds(context, tag);
  let found: RestResponsesRaw.Tag | null = null;
  try {
    found = await withDeadline(context, tag, () => fetchTag(context, {communityId, name}));
  } catch(error) {
    if (!error.response || error.response.statusCode !== 404) {
      throw error;
    }
  }
  if (!found || found.is_on_directory) {
    throw new TagError(`There's no tag named \`${name}\` in this server`);
  }
  if (found.user.id !== userId) {
    throw new TagError(`\`${name}\` isn't their tag, only its owner can change it`);
  }
  if (found.locked) {
    throw new TagError(`\`${name}\` is locked and can't be changed`);
  }
  results[TagFunctions.TAG_EDIT] = (results[TagFunctions.TAG_EDIT] || 0) + 1;
  return found;
}

// a message in this channel from the cache, or fetched (one network request), null when it's gone
async function fetchAIChannelMessage(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  messageId: string,
): Promise<null | Structures.Message> {
  if (context.messages.has(messageId)) {
    return context.messages.get(messageId)!;
  }
  increaseNetworkRequests(tag);
  try {
    return await withDeadline(context, tag, () => context.rest.fetchMessage(context.channelId!, messageId));
  } catch(error) {
    return null;
  }
}

// the files a response holds, its attachments and its embeds' images/videos (links stay as discord gave them)
function messageFileUrls(message: Structures.Message): Array<string> {
  const urls: Array<string> = [];
  for (let [, attachment] of message.attachments) {
    urls.push(attachment.url);
  }
  for (let [, embed] of message.embeds) {
    for (let media of [embed.image, embed.video, embed.thumbnail]) {
      if (media && media.url && !urls.includes(media.url)) {
        urls.push(media.url);
      }
    }
  }
  return urls;
}

// {music.control}: what the music commands check first, the music playing here and them in our channel. The reason
// it can't as a TagError
function checkAIMusicControl(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
): {channel: Structures.Channel, guildId: string, member: Structures.Member} {
  const guildId = context.guildId;
  const guild = (guildId) ? VoiceNode.guilds.get(guildId) : undefined;
  if (!guildId || !guild || !VoiceNode.isPlaying(guildId)) {
    throw new TagError('Nothing is playing in this server');
  }
  const member = context.member;
  const channel = member && member.voiceState && member.voiceState.channel;
  if (!member || !channel || channel.id !== guild.channelId) {
    throw new TagError(`They need to be in the voice channel the music is playing in (<#${guild.channelId}>)`);
  }
  const results = tag.variables[PrivateVariables.RESULTS];
  if (MAX_AI_MUSIC_CONTROLS <= (results[TagFunctions.MUSIC_CONTROL] || 0)) {
    throw new TagError(`NotSoAI can only control the music ${MAX_AI_MUSIC_CONTROLS} times per message`);
  }
  results[TagFunctions.MUSIC_CONTROL] = (results[TagFunctions.MUSIC_CONTROL] || 0) + 1;
  return {channel, guildId, member};
}

// a song {api.audio.identify} and {music.identify} found. Each platform's raw response is huge, only the song's details
// and its links are kept
function aiIdentifiedSong(song: RestResponsesRaw.MediaAVToolsIdentifySong) {
  const { apple_music, deezer, musicbrainz, spotify, youtube } = song.platforms;
  const platform = [apple_music, deezer, spotify].find((x) => x && x.album && x.album.cover_url);
  return {
    album: song.album.name,
    artists: song.artists.map((artist) => artist.name),
    cover_url: (platform) ? platform.album.cover_url : null,
    duration: song.duration,
    genres: song.genres,
    label: song.label || null,
    release_date: song.release_date || null,
    score: song.score,
    timestamp: song.timestamp || null,
    title: song.title,
    urls: {
      apple_music: (apple_music) ? apple_music.url : null,
      deezer: (deezer) ? deezer.url : null,
      musicbrainz: (musicbrainz) ? musicbrainz.url : null,
      spotify: (spotify) ? spotify.url : null,
      youtube: (youtube) ? youtube.url : null,
    },
  };
}

// a queue item as {api.fetch.music} and {music.play} give it to NotSoAI, `position` as `music queue` numbers it (1 is
// what's playing)
function aiMusicItem(music: {current: null | RestResponsesRaw.GuildMusicQueueItem}, x: RestResponsesRaw.GuildMusicQueueItem) {
  return {
    artist: (x.track) ? x.track.artist : null,
    duration: (x.track) ? x.track.duration : null,
    position: musicItemPosition(music, x),
    queued_by: x.discord_id ?? null,
    title: (x.track) ? x.track.title : null,
    url: x.url,
  };
}

// the music commands' refusals start with a status emoji for their reply, a TagError gets just the reason
function musicRefusalError(refusal: string): TagError {
  return new TagError(refusal.replace(/^\S+\s+/, ''));
}

// {music.control}'s actions, the dashboard's (`MusicControl`) plus seek and loop
const AI_MUSIC_CONTROL_ACTIONS: ReadonlyArray<string> = Object.freeze([
  'effect_add', 'effect_clear', 'effect_remove', 'leave', 'loop', 'pause', 'resume', 'seek', 'skip', 'speed', 'volume',
]);

// {music.control:loop|...}, `song` and `one` for the track like people say it
const AI_MUSIC_LOOP_MODES: Record<string, MusicLoopModes> = Object.freeze({
  none: MusicLoopModes.OFF,
  off: MusicLoopModes.OFF,
  one: MusicLoopModes.TRACK,
  queue: MusicLoopModes.QUEUE,
  song: MusicLoopModes.TRACK,
  track: MusicLoopModes.TRACK,
});

// the command parsers throw `UserError`s for their reply, a tag gets the same reason as a TagError
function parseMusicValue<T>(parse: () => T): T {
  try {
    return parse();
  } catch(error) {
    throw new TagError(String((error && error.message) || error));
  }
}

async function withAIMemoryNotFound<T>(position: number, callback: () => Promise<T>): Promise<T> {
  try {
    return await callback();
  } catch(error) {
    if (error.response && error.response.status === 404) {
      throw new TagError(`Unknown memory at position ${position}`);
    }
    throw error;
  }
}


// the file responses of uploads (`upload: true`) whose url went into the tag's text, by cdn and vanity url. kept by the
// tag's variables since those are shared with called tags and button/timeout scripts, and kept out of the variables
// themselves since those get sent to code execution
const storageResponses = new WeakMap<TagVariables, Record<string, RestResponsesRaw.FileResponse>>();

// the file response with only the item a tag file holds (the main one by default) and without its base64 value, the
// file's data is kept in `buffer` already. readers take `items[0]`, so a list response's other items never sit on a
// file they aren't
function stripFileResponse(
  response: RestResponsesRaw.FileResponse,
  item: RestResponsesRaw.FileResponseItem = response.items[0],
): RestResponsesRaw.FileResponse {
  return Object.assign({}, response, {
    items: [Object.assign({}, item, {file: Object.assign({}, item.file, {value: null})})],
  });
}

function addStorageUrlToTag(tag: TagResult, response: RestResponsesRaw.FileResponse): void {
  const { storage } = response.items[0];
  if (!storage) {
    return;
  }
  let responses = storageResponses.get(tag.variables);
  if (!responses) {
    responses = Object.create(null) as Record<string, RestResponsesRaw.FileResponse>;
    storageResponses.set(tag.variables, responses);
  }
  const stripped = stripFileResponse(response);
  responses[storage.urls.cdn] = stripped;
  responses[storage.urls.vanity] = stripped;
  tag.text += storage.urls.cdn;
}

export function getStorageResponse(tag: TagResult, url: string): RestResponsesRaw.FileResponse | null {
  const responses = storageResponses.get(tag.variables);
  return (responses && responses[url]) || null;
}

// an nsb.gg upload this execution made itself (`{mediascripturl}` etc) went through the same safe check a download
// would, so embeds/components can link to it as is. any other nsb.gg link still gets downloaded
function isTagStorageMediaUrl(tag: TagResult, url: string): boolean {
  const response = getStorageResponse(tag, url.trim());
  return !!response && !response.items[0].file.has_nsfw;
}

function isAllowedTagMediaUrl(tag: TagResult, url: string): boolean {
  return isAllowedMediaUrl(url) || isTagStorageMediaUrl(tag, url);
}


// caches for this execution that are kept out of the variables (those get printed by `{variables}` and sent to code
// execution). keyed by the `__results` object, it's shared with called tags and button/timeout scripts the same way the
// api results in it are, and `resetTagLimits()` drops them
type TagResultsObject = TagVariables[PrivateVariables.RESULTS];

function getExecutionCache<K, V>(caches: WeakMap<TagResultsObject, Map<K, V>>, tag: TagResult): Map<K, V> {
  const results = tag.variables[PrivateVariables.RESULTS];
  let cache = caches.get(results);
  if (!cache) {
    cache = new Map();
    caches.set(results, cache);
  }
  return cache;
}

// urls `{attach}` (and media urls in embeds/components) downloaded, decoded once. in `__results` it held each file's
// base64 on top of the decoded buffer and decoded it again for every reuse
const attachmentResults = new WeakMap<TagResultsObject, Map<string, {data: Buffer, response: RestResponsesRaw.FileResponse}>>();


export interface TagStorage {
  channel: Record<string, string>,
  global: Record<string, string>,
  server: Record<string, string>,
  user: Record<string, string>,
}

// every storage value of a tag, by its id. {variableschannel}{variablesuser} fetched all of it once each, anything
// that writes to the tag's storage drops it
const storageResults = new WeakMap<TagResultsObject, Map<string, TagStorage>>();

function getStorageTagId(context: Command.Context | Interaction.InteractionContext): string | null {
  if (context.metadata && context.metadata.tag) {
    return (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
  }
  return null;
}

// `cached` is false for code execution, it decides what to save from what's stored right now
async function fetchTagStorage(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  tagId: string,
  cached: boolean = true,
): Promise<TagStorage> {
  const cache = getExecutionCache(storageResults, tag);
  if (cached && cache.has(tagId)) {
    return cache.get(tagId)!;
  }

  // tag storage goes through our api, so it counts like any other request
  increaseNetworkRequests(tag);
  const { communityId, userId } = await resolveTagContextIds(context, tag);
  const response = await withDeadline(context, tag, () => fetchTagVariables(context, tagId, {
    channelId: context.channelId!,
    communityId,
    userId,
  }));

  const storage: TagStorage = {channel: {}, global: {}, server: {}, user: {}};
  for (let key of Object.keys(response)) {
    const storageType = parseInt(key) as TagVariableStorageTypes;
    switch (storageType) {
      case TagVariableStorageTypes.CHANNEL: {
        Object.assign(storage.channel, response[storageType]);
      }; break;
      case TagVariableStorageTypes.GUILD: {
        Object.assign(storage.server, response[storageType]);
      }; break;
      case TagVariableStorageTypes.USER: {
        Object.assign(storage.user, response[storageType]);
      }; break;
      case TagVariableStorageTypes.GLOBAL: {
        Object.assign(storage.global, response[storageType]);
      }; break;
    }
  }
  cache.set(tagId, storage);
  return storage;
}

function dropTagStorageCache(tag: TagResult, tagId: string): void {
  getExecutionCache(storageResults, tag).delete(tagId);
}


// attaches a file api response (like {api.utilities.screenshot}) to the tag's output
function addFileResponseToTag(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  response: RestResponsesRaw.FileResponse,
): void {
  if (tag.limits.MAX_ATTACHMENTS <= tag.files.length) {
    throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
  }

  const data = (response.items[0].file.value) ? Buffer.from(response.items[0].file.value, 'base64') : Buffer.alloc(0);
  if (context.maxAttachmentSize < data.length) {
    throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: context.maxAttachmentSize}));
  }
  assertTotalFileSize(context, tag, data.length);
  tag.variables[PrivateVariables.FILE_SIZE] += data.length;

  tag.files.push({
    buffer: data,
    filename: response.items[0].file.filename_safe,
    response: stripFileResponse(response),
    spoiler: false,
    url: '',
  });
}


// a file still named the api's `filename_safe` shows its original name (unicode, spaces) as the attachment title,
// one the tag renamed (or made unique, `image_2.png`) keeps its own
export function getTagFileTitle(file: TagResult['files'][number]): string | undefined {
  const response = file.response;
  if (response && file.filename === response.items[0].file.filename_safe && response.items[0].file.filename !== file.filename) {
    return response.items[0].file.filename;
  }
  return undefined;
}


// accepts an IANA name (`america/new_york`), the enum name (`AMERICA_NEW_YORK`), or an abbreviation/city from the display text (`EST`, `alaska`)
// `image.png` -> `image_2.png` if the tag already has a file with that name, `attachment://` can only point at one
function getUniqueFilename(tag: TagResult, filename: string): string {
  const taken = new Set(tag.files.map((file) => file.filename));
  if (!taken.has(filename)) {
    return filename;
  }
  const dot = filename.lastIndexOf('.');
  const [ base, extension ] = (0 < dot) ? [filename.slice(0, dot), filename.slice(dot)] : [filename, ''];
  for (let i = 2; ; i++) {
    const unique = `${base}_${i}${extension}`;
    if (!taken.has(unique)) {
      return unique;
    }
  }
}

// tag replies suppress embeds now, which broke the old tags that are nothing but a link that used to embed. a tag
// whose whole content is one discord cdn link, klipy gif page (the api's klipy service downloads those) or direct media
// file link, `||spoilered||` or not, runs as if it was `{attach:link}`. `<link>` is left alone, its author never
// wanted the embed
const REGEX_LONE_MEDIA_URL = /^(\|\|)?\s*(https?:\/\/[^\s<>|{}]+)\s*\1$/i;
// links from these attach whatever their path ends with
const REGEX_LONE_MEDIA_URL_HOST = /^(?:cdn\.discordapp\.(?:com|net)|media\.discordapp\.net|images-ext-[0-9]+\.discordapp\.net|(?:www\.)?klipy\.com)$/i;
// links to a .txt stay links, an attached text file isn't what those tags showed
const LONE_MEDIA_URL_EXTENSIONS = new Set(ATTACHMENT_EXTENSIONS.filter((extension) => extension !== 'txt'));

export function getLoneMediaUrl(content: string): {spoiler: boolean, url: string} | null {
  const match = content.trim().match(REGEX_LONE_MEDIA_URL);
  if (!match) {
    return null;
  }
  const [ , spoiler, url ] = match;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch(error) {
    return null;
  }
  if (!REGEX_LONE_MEDIA_URL_HOST.test(parsed.hostname)) {
    const filename = parsed.pathname.slice(parsed.pathname.lastIndexOf('/') + 1);
    const dot = filename.lastIndexOf('.');
    if (dot <= 0 || !LONE_MEDIA_URL_EXTENSIONS.has(filename.slice(dot + 1).toLowerCase())) {
      return null;
    }
  }
  return {spoiler: !!spoiler, url};
}

// `content` is the tag's stored content, the check runs on it so only tags that are literally just the link count
// (not ones that build a link). the parsed text is what gets attached, it holds the refreshed url if discord's expired
export async function attachLoneMediaUrl(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  content: string,
): Promise<void> {
  if (
    tag.files.length ||
    tag.embeds.length ||
    tag.pages.length ||
    (tag.components && tag.components.components.length) ||
    !getLoneMediaUrl(content)
  ) {
    return;
  }
  const lone = getLoneMediaUrl(tag.text);
  if (!lone) {
    return;
  }
  try {
    await attachFileFromUrl(context, tag, lone.url, {spoiler: lone.spoiler});
  } catch(error) {
    // deleted, too big, timed out... the tag just shows its link like it did before
    return;
  }
  tag.text = '';
}

// downloads a url into the tag's files (`{attach}`, and media urls in embeds/components)
async function attachFileFromUrl(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  urlString: string,
  options: {description?: string, filename?: string, spoiler?: boolean, uniqueFilename?: boolean} = {},
): Promise<TagResult['files'][number]> {
  if (tag.limits.MAX_ATTACHMENTS <= tag.files.length) {
    throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
  }

  const url = await Parameters.url(urlString.trim(), context);

  const cachedResults = getExecutionCache(attachmentResults, tag);

  try {
    const maxFileSize = context.maxAttachmentSize;
    let cached = cachedResults.get(url);
    if (!cached) {
      increaseNetworkRequests(tag);
      const response = await withDeadline(context, tag, (signal) => utilitiesFetchMedia(context, {
        maxFileSize,
        safe: DefaultParameters.safe(context),
        url,
      }).then((x) => jobWaitForResponse(context, x, signal)));
      cached = {
        data: (response.items[0].file.value) ? Buffer.from(response.items[0].file.value, 'base64') : Buffer.alloc(0),
        response: stripFileResponse(response),
      };
      cachedResults.set(url, cached);
    }
    const { response } = cached;

    let filename = options.filename || response.items[0].file.filename_safe;
    if (options.uniqueFilename) {
      filename = getUniqueFilename(tag, filename);
    }

    let data: Buffer | string = cached.data;
    if (response.items[0].file.metadata.mimetype.startsWith('text/')) {
      data = data.toString();
    }

    if (maxFileSize < data.length) {
      throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
    }

    assertTotalFileSize(context, tag, data.length);
    tag.variables[PrivateVariables.FILE_SIZE] += data.length;

    const file = {
      buffer: data,
      description: options.description,
      filename,
      response,
      spoiler: options.spoiler,
      url,
    };
    tag.files.push(file);
    return file;
  } catch(error) {
    log.debug(error);
    throw error;
  }
}


function resolveTimezone(value: string): string | null {
  const insensitive = value.toLowerCase().replace(/\s+/g, '_');
  for (let key in Timezones) {
    const timezone = (Timezones as any)[key] as string;
    if (timezone.toLowerCase() === insensitive || key.toLowerCase() === insensitive) {
      return timezone;
    }
  }

  const upper = value.toUpperCase();
  const lower = value.toLowerCase();
  for (let timezone in TimezonesToText) {
    const text = (TimezonesToText as any)[timezone] as string;
    if (text && text.includes(`(${upper})`)) {
      return timezone;
    }
  }
  if (lower.length < 3) {
    return null;
  }
  for (let timezone in TimezonesToText) {
    const text = (TimezonesToText as any)[timezone] as string;
    if (text && text.toLowerCase().includes(lower)) {
      return timezone;
    }
  }
  return null;
}


// strips the user object out since the AI only ever sees the command user's reminders
function serializeReminderForTag(reminder: RestResponsesRaw.Reminder) {
  return {
    channel_id: reminder.channel_id,
    content: reminder.content,
    guild_id: reminder.discord_guild_id,
    id: reminder.id,
    is_all_day: reminder.is_all_day,
    position: reminder.position,
    timestamp_end: reminder.timestamp_end,
    timestamp_start: reminder.timestamp_start,
  };
}


// fallback settings accept the function's names (`search.google.images`) or the enum names (`SEARCH_GOOGLE_IMAGES`)
// `choices` maps the function to store to the functions/names that select it
function parseFallbackSetting(value: string, choices: Record<string, Array<string>>): string | null {
  const insensitive = value.toLowerCase();
  const upper = value.toUpperCase();
  for (let tagFunction in choices) {
    for (let choice of choices[tagFunction]) {
      if (choice === upper) {
        return tagFunction;
      }
      if (choice in TagFunctionsToString && (TagFunctionsToString as any)[choice].includes(insensitive)) {
        return tagFunction;
      }
    }
  }
  return null;
}


// accepts the style names (`RELATIVE`, case insensitive) and discord's letters (`R`, case sensitive)
export function parseMarkupTimestampStyle(value: string): MarkupTimestampStyles | undefined {
  value = value.trim();
  if ((Object.values(MarkupTimestampStyles) as Array<string>).includes(value)) {
    return value as MarkupTimestampStyles;
  }
  const insensitive = value.toUpperCase();
  if (insensitive in MarkupTimestampStyles) {
    return (MarkupTimestampStyles as any)[insensitive] as MarkupTimestampStyles;
  }
  return undefined;
}


// not every node version has `crypto.randomUUIDv7()`
export function randomUUIDv7(): string {
  if (typeof((crypto as any).randomUUIDv7) === 'function') {
    return (crypto as any).randomUUIDv7();
  }

  // 48 bit unix timestamp in milliseconds, then version 7, then variant 10, the rest is random
  const bytes = crypto.randomBytes(16);
  let timestamp = Date.now();
  for (let i = 5; 0 <= i; i--) {
    bytes[i] = timestamp % 256;
    timestamp = Math.floor(timestamp / 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}


export function increaseAIExecutions(tag: TagResult, amount: number = 1) {
  if (amount) {
    tag.variables[PrivateVariables.AI_EXECUTIONS] += amount;
  }
  if (tag.limits.MAX_AI_EXECUTIONS < tag.variables[PrivateVariables.AI_EXECUTIONS]) {
    throw new TagError(tag.translate('tagscript.tag_attempted_to_use_too_many_ai', {max: tag.limits.MAX_AI_EXECUTIONS.toLocaleString()}));
  }
}


export function increaseAPIManipulations(tag: TagResult, amount: number = 1) {
  if (amount) {
    tag.variables[PrivateVariables.API_MANIPULATIONS] += amount;
  }
  if (tag.limits.MAX_API_MANIPULATIONS < tag.variables[PrivateVariables.API_MANIPULATIONS]) {
    throw new TagError(tag.translate('tagscript.tag_attempted_to_use_too_many_api', {max: tag.limits.MAX_API_MANIPULATIONS.toLocaleString()}));
  }
}


export function increaseComponentExecutions(tag: TagResult, amount: number = 1) {
  if (amount) {
    tag.variables[PrivateVariables.COMPONENT_EXECUTIONS] += amount;
  }
  if (tag.limits.MAX_COMPONENT_EXECUTIONS < tag.variables[PrivateVariables.COMPONENT_EXECUTIONS]) {
    throw new TagError(tag.translate('tagscript.tag_attempted_to_use_too_many_component', {max: tag.limits.MAX_COMPONENT_EXECUTIONS.toLocaleString()}));
  }
}


// how many function calls run between giving the event loop back, a tag is one long chain of already-resolved
// promises otherwise and blocks every other guild on the process until it finishes
const FUNCTION_CALLS_PER_YIELD = 200;
// and whenever this long went by without giving it back, 200 calls of slow functions (big {replace}s, huge {range}s)
// blocked it for seconds. shared by every tag on the process, it's the event loop's time either way
const FUNCTION_CALLS_MAX_BLOCK_MS = 50;
let functionCallsLastYield = Date.now();
// how many brackets/escapes the parse loop goes through between checking if it should give the event loop back
const PARSE_STEPS_PER_YIELD_CHECK = 4096;

// {range} with more digits than this stays as text, see there
const MAX_RANGE_DIGITS = 4096;
// {oneof} only fuzzy searches this many (unique) choices, the exact match pass still looks at all of them
const MAX_ONE_OF_FUZZY_CHOICES = 10000;

export async function increaseFunctionCalls(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
): Promise<void> {
  const calls = ++(tag.variables as any)[PrivateVariables.FUNCTION_CALLS];
  if (tag.limits.MAX_FUNCTION_CALLS < calls) {
    const max = tag.limits.MAX_FUNCTION_CALLS.toLocaleString();
    throw new TagError(getCachedTranslator(context).translate('tagscript.tag_attempted_to_use_too_many_function_calls', {max}));
  }
  checkDeadline(context, tag);
  if (calls % FUNCTION_CALLS_PER_YIELD === 0) {
    await yieldEventLoop();
    checkDeadline(context, tag);
  } else if (await yieldEventLoopIfBlocking()) {
    checkDeadline(context, tag);
  }
}

async function yieldEventLoop(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
  functionCallsLastYield = Date.now();
}

// whether it gave the event loop back
async function yieldEventLoopIfBlocking(): Promise<boolean> {
  if (FUNCTION_CALLS_MAX_BLOCK_MS <= Date.now() - functionCallsLastYield) {
    await yieldEventLoop();
    return true;
  }
  return false;
}


// the best premium tier between the invoking user and the server's owner (or the group dm's owner, like {ai} checks)
// the name is the raw text before `:`, it's never parsed, so `{{choose:req|request}:...}` can't be used to get around this
function checkFunctionAllowed(tag: TagResult, scriptName: string): void {
  const { blockedFunctions, blocksCode } = tag.context;
  if (!blockedFunctions && !blocksCode) {
    return;
  }
  // code languages are checked first, same as when running it
  if (blocksCode && getCodeLanguage(scriptName)) {
    throw new TagError(tag.translate('tagscript.function_not_allowed', {name: scriptName}));
  }
  const TAG_FUNCTION = getTagFunctionByName(scriptName);
  if (blockedFunctions && TAG_FUNCTION && blockedFunctions.has(TAG_FUNCTION)) {
    throw new TagError(tag.translate('tagscript.function_not_allowed', {name: scriptName}));
  }
}


// the member/user that no-argument user functions describe, see `TagContext.targetMember`
function getTargetMember(context: Command.Context | Interaction.InteractionContext, tag: TagResult): Structures.Member | null {
  return tag.context.targetMember || context.member || null;
}

function getTargetUser(context: Command.Context | Interaction.InteractionContext, tag: TagResult): Structures.User {
  return (tag.context.targetMember) ? tag.context.targetMember.user : context.user;
}


// picks how long the tag (or a pipe) can run, it's never lower than the base MAX_TIME
export async function getMaxTime(
  context: Command.Context | Interaction.InteractionContext,
  limits: TagLimits,
  tagContext?: TagContext,
): Promise<number> {
  return (await getMaxTimeTier(context, limits, tagContext)).maxTime;
}


// `getMaxTime` plus which tier gave it, for the line under a slow tag's thinking text. a tier only takes over when it
// gives at least as much time, so a tie (a premium user running a verified directory tag) shows the user's own
export async function getMaxTimeTier(
  context: Command.Context | Interaction.InteractionContext,
  limits: TagLimits,
  tagContext?: TagContext,
): Promise<{maxTime: number, tier: TimeLimitTier}> {
  let result: {maxTime: number, tier: TimeLimitTier} = {maxTime: limits.MAX_TIME, tier: 'free'};
  const raise = (maxTime: number, tier: TimeLimitTier) => {
    if (result.maxTime <= maxTime) {
      result = {maxTime, tier};
    }
    return result;
  };

  if (tagContext && tagContext.directoryVerified) {
    // a verified directory tag runs like it's premium, plus can still raise it below
    raise(limits.MAX_TIME_PREMIUM, 'directory');
  }
  let user: Awaited<ReturnType<typeof UserStore.getOrFetch>> = null;
  try {
    user = await UserStore.getOrFetch(context, context.userId);
  } catch(error) {
    // no user means no premium
  }
  if (user && user.isPremiumMax) {
    // nothing is higher, skip looking at the server
    return raise(limits.MAX_TIME_PREMIUM_MAX, 'premium_max');
  }
  if (user && user.isPremiumPlus) {
    // a premium server gives less, skip looking at it
    return raise(limits.MAX_TIME_PREMIUM_PLUS, 'premium_plus');
  }
  if (user && user.isPremium) {
    // a premium server gives less than premium, so it can't raise this either
    return raise(limits.MAX_TIME_PREMIUM, 'premium');
  }

  // members who gave the server a premium server slot (and a group dm's owner)
  const users = await getServerPremiumUsers(context);
  if (users.length) {
    raise(limits.MAX_TIME_PREMIUM_FROM_SERVER, 'premium_server');
  }
  return result;
}


// a failed job with a code is the api saying what was wrong with what the tag asked for (safety, too big, etc..), without
// one it broke on the api's side, which already reported it
function createJobError(tag: TagResult, job: RestResponsesRaw.JobResponse): Error {
  const message = tag.translate('tagscript.job_error', {error: job.result.error});
  const apiError = getJobApiError(job);
  return (apiError && apiError.code !== ApiErrorCodes.UNKNOWN) ? new TagError(message) : new Error(message);
}


type TagDeadline = Pick<TagResult, 'limits' | 'variables'>;

function createTimeoutError(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagDeadline,
): TagTimeoutError {
  const max = (tag.limits.MAX_TIME / 1000).toLocaleString();
  return new TagTimeoutError(getCachedTranslator(context).translate('tagscript.tag_took_too_long_to_run', {max}));
}


// the deadline is shared by called tags and arguments, once it passes every check throws again so a function that
// swallows errors can't keep the tag going
export function checkDeadline(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagDeadline,
): void {
  if ((tag.variables as any)[PrivateVariables.DEADLINE] <= Date.now()) {
    throw createTimeoutError(context, tag);
  }
}


// for network awaits, stops waiting once the deadline passes. `signal` aborts the request itself where the caller
// can pass it along, otherwise the request finishes in the background and its result is ignored
export async function withDeadline<T>(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagDeadline,
  func: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  checkDeadline(context, tag);
  const remaining = (tag.variables as any)[PrivateVariables.DEADLINE] - Date.now();
  const signal = AbortSignal.timeout(Math.max(remaining, 1));

  let onAbort!: () => void;
  const aborted = new Promise<never>((resolve, reject) => {
    onAbort = () => reject(createTimeoutError(context, tag));
    signal.addEventListener('abort', onAbort, {once: true});
  });
  try {
    return await Promise.race([func(signal), aborted]);
  } catch(error) {
    // the request's own abort error can win the race, report it as the timeout
    if (signal.aborted) {
      throw createTimeoutError(context, tag);
    }
    throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
    aborted.catch(() => {});
  }
}


export function increaseNetworkRequests(tag: TagResult, amount: number = 1) {
  if (amount) {
    tag.variables[PrivateVariables.NETWORK_REQUESTS] += amount;
  }
  if (tag.limits.MAX_NETWORK_REQUESTS < tag.variables[PrivateVariables.NETWORK_REQUESTS]) {
    throw new TagError(tag.translate('tagscript.tag_attempted_to_use_too_many_network', {max: tag.limits.MAX_NETWORK_REQUESTS.toLocaleString()}));
  }
}


export function increaseNetworkRequestsML(tag: TagResult, amount: number = 1) {
  if (amount) {
    tag.variables[PrivateVariables.NETWORK_REQUESTS_ML] += amount;
  }
  if (tag.limits.MAX_NETWORK_REQUESTS_ML < tag.variables[PrivateVariables.NETWORK_REQUESTS_ML]) {
    throw new TagError(tag.translate('tagscript.tag_attempted_to_use_too_many_machine', {max: tag.limits.MAX_NETWORK_REQUESTS_ML.toLocaleString()}));
  }
}


export function increaseNetworkRequestsSafety(tag: TagResult, amount: number = 1) {
  if (amount) {
    tag.variables[PrivateVariables.NETWORK_REQUESTS_SAFETY] += amount;
  }
  if (tag.limits.MAX_NETWORK_REQUESTS_SAFETY < tag.variables[PrivateVariables.NETWORK_REQUESTS_SAFETY]) {
    throw new TagError(tag.translate('tagscript.tag_attempted_to_use_too_many_safety', {max: tag.limits.MAX_NETWORK_REQUESTS_SAFETY.toLocaleString()}));
  }
}


// {math} and {replace} each have their own timeout, but nothing stopped a tag from running hundreds of them
// `measure` gives the time to charge from the result when the wall time isn't it ({math} waiting its turn for a shared
// worker isn't processing). errors are charged the wall time, they end the tag anyways
export async function withSyncTimeBudget<T>(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  func: () => Promise<T> | T,
  measure?: (value: T) => number,
): Promise<T> {
  const max = tag.limits.MAX_SYNC_TIME;
  if (max <= (tag.variables as any)[PrivateVariables.SYNC_TIME]) {
    throw new TagError(getCachedTranslator(context).translate('tagscript.tag_used_too_much_processing_time', {
      max: max.toLocaleString(),
    }));
  }
  const started = Date.now();
  let took: number | null = null;
  try {
    const value = await func();
    if (measure) {
      took = measure(value);
    }
    return value;
  } finally {
    (tag.variables as any)[PrivateVariables.SYNC_TIME] += (took === null) ? Date.now() - started : took;
  }
}


export function increaseTagExecutions(tag: TagResult, amount: number = 1) {
  if (amount) {
    tag.variables[PrivateVariables.TAG_EXECUTIONS] += amount;
  }
  if (tag.limits.MAX_TAG_EXECUTIONS < tag.variables[PrivateVariables.TAG_EXECUTIONS]) {
    throw new TagError(tag.translate('tagscript.tag_attempted_to_use_too_many_tag', {max: tag.limits.MAX_TAG_EXECUTIONS.toLocaleString()}));
  }
}


// discord allows 40 components in a components v2 message (`MAX_COMPONENTS_V2` in the paginator)
// the page buttons (an action row with 5 buttons) and the page's content take 7 of them
// (not imported from the paginator, the paginator imports this file through the formatters)
export const MAX_PAGE_COMPONENTS = 40 - 7;

const PAGE_COMPONENT_TYPES_TOP_LEVEL = [
  MessageComponentTypes.ACTION_ROW,
  MessageComponentTypes.CONTAINER,
  MessageComponentTypes.FILE,
  MessageComponentTypes.MEDIA_GALLERY,
  MessageComponentTypes.SECTION,
  MessageComponentTypes.SEPARATOR,
  MessageComponentTypes.TEXT_DISPLAY,
];

// components v2 layouts for a page, the paginator owns the buttons so only link buttons are allowed
export function parsePageComponents(data: unknown, tag: TagResult): Array<Record<string, any>> | undefined {
  if (!Array.isArray(data) || !data.length) {
    return undefined;
  }

  let amount = 0;
  const check = (component: Record<string, any>): void => {
    amount++;
    switch (component.type) {
      case MessageComponentTypes.BUTTON: {
        if (!component.url) {
          throw new TagError(tag.translate('tagscript.page_components_must_not_be_interactive'));
        }
      }; break;
      case MessageComponentTypes.SELECT_MENU: {
        throw new TagError(tag.translate('tagscript.page_components_must_not_be_interactive'));
      };
    }
    if (Array.isArray(component.components)) {
      for (let child of component.components) {
        check(child);
      }
    }
    if (component.accessory && typeof(component.accessory) === 'object') {
      check(component.accessory);
    }
  };

  const components: Array<Record<string, any>> = [];
  for (let x of data) {
    if (!x || typeof(x) !== 'object') {
      throw new TagError(tag.translate('tagscript.invalid_page_given'));
    }
    const component = parseComponentFromData(x, undefined, undefined, tag.translate);
    if (!PAGE_COMPONENT_TYPES_TOP_LEVEL.includes(component.type)) {
      if (component.type === MessageComponentTypes.BUTTON) {
        throw new TagError(tag.translate('tagscript.components.buttons_must_only_be_in_action_rows_or'));
      }
      throw new TagError(tag.translate('tagscript.page_components_must_not_be_interactive'));
    }
    check(component);
    components.push(component);
  }
  if (MAX_PAGE_COMPONENTS < amount) {
    throw new TagError(tag.translate('tagscript.page_components_surpassed_max_of', {max: MAX_PAGE_COMPONENTS}));
  }
  return components;
}


// `$FILE_1` as a media url in an embed/component is the tag's 1st attachment so far, same numbering as `FILE_1` in code
const MEDIA_FILE_REFERENCE_REGEX = /^\$FILE_([0-9]+)$/;

function getAttachmentUrlForFile(file: TagResult['files'][number]): string {
  // detritus uploads spoilered files as `SPOILER_filename`, the reference has to use the uploaded name
  const filename = (file.spoiler && !file.filename.startsWith('SPOILER_')) ? `SPOILER_${file.filename}` : file.filename;
  return `attachment://${filename}`;
}

// `$FILE_n` is that file, attachments, discord's own assets and the tag's own nsb.gg uploads stay as is. anything else
// (outside urls, discord attachments) gets downloaded into the tag's files like `{attach}` and pointed at, if the tag
// has room for it. file components need an actual attachment, so assets/uploads get downloaded for those too
export async function resolveMediaUrl(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  url: string,
  requireAttachment: boolean = false,
): Promise<string> {
  const match = url.trim().match(MEDIA_FILE_REFERENCE_REGEX);
  if (match) {
    const file = tag.files[parseInt(match[1]) - 1];
    if (!file || !file.buffer || file.deleted) {
      throw new TagError(tag.translate('tagscript.invalid_file_provided'));
    }
    return getAttachmentUrlForFile(file);
  }
  if (isAttachmentUrl(url) || (!requireAttachment && isDiscordAssetUrl(url))) {
    return url;
  }
  if (!requireAttachment && isTagStorageMediaUrl(tag, url)) {
    return url.trim();
  }
  // not a url we can download, the parser's check throws the error for it
  if (!/^https?:\/\//i.test(url.trim()) || tag.limits.MAX_ATTACHMENTS === 0) {
    return url;
  }
  // the same url in multiple places (or already `{attach}`ed) is only downloaded once
  const existing = tag.files.find((file) => file.url === url && file.buffer && !file.deleted);
  if (existing) {
    return getAttachmentUrlForFile(existing);
  }
  const file = await attachFileFromUrl(context, tag, url, {uniqueFilename: true});
  return getAttachmentUrlForFile(file);
}

// resolves (downloading if needed) and checks the media urls of a built embed. this runs after every embed/component
// of the output has been built, so an invalid one errors before anything gets downloaded for it
export async function resolveEmbedMediaUrls(
  context: Command.Context | Interaction.InteractionContext,
  embed: Embed,
  tag: TagResult,
): Promise<void> {
  const targets: Array<[Record<string, any> | null | undefined, string]> = [
    [embed.author, 'iconUrl'],
    [embed.footer, 'iconUrl'],
    [embed.image, 'url'],
    [embed.thumbnail, 'url'],
    [embed.video, 'url'],
  ];
  for (let [ object, urlKey ] of targets) {
    if (object && typeof(object[urlKey]) === 'string' && object[urlKey]) {
      object[urlKey] = await resolveMediaUrl(context, tag, object[urlKey]);
      if (!isAllowedTagMediaUrl(tag, object[urlKey])) {
        throw new TagError(tag.translate('tagscript.embed_media_urls_must_be_attachments'));
      }
    }
  }
}

// resolves (downloading if needed) and checks the media urls of components from `parseComponentFromData()`, which
// only checks their structure. every parsed component has to go through this before it's sent
export async function resolveComponentMediaUrls(
  context: Command.Context | Interaction.InteractionContext,
  components: Array<Record<string, any>>,
  tag: TagResult,
): Promise<void> {
  for (let component of components) {
    switch (component.type) {
      case MessageComponentTypes.FILE: {
        component.file.url = await resolveMediaUrl(context, tag, component.file.url, true);
        if (!isAttachmentUrl(component.file.url)) {
          throw new TagError(tag.translate('tagscript.components.file_media_object_url_must_be_an_attachment'));
        }
      }; break;
      case MessageComponentTypes.MEDIA_GALLERY: {
        for (let item of component.items) {
          item.media.url = await resolveMediaUrl(context, tag, item.media.url);
          if (!isAllowedTagMediaUrl(tag, item.media.url)) {
            throw new TagError(tag.translate('tagscript.components.media_gallery_item_url_must_be_an_attachment'));
          }
        }
      }; break;
      case MessageComponentTypes.THUMBNAIL: {
        component.media.url = await resolveMediaUrl(context, tag, component.media.url);
        if (!isAllowedTagMediaUrl(tag, component.media.url)) {
          throw new TagError(tag.translate('tagscript.components.thumbnail_media_object_url_must_be_an_attachment'));
        }
      }; break;
    }
    if (Array.isArray(component.components)) {
      await resolveComponentMediaUrls(context, component.components, tag);
    }
    if (component.accessory) {
      await resolveComponentMediaUrls(context, [component.accessory], tag);
    }
  }
}

// resolves the media of pages added since `start`, once they've all been built
async function resolvePagesMediaUrls(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  start: number,
): Promise<void> {
  for (let page of tag.pages.slice(start)) {
    for (let embed of page.embeds || []) {
      await resolveEmbedMediaUrls(context, embed, tag);
    }
    if (page.components) {
      await resolveComponentMediaUrls(context, page.components, tag);
    }
  }
}


export function checkTagComponentsLimit(components: TagResultComponents | null, translate: Translator['translate']) {
  if (components && components.components.length) {
    let actionRows: number = 0;
    let buttons: number = 0;
    for (let component of components.components) {
      switch (component.type) {
        case MessageComponentTypes.ACTION_ROW: {
          actionRows++;
          if (buttons) {
            throw new TagError(translate('tagscript.only_support_actionrows_or_buttons_not_both'));
          }
          /*
          for (let x of component.components) {
            if (25 <= buttons) {
              throw new TagError(translate('tagscript.tagscript_only_supports_up_to_25_buttons'));
            }
            switch (x.type) {
              case MessageComponentTypes.BUTTON: buttons++; break;
            }
          }
          */
        }; break;
        case MessageComponentTypes.BUTTON: {
          buttons++;
          if (actionRows) {
            throw new TagError(translate('tagscript.only_support_actionrows_or_buttons_not_both'));
          }
        }; break;
      }
      if (5 < actionRows) {
        throw new TagError(translate('tagscript.tagscript_only_supports_up_to_5_action'));
      }
      if (25 < buttons) {
        throw new TagError(translate('tagscript.tagscript_only_supports_up_to_25_buttons'));
      }
    }
  }
}


export function resetTagLimits(tag: TagResult) {
  const variables = tag.variables;
  (variables as any)[PrivateVariables.ITERATIONS_REMAINING] = tag.limits.MAX_ITERATIONS;
  (variables as any)[PrivateVariables.AI_EXECUTIONS] = 0;
  (variables as any)[PrivateVariables.API_MANIPULATIONS] = 0;
  (variables as any)[PrivateVariables.COMPONENT_EXECUTIONS] = 0;
  (variables as any)[PrivateVariables.NETWORK_REQUESTS] = 0;
  (variables as any)[PrivateVariables.NETWORK_REQUESTS_ML] = 0;
  (variables as any)[PrivateVariables.NETWORK_REQUESTS_SAFETY] = 0;
  (variables as any)[PrivateVariables.FILE_SIZE] = 0;
  (variables as any)[PrivateVariables.FUNCTION_CALLS] = 0;
  // the {math}/{replace} budget, a press after a tag that used it up errored on its first {math}
  (variables as any)[PrivateVariables.SYNC_TIME] = 0;
  (variables as any)[PrivateVariables.TAG_EXECUTIONS] = 0;
  (variables as any)[PrivateVariables.DEADLINE] = Date.now() + tag.limits.MAX_TIME;
  attachmentResults.delete(variables[PrivateVariables.RESULTS]);
  // another press can come much later, the storage could have changed since
  storageResults.delete(variables[PrivateVariables.RESULTS]);
  tag.files = [];
}


export function split(value: string, amount: number = 0): Array<string> {
  if (!value.includes(TagSymbols.SPLITTER_ARGUMENT)) {
    return [value];
  }

  let depth = 0;
  let position = 0;
  let text = '';
  // the value ended right after a splitter, that's an empty last argument. only the regex path below kept it, so
  // `{set:x|}` set `x` to nothing but `{set:{get:k}|}` had no value at all and crashed
  let endsWithEmpty = false;

  const args: Array<string> = [];
  while (position < value.length) {
    // the last argument (when there's a limit) is always the raw rest of the value, escapes and all. functions like
    // {if}/{foreach} parse it again as code. it used to be unescaped when nothing came after it and raw otherwise, so
    // `{set:x|a\|b}` and `{set:x|a\|b|c}` stored `a\|b` differently
    if (amount && args.length === amount - 1 && !text) {
      args.push(value.slice(position));
      endsWithEmpty = false;
      position = value.length;
      break;
    }
    if (amount && amount <= args.length) {
      if (args.length) {
        args[args.length - 1] += value.slice(position - 1);
      }
      break;
    }

    if (depth === 0 && !text) {
      // find next left bracket
      const nextLeftBracket = value.indexOf(TagSymbols.BRACKET_LEFT, position);
      if (nextLeftBracket === -1) {
        const remaining = value.slice(position);
        const parts = remaining.split(REGEX_ARGUMENT_SPLITTER);
        if (amount && parts.length > amount - args.length) {
          const headCount = amount - args.length - 1;
          let consumed = 0;
          for (let i = 0; i < headCount; i++) {
            args.push(parts[i].replace(REGEX_ARGUMENT_SPLITTER_ESCAPE_REPLACEMENT, TagSymbols.SPLITTER_ARGUMENT));
            consumed += parts[i].length + TagSymbols.SPLITTER_ARGUMENT.length;
          }
          args.push(remaining.slice(consumed)); // raw tail, splitters preserved
        } else {
          for (let i = 0; i < parts.length; i++) {
            if (amount && args.length === amount - 1) {
              // the last argument stays raw, see above
              args.push(parts.slice(i).join(TagSymbols.SPLITTER_ARGUMENT));
              break;
            }
            args.push(parts[i].replace(REGEX_ARGUMENT_SPLITTER_ESCAPE_REPLACEMENT, TagSymbols.SPLITTER_ARGUMENT));
          }
        }
        endsWithEmpty = false;
        position = value.length;
        continue;
      }
    }

    let result = value.slice(position, ++position);
    text += result;
    endsWithEmpty = false;
    switch (result) {
      case TagSymbols.SPLITTER_ARGUMENT: {
        if (depth <= 0) {
          // use the arg, we arent in the function anymore
          args.push(text.slice(0, -1));
          text = '';
          endsWithEmpty = true;
        }
      }; break;
      case TagSymbols.IGNORE: {
        const nextValue = value.slice(position, position + 1);
        if (nextValue === TagSymbols.BRACKET_LEFT) {
          depth--;
        } else if (nextValue === TagSymbols.BRACKET_RIGHT) {
          depth++;
        } else if (nextValue === TagSymbols.SPLITTER_ARGUMENT) {
          if (depth <= 0) {
            // `\|` is a literal `|`, same as the regex path above
            text = text.slice(0, -1) + TagSymbols.SPLITTER_ARGUMENT;
          } else {
            // inside a nested function keep the escape, that function splits its own arguments
            // (unescaping here turned `{choose:{choose:a\|b}|c}` into `{choose:a|b}`)
            text += TagSymbols.SPLITTER_ARGUMENT;
          }
          position++;
        }
      }; break;
      case TagSymbols.BRACKET_LEFT: {
        // start of the script
        depth++;
      }; break;
      case TagSymbols.BRACKET_RIGHT: {
        // end of the script. a stray `}` (from a variable or json) can't go below 0, `a}|{b|c}` split at the `|`
        // inside of `{b|c}` once the next `{` only brought it back to 0
        if (0 < depth) {
          depth--;
        }
      }; break;
    }
  }

  if (text) {
    args.push(text);
  } else if (endsWithEmpty && (!amount || args.length < amount)) {
    args.push('');
  }
  return args;
}


function parseInnerScript(value: string, shouldTrim: boolean = true): [string, string] {
  let scriptName: string;
  let arg: string;

  // remove the brackets from both sides of the value
  value = value.slice(1, value.length - 1);
  if (shouldTrim) {
    value = value.trim();
  }

  const firstSplitter = value.indexOf(TagSymbols.SPLITTER_FUNCTION);
  if (firstSplitter === -1) {
    scriptName = value;
    arg = '';
  } else {
    scriptName = value.slice(0, firstSplitter);
    arg = value.slice(firstSplitter + 1);
  }

  return [scriptName.toLowerCase(), arg];
}


async function parseValue(
  context: Command.Context | Interaction.InteractionContext,
  tag: TagResult,
  value: string,
): Promise<string> {
  if (value.includes(TagSymbols.BRACKET_LEFT)) {
    const argParsed = await parse(context, value, '', tag.variables, tag.context, tag.limits, tag.files);
    normalizeTagResults(tag, argParsed, false);
    return argParsed.text;
  }
  return value.trim();
}


function normalizeTagResults(main: TagResult, other: TagResult, content: boolean = true): void {
  if (content) {
    // the main tag's own parse loop also checks this, but a child result can be appended many times before that runs
    if (main.limits.MAX_TEXT_LENGTH < main.text.length + other.text.length) {
      throw new TagError(main.translate('tagscript.text_exceeded_bytes', {max: main.limits.MAX_TEXT_LENGTH}));
    }
    main.text += other.text;
  }

  if (other.components) {
    if (main.components) {
      main.components.components = [...main.components.components, ...other.components.components];
      checkTagComponentsLimit(main.components, main.translate);
      if (other.components.onTimeout) {
        main.components.onTimeout = other.components.onTimeout;
      }
    } else {
      main.components = other.components;
    }
  }

  if (main.limits.MAX_EMBEDS < main.embeds.length + other.embeds.length) {
    throw new TagError(main.translate('tagscript.embeds_surpassed_max_embeds_length_of', {max: main.limits.MAX_EMBEDS}));
  }
  for (let embed of other.embeds) {
    main.embeds.push(embed);
  }

  // todo: must be a better way than this
  if (other.files !== main.files) {
    for (let file of other.files) {
      if (!main.files.includes(file)) {
        main.files.push(file);
      }
    }
  }

  if (main.limits.MAX_ATTACHMENTS < main.files.length) {
    throw new TagError(main.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: main.limits.MAX_ATTACHMENTS}));
  }

  if (main.limits.MAX_PAGES < main.pages.length + other.pages.length) {
    throw new TagError(main.translate('tagscript.pages_surpassed_max_page_length_of', {max: main.limits.MAX_PAGES}));
  }
  for (let page of other.pages) {
    main.pages.push(page);
  }
}


const ScriptTags = Object.freeze({
  _code: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult, language: CodeLanguages, version?: string | null): Promise<boolean> => {
    // {python:code}

    // nothing (or only spaces) after the name isn't a code call, it stays as text. js template literals like `${PL}`
    // turned into an empty perl call and vanished
    arg = arg.trim();
    if (!arg) {
      return false;
    }

    if (arg.startsWith('```') && arg.endsWith('```')) {
      const { language, text } = Parameters.codeblock(arg);
      arg = text;
    }

    if (!arg) {
      return true;
    }

    increaseNetworkRequests(tag);

    const blobs: {
      channel: string | null,
      global: string | null,
      server: string | null,
      user: string | null,
    } = {channel: null, global: null, server: null, user: null};

    let storage: TagStorage = {channel: {}, global: {}, server: {}, user: {}};

    // storage only reaches the code through stdin (`discord.storage`/`discord.blobs` or the raw json) and only gets
    // saved from `__internals__.json`, both need the word. code that never names it skips the 2 storage requests and
    // runs like an unsaved tag, saves included (blobs are put as a full set, a write without the fetch would wipe them)
    const tagId = (/storage|blob/i.test(arg)) ? getStorageTagId(context) : null;
    const tagContextIds = (tagId) ? await resolveTagContextIds(context, tag) : null;

    if (tagId && tagContextIds) {
      {
        // tag storage goes through our api, so it counts like any other request
        increaseNetworkRequests(tag);
        const response = await withDeadline(context, tag, () => fetchTagBlobs(context, tagId, {
          channelId: context.channelId!,
          communityId: tagContextIds.communityId,
          userId: tagContextIds.userId,
        }));
        for (let key of Object.keys(response)) {
          const storageType = parseInt(key) as TagBlobStorageTypes;
          switch (storageType) {
            case TagBlobStorageTypes.CHANNEL: {
              blobs.channel = response[storageType];
            }; break;
            case TagBlobStorageTypes.GUILD: {
              blobs.server = response[storageType];
            }; break;
            case TagBlobStorageTypes.USER: {
              blobs.user = response[storageType];
            }; break;
            case TagBlobStorageTypes.GLOBAL: {
              blobs.global = response[storageType];
            }; break;
          }
        }
      }
      // what's stored right now, it decides what the code's changes save
      storage = await fetchTagStorage(context, tag, tagId, false);
    }

    const variables = Object.assign({
      [PrivateVariables.FILES]: tag.files.map((file) => {
        return {description: file.description, filename: file.filename};
      }),
    }, tag.variables);
    const { code, urls } = generateCodeFromLanguage(language, arg);
    if (!code) {
      return true;
    }

    const files = collectCodeFiles(tag, urls);

    // backwards since splicing shifts the later files down
    for (let i = tag.files.length - 1; 0 <= i; i--) {
      if (tag.files[i].deleted) {
        tag.files.splice(i, 1);
      }
    }

    const codeRun = await withDeadline(context, tag, () => utilitiesCodeRun(context, {
      code,
      files,
      language,
      premiumLimits: !!tag.context.directoryVerified,
      safe: DefaultParameters.safe(context),
      stdin: generateCodeStdin(context, variables, storage, blobs),
      urls: Object.values(urls).filter((x) => x.url),
      version: version || undefined,
    }));
    const { result } = codeRun;

    if (result.error) {
      // stderr is the tag's own code failing (or a `console.error` on purpose, thousands of tags stop with one and exit 0,
      // so stderr stays an error whatever the exit status), not ours.
      // ffmpeg logs to stderr even when it works, so ffmpeg-looking stderr is let through when files came back. not when
      // the code exited non-zero though, that hid a failed ffmpeg behind the files that did get made. `exit_code` is
      // missing from an older api/notsocode, the files decide alone then
      const exitedWithError = (typeof(result.exit_code) === 'number' && result.exit_code !== 0);
      if (!exitedWithError && (CODE_EXECUTION_FFMPEG_STDERR_BANNER.test(result.error) || result.error.includes('Input'))) {
        if (result.items.every((x) => x.file.filename === '__internals__.json')) {
          throw new TagError(result.error);
        }
      } else {
        throw new TagError(result.error);
      }
    }

    if (result.items.length) {
      const maxFileSize = context.maxAttachmentSize;
      for (let output of result.items) {
        const { filename, value } = output.file;
        const { size } = output.file.metadata;
        // oversized output files used to be skipped here without a word, the error further down was unreachable.
        // only the internal state file is still skipped when it's too big
        if (maxFileSize < size && filename === '__internals__.json') {
          continue;
        }
        if (filename === '__internals__.json') {
          let response: any = {};
          try {
            response = JSON.parse(Buffer.from(value || '', 'base64').toString());
          } catch(error) {

          }

          // the code can write `null`, which is an object too
          if (response && typeof(response) === 'object') {
            if (typeof(response.variables) === 'object') {
              const variables = response.variables;
              for (let key in variables) {
                if (key.startsWith(PRIVATE_VARIABLE_PREFIX)) {
                  continue;
                }

                if (tag.limits.MAX_VARIABLE_KEY_LENGTH < key.length) {
                  throw new TagError(tag.translate('tagscript.variable_cannot_be_more_than_characters', {max: tag.limits.MAX_VARIABLE_KEY_LENGTH}));
                }

                if (!(key in tag.variables)) {
                  if (tag.limits.MAX_VARIABLES <= Object.keys(tag.variables).filter((key) => !key.startsWith(PRIVATE_VARIABLE_PREFIX)).length) {
                    throw new TagError(tag.translate('tagscript.reached_max_variable_amount_max_variables', {max: tag.limits.MAX_VARIABLES.toLocaleString()}));
                  }
                }

                // objects/arrays as json like the storage below, `String()` saved them as `[object Object]`
                tag.variables[key] = stringifyStorageValue((variables as any)[key]).slice(0, tag.limits.MAX_VARIABLE_LENGTH);
              }
            }

            if (response.blobs && typeof(response.blobs) === 'object') {
              const variables = response.blobs;
              const formattedBlobs: Array<{storageId: string, storageType: TagBlobStorageTypes, value: string}> = [];
              if (variables.global === undefined) {
                // set the default blob
                if (blobs.global) {
                  formattedBlobs.push({
                    storageId: '0',
                    storageType: TagBlobStorageTypes.GLOBAL,
                    value: blobs.global,
                  });
                }
              } else if (variables.global === null) {
                // clear the blob
              } else {
                if (variables.global && typeof(variables.global) === 'object') {
                  // objects get stored as their json, base64 encoded like the string values
                  variables.global = Buffer.from(JSON.stringify(variables.global)).toString('base64');
                }
                if (!variables.global || typeof(variables.global) === 'string') {
                  // assume its base64 already
                  let value: Buffer | null = null;
                  if (variables.global) {
                    try {
                      value = Buffer.from(variables.global, 'base64');
                    } catch(error) {
                      throw new TagError(tag.translate('tagscript.global_blob_value_must_be_base64_encoded'));
                    }
                  }
                  if (value) {
                    if (tag.limits.MAX_BLOB_VALUE_LENGTH < value.length) {
                      throw new TagError(tag.translate('tagscript.global_blob_value_cannot_be_more_than', {max: tag.limits.MAX_BLOB_VALUE_LENGTH}));
                    }
                    formattedBlobs.push({
                      storageId: '0',
                      storageType: TagBlobStorageTypes.GLOBAL,
                      value: variables.global,
                    });
                  }
                } else {
                  throw new TagError(tag.translate('tagscript.global_blob_value_must_be_base64_encoded'));
                }
              }

              if (variables.server === undefined) {
                // set the default blob
                if (blobs.server) {
                  formattedBlobs.push({
                    storageId: tagContextIds?.communityId || context.channelId!,
                    storageType: TagBlobStorageTypes.GUILD,
                    value: blobs.server,
                  });
                }
              } else if (variables.server === null) {
                // clear the blob
              } else {
                if (variables.server && typeof(variables.server) === 'object') {
                  // objects get stored as their json, base64 encoded like the string values
                  variables.server = Buffer.from(JSON.stringify(variables.server)).toString('base64');
                }
                if (!variables.server || typeof(variables.server) === 'string') {
                  // assume its base64 already
                  let value: Buffer | null = null;
                  if (variables.server) {
                    try {
                      value = Buffer.from(variables.server, 'base64');
                    } catch(error) {
                      throw new TagError(tag.translate('tagscript.server_blob_value_must_be_base64_encoded'));
                    }
                  }
                  if (value) {
                    if (tag.limits.MAX_BLOB_VALUE_LENGTH < value.length) {
                      throw new TagError(tag.translate('tagscript.server_blob_value_cannot_be_more_than', {max: tag.limits.MAX_BLOB_VALUE_LENGTH}));
                    }
                    formattedBlobs.push({
                      storageId: tagContextIds?.communityId || context.channelId!,
                      storageType: TagBlobStorageTypes.GUILD,
                      value: variables.server,
                    });
                  }
                } else {
                  throw new TagError(tag.translate('tagscript.server_blob_value_must_be_base64_encoded'));
                }
              }

              if (variables.channel === undefined) {
                // set the default blob
                if (blobs.channel) {
                  formattedBlobs.push({
                    storageId: context.channelId!,
                    storageType: TagBlobStorageTypes.CHANNEL,
                    value: blobs.channel,
                  });
                }
              } else if (variables.channel === null) {
                // clear the blob
              } else {
                if (variables.channel && typeof(variables.channel) === 'object') {
                  // objects get stored as their json, base64 encoded like the string values
                  variables.channel = Buffer.from(JSON.stringify(variables.channel)).toString('base64');
                }
                if (!variables.channel || typeof(variables.channel) === 'string') {
                  // assume its base64 already
                  let value: Buffer | null = null;
                  if (variables.channel) {
                    try {
                      value = Buffer.from(variables.channel, 'base64');
                    } catch(error) {
                      throw new TagError(tag.translate('tagscript.channel_blob_value_must_be_base64_encoded'));
                    }
                  }
                  if (value) {
                    if (tag.limits.MAX_BLOB_VALUE_LENGTH < value.length) {
                      throw new TagError(tag.translate('tagscript.channel_blob_value_cannot_be_more_than', {max: tag.limits.MAX_BLOB_VALUE_LENGTH}));
                    }
                    formattedBlobs.push({
                      storageId: context.channelId!,
                      storageType: TagBlobStorageTypes.CHANNEL,
                      value: variables.channel,
                    });
                  }
                } else {
                  throw new TagError(tag.translate('tagscript.channel_blob_value_must_be_base64_encoded'));
                }
              }

              if (variables.user === undefined) {
                // set the default blob
                if (blobs.user) {
                  formattedBlobs.push({
                    storageId: tagContextIds?.userId || context.userId,
                    storageType: TagBlobStorageTypes.USER,
                    value: blobs.user,
                  });
                }
              } else if (variables.user === null) {
                // clear the blob
              } else {
                if (variables.user && typeof(variables.user) === 'object') {
                  // objects get stored as their json, base64 encoded like the string values
                  variables.user = Buffer.from(JSON.stringify(variables.user)).toString('base64');
                }
                if (!variables.user || typeof(variables.user) === 'string') {
                  // assume its base64 already
                  let value: Buffer | null = null;
                  if (variables.user) {
                    try {
                      value = Buffer.from(variables.user, 'base64');
                    } catch(error) {
                      throw new TagError(tag.translate('tagscript.user_blob_value_must_be_base64_encoded'));
                    }
                  }
                  if (value) {
                    if (tag.limits.MAX_BLOB_VALUE_LENGTH < value.length) {
                      throw new TagError(tag.translate('tagscript.user_blob_value_cannot_be_more_than', {max: tag.limits.MAX_BLOB_VALUE_LENGTH}));
                    }
                    formattedBlobs.push({
                      storageId: tagContextIds?.userId || context.userId,
                      storageType: TagBlobStorageTypes.USER,
                      value: variables.user,
                    });
                  }
                } else {
                  throw new TagError(tag.translate('tagscript.user_blob_value_must_be_base64_encoded'));
                }
              }

              let hasChange = false;
              if (variables.global !== undefined) {
                hasChange = blobs.global != variables.global;
              }
              if (!hasChange && variables.server !== undefined) {
                hasChange = blobs.server != variables.server;
              }
              if (!hasChange && variables.channel !== undefined) {
                hasChange = blobs.channel != variables.channel;
              }
              if (!hasChange && variables.user !== undefined) {
                hasChange = blobs.user != variables.user;
              }

              if (hasChange && tagId && tagContextIds) {
                // tag storage goes through our api, so it counts like any other request
                increaseNetworkRequests(tag);
                const blobsResponse = await withDeadline(context, tag, () => putTagBlobs(context, tagId, {
                  blobs: withRealNewlines(formattedBlobs),
                  channelId: context.channelId!,
                  communityId: tagContextIds.communityId,
                  userId: tagContextIds.userId,
                }));
                // store it in tagresult i guess
              }
            }

            if (response.storage && typeof(response.storage) === 'object') {
              const variables = response.storage;
              const formattedVariables: Array<{name: string, storageId: string, storageType: TagVariableStorageTypes, value: string}> = [];
              if (variables.global === undefined) {
                // set the default variables
                for (let key in storage.global) {
                  formattedVariables.push({
                    name: String(key),
                    storageId: '0',
                    storageType: TagVariableStorageTypes.GLOBAL,
                    value: storage.global[key],
                  });
                }
              } else if (variables.global === null) {
                // clear the variables
              } else if (typeof(variables.global) === 'object') {
                if (tag.limits.MAX_STORAGE_GLOBAL_AMOUNT < countStorageValues(variables.global)) {
                  throw new TagError(tag.translate('tagscript.global_variables_exceeded_max_amount', {max: tag.limits.MAX_STORAGE_GLOBAL_AMOUNT}));
                }
                for (let key in variables.global) {
                  if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
                    throw new TagError(tag.translate('tagscript.storage_variable_key_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
                  }
                  const value = stringifyStorageValue(variables.global[key]);
                  if (tag.limits.MAX_STORAGE_VALUE_LENGTH < value.length) {
                    throw new TagError(tag.translate('tagscript.storage_variable_value_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_VALUE_LENGTH}));
                  }
                  formattedVariables.push({
                    name: String(key),
                    storageId: '0',
                    storageType: TagVariableStorageTypes.GLOBAL,
                    value,
                  });
                }
              } else {
                throw new TagError(tag.translate('tagscript.global_variables_must_be_an_object_or'));
              }

              if (variables.server === undefined) {
                // set the default variables
                for (let key in storage.server) {
                  formattedVariables.push({
                    name: String(key),
                    storageId: tagContextIds?.communityId || context.channelId!,
                    storageType: TagVariableStorageTypes.GUILD,
                    value: storage.server[key],
                  });
                }
              } else if (variables.server === null) {
                // clear the variables
              } else if (typeof(variables.server) === 'object') {
                if (tag.limits.MAX_STORAGE_GUILD_AMOUNT < countStorageValues(variables.server)) {
                  throw new TagError(tag.translate('tagscript.server_variables_exceeded_max_amount', {max: tag.limits.MAX_STORAGE_GUILD_AMOUNT}));
                }
                for (let key in variables.server) {
                  if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
                    throw new TagError(tag.translate('tagscript.storage_variable_key_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
                  }
                  const value = stringifyStorageValue(variables.server[key]);
                  if (tag.limits.MAX_STORAGE_VALUE_LENGTH < value.length) {
                    throw new TagError(tag.translate('tagscript.storage_variable_value_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_VALUE_LENGTH}));
                  }
                  formattedVariables.push({
                    name: String(key),
                    storageId: tagContextIds?.communityId || context.channelId!,
                    storageType: TagVariableStorageTypes.GUILD,
                    value,
                  });
                }
              } else {
                throw new TagError(tag.translate('tagscript.server_variables_must_be_an_object_or'));
              }

              if (variables.channel === undefined) {
                // set the default variables
                for (let key in storage.channel) {
                  formattedVariables.push({
                    name: String(key),
                    storageId: context.channelId!,
                    storageType: TagVariableStorageTypes.CHANNEL,
                    value: storage.channel[key],
                  });
                }
              } else if (variables.channel === null) {
                // clear the variables
              } else if (typeof(variables.channel) === 'object') {
                if (tag.limits.MAX_STORAGE_CHANNEL_AMOUNT < countStorageValues(variables.channel)) {
                  throw new TagError(tag.translate('tagscript.channel_variables_exceeded_max_amount', {max: tag.limits.MAX_STORAGE_CHANNEL_AMOUNT}));
                }
                for (let key in variables.channel) {
                  if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
                    throw new TagError(tag.translate('tagscript.storage_variable_key_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
                  }
                  const value = stringifyStorageValue(variables.channel[key]);
                  if (tag.limits.MAX_STORAGE_VALUE_LENGTH < value.length) {
                    throw new TagError(tag.translate('tagscript.storage_variable_value_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_VALUE_LENGTH}));
                  }
                  formattedVariables.push({
                    name: String(key),
                    storageId: context.channelId!,
                    storageType: TagVariableStorageTypes.CHANNEL,
                    value,
                  });
                }
              } else {
                throw new TagError(tag.translate('tagscript.channel_variables_must_be_an_object_or'));
              }

              if (variables.user === undefined) {
                // set the default variables
                for (let key in storage.user) {
                  formattedVariables.push({
                    name: String(key),
                    storageId: tagContextIds?.userId || context.userId,
                    storageType: TagVariableStorageTypes.USER,
                    value: storage.user[key],
                  });
                }
              } else if (variables.user === null) {
                // clear the variables
              } else if (typeof(variables.user) === 'object') {
                if (tag.limits.MAX_STORAGE_USER_AMOUNT < countStorageValues(variables.user)) {
                  throw new TagError(tag.translate('tagscript.user_variables_exceeded_max_amount', {max: tag.limits.MAX_STORAGE_USER_AMOUNT}));
                }
                for (let key in variables.user) {
                  if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
                    throw new TagError(tag.translate('tagscript.storage_variable_key_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
                  }
                  const value = stringifyStorageValue(variables.user[key]);
                  if (tag.limits.MAX_STORAGE_VALUE_LENGTH < value.length) {
                    throw new TagError(tag.translate('tagscript.storage_variable_value_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_VALUE_LENGTH}));
                  }
                  formattedVariables.push({
                    name: String(key),
                    storageId: tagContextIds?.userId || context.userId,
                    storageType: TagVariableStorageTypes.USER,
                    value,
                  });
                }
              } else {
                throw new TagError(tag.translate('tagscript.user_variables_must_be_an_object_or'));
              }

              let hasChange = false;
              if (variables.global !== undefined) {
                if (variables.global) {
                  hasChange = Object.keys(variables.global).length !== Object.keys(storage.global).length;
                } else {
                  hasChange = !!Object.keys(storage.global).length;
                }
              }
              if (!hasChange && variables.server !== undefined) {
                if (variables.server) {
                  hasChange = Object.keys(variables.server).length !== Object.keys(storage.server).length;
                } else {
                  hasChange = !!Object.keys(storage.server).length;
                }
              }
              if (!hasChange && variables.channel !== undefined) {
                if (variables.channel) {
                  hasChange = Object.keys(variables.channel).length !== Object.keys(storage.channel).length;
                } else {
                  hasChange = !!Object.keys(storage.channel).length;
                }
              }
              if (!hasChange && variables.user !== undefined) {
                if (variables.user) {
                  hasChange = Object.keys(variables.user).length !== Object.keys(storage.user).length;
                } else {
                  hasChange = !!Object.keys(storage.user).length;
                }
              }

              if (!hasChange) {
                for (let item of formattedVariables) {
                  switch (item.storageType) {
                    case TagVariableStorageTypes.CHANNEL: {
                      if (storage.channel && !(item.name in storage.channel) || storage.channel[item.name] !== item.value) {
                        hasChange = true;
                      }
                    }; break;
                    case TagVariableStorageTypes.GLOBAL: {
                      if (storage.global && !(item.name in storage.global) || storage.global[item.name] !== item.value) {
                        hasChange = true;
                      }
                    }; break;
                    case TagVariableStorageTypes.GUILD: {
                      if (storage.server && !(item.name in storage.server) || storage.server[item.name] !== item.value) {
                        hasChange = true;
                      }
                    }; break;
                    case TagVariableStorageTypes.USER: {
                      if (storage.user && !(item.name in storage.user) || storage.user[item.name] !== item.value) {
                        hasChange = true;
                      }
                    }; break;
                  }
                  if (hasChange) {
                    break;
                  }
                }
              }

              if (hasChange && tagId && tagContextIds) {
                dropTagStorageCache(tag, tagId);
                // tag storage goes through our api, so it counts like any other request
                increaseNetworkRequests(tag);
                const storageResponse = await withDeadline(context, tag, () => putTagVariables(context, tagId, {
                  channelId: context.channelId!,
                  communityId: tagContextIds.communityId,
                  userId: tagContextIds.userId,
                  variables: withRealNewlines(formattedVariables),
                }));
                // store it in tagresult i guess
              }
            }
          }
          continue;
        }

        if (maxFileSize < size) {
          throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
        }

        assertTotalFileSize(context, tag, size);
        tag.variables[PrivateVariables.FILE_SIZE] += size;

        tag.files.push({
          buffer: Buffer.from(value || '', 'base64'),
          filename,
          // outputs have no response of their own, the run's took stands in for theirs
          response: stripFileResponse({arguments: null, items: [output], took: codeRun.took}),
          url: '',
        });

        if (tag.limits.MAX_ATTACHMENTS < tag.files.length) {
          throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
        }
      }
    }

    let isComponents = false;
    let isEmbed = false;
    let isPages = false;
    // only check for json in smaller outputs, bigger outputs are always text
    if (result.output.length <= 16000) {
      // just incase its a big content lol
      let object: any = null;
      try {
        object = JSON.parse(result.output);
      } catch(error) {
        
      }
      
      if (object && typeof(object) === 'object') {
        const embedsStart = tag.embeds.length;
        const pagesStart = tag.pages.length;
        let newComponents: Array<Record<string, any>> | null = null;

        const keysLength = Object.keys(object).length;
        if (keysLength === 1 && 'pages' in object && Array.isArray(object.pages)) {
          // parse them
          // [{embed}]
          // the json itself isn't output too, it used to end up as the message's text above the pages
          isPages = true;
          for (let page of object.pages) {
            let components: Array<Record<string, any>> | undefined;
            let content: string | undefined;
            let embeds: Array<Embed> | undefined;
            let filenames: Array<string> | undefined;
            // `typeof null` is 'object' too, `[null]` crashed on `'content' in page`
            if (!page || typeof(page) !== 'object') {
              throw new TagError(tag.translate('tagscript.invalid_page_given'));
            }
            if ('content' in page && typeof(page.content) === 'string') {
              content = page.content;
            }
            if ('embed' in page && typeof(page.embed) === 'object') {
              try {
                const embed = new Embed(page.embed);
                if (!embed.size && (!embed.image || !embed.image.url) && (!embed.thumbnail || !embed.thumbnail.url) && (!embed.video || !embed.video.url)) {
                  throw new TagError('this error doesn\'t matter');
                }
                embeds = [embed];
              } catch(error) {
                throw new TagError(tag.translate('tagscript.invalid_page_given'));
              }
            }
            if ('files' in page && Array.isArray(page.files)) {
              for (let filename of page.files) {
                if (filename && typeof(filename) === 'string' && filename.startsWith('attachment://')) {
                  if (!filenames) {
                    filenames = [];
                  }
                  filenames.push(filename);
                }
              }
            }
            if ('components' in page) {
              components = parsePageComponents(page.components, tag);
            }
            if (!content && !embeds && !filenames && !components) {
              throw new TagError(tag.translate('tagscript.invalid_page_given'));
            }
            tag.pages.push({components, content, embeds, filenames});
            if (tag.limits.MAX_PAGES < tag.pages.length) {
              throw new TagError(tag.translate('tagscript.pages_surpassed_max_pages_length_of', {max: tag.limits.MAX_PAGES}));
            }
          }
        }
        if ('components' in object && Array.isArray(object.components)) {
          const components: TagResultComponents = {components: []};
          for (let x of object.components) {
            if (typeof(x) !== 'object') {
              continue;
            }
            const component = parseComponentFromData(x, undefined, undefined, tag.translate);
            components.components.push(component);
            checkTagComponentsLimit(components, tag.translate);
          }
          if ('componentsOnTimeout' in object && typeof(object.componentsOnTimeout) === 'string') {
            components.onTimeout = object.componentsOnTimeout;
          }
          if (components.components.length) {
            tag.components = components;
            newComponents = components.components;
            isComponents = true;
          }
        }
        if (('embed' in object) || ('embeds' in object)) {
          const embeds: Array<Record<string, any>> = [];
          if ('embed' in object && typeof(object.embed) === 'object') {
            embeds.push(object.embed);
          }
          if ('embeds' in object && Array.isArray(object.embeds)) {
            for (let embed of object.embeds) {
              if (typeof(embed) === 'object') {
                embeds.push(embed);
              }
            }
          }

          if (tag.limits.MAX_EMBEDS < embeds.length) {
            throw new TagError(tag.translate('tagscript.embeds_surpassed_max_embeds_length_of', {max: tag.limits.MAX_EMBEDS}));
          }

          isEmbed = true;
          for (let raw of embeds) {
            // todo: maybe add embed length checks here?
            try {
              const embed = new Embed(raw);
              if (!embed.size && (!embed.image || !embed.image.url) && (!embed.thumbnail || !embed.thumbnail.url) && (!embed.video || !embed.video.url)) {
                throw new TagError('this error doesn\'t matter');
              }
              tag.embeds.push(embed);
            } catch(error) {
              throw new TagError(tag.translate('tagscript.invalid_embed_given'));
            }
          }

          if (tag.limits.MAX_EMBEDS < tag.embeds.length) {
            throw new TagError(tag.translate('tagscript.embeds_surpassed_max_embeds_length_of', {max: tag.limits.MAX_EMBEDS}));
          }
        }

        // everything's been built and checked, only now download what the media urls point to
        await resolvePagesMediaUrls(context, tag, pagesStart);
        if (newComponents) {
          await resolveComponentMediaUrls(context, newComponents, tag);
        }
        for (let embed of tag.embeds.slice(embedsStart)) {
          await resolveEmbedMediaUrls(context, embed, tag);
        }
      }
    }

    if (!isComponents && !isEmbed && !isPages) {
      tag.text += result.output;
    }

    return true;
  },

  [TagFunctions.AI]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai:question}

    arg = arg.trim();
    if (arg.startsWith('```') && arg.endsWith('```')) {
      const { language, text } = Parameters.codeblock(arg);
      arg = text;
    }

    if (!arg) {
      return true;
    }

    const { code: prompt, urls } = generateCodeFromLanguage(null, arg);
    if (!prompt) {
      return true;
    }

    const files = collectCodeFiles(tag, urls);

    // backwards since splicing shifts the later files down
    for (let i = tag.files.length - 1; 0 <= i; i--) {
      if (tag.files[i].deleted) {
        tag.files.splice(i, 1);
      }
    }

    increaseAIExecutions(tag);
    increaseNetworkRequests(tag);

    let personality: string | null | undefined;
    if (tag.variables[PrivateVariables.SETTINGS][TagSettings.AI_PERSONALITY]) {
      personality = tag.variables[PrivateVariables.SETTINGS][TagSettings.AI_PERSONALITY];
    } else {
      const personalities = await getAIPersonality(context, arg);
      personality = personalities[0];
    }

    // an edit of the trigger stops waiting on it too, only in the run itself (a press comes after the run ended)
    const runSignal = (isComponentRun(tag)) ? undefined : getCommandRunSignal(context);
    const response = await withDeadline(context, tag, (signal) => generateTag(context, {
      files,
      fromAI: isFreeAICall(context, tag),
      // a user's tag running {ai} for someone else never gets their memories, it could send them anywhere
      memory: !(context.metadata && context.metadata.tag),
      model: tag.variables[PrivateVariables.SETTINGS][TagSettings.AI_MODEL],
      personality,
      prompt: [
        `${PrivateVariables.AI_EXECUTIONS} count: ${tag.variables[PrivateVariables.AI_EXECUTIONS]}`,
        withRealNewlines(prompt),
      ].join('\n').slice(0, 12000),
      signal: (runSignal) ? AbortSignal.any([signal, runSignal]) : signal,
      urls: Object.values(urls).filter((x) => x.url),
    }));

    tag.variables[PrivateVariables.RESULTS][TagFunctions.AI] = response;

    if (context.metadata && context.metadata.tag) {
      // is from a tag, the text isn't run so a plain answer goes in as itself (`text` has its braces escaped)
      tag.text += (typeof(response.text_answer) === 'string') ? response.text_answer : response.text;
    } else {
      // is from ai, parse the text first. its prompt was built while running, so it can have anyone's text in it
      const isFromAICache = tag.variables[PrivateVariables.IS_FROM_AI];
      tag.variables[PrivateVariables.IS_FROM_AI] = 1;
      // its memory and knowledge positions are into its own prompt's lists, which an earlier change in this reply could
      // have shifted
      const aiMemoryIdsCache = tag.context.aiMemoryIds;
      const aiKnowledgeIdsCache = tag.context.aiKnowledgeIds;
      tag.context.aiMemoryIds = response.memory_ids;
      tag.context.aiKnowledgeIds = response.knowledge_ids;
      try {
        tag.text += await parseUntrustedValue(context, tag, response.text);
      } finally {
        tag.variables[PrivateVariables.IS_FROM_AI] = isFromAICache;
        tag.context.aiMemoryIds = aiMemoryIdsCache;
        tag.context.aiKnowledgeIds = aiKnowledgeIdsCache;
      }
    }

    return true;
  },

  [TagFunctions.AI_KNOWLEDGE_ADD]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai.knowledge.add:fact}
    // only NotSoAI can use this, for a member with Manage Server, adds a fact everyone's prompts in this server get

    if (!await canChangeAIMemory(context, tag, TagFunctions.AI_KNOWLEDGE_ADD, arg)) {
      return false;
    }

    const content = arg.trim().slice(0, MAX_AI_KNOWLEDGE_LENGTH);
    if (!content) {
      return true;
    }

    checkAIKnowledgeChange(context, tag);
    increaseNetworkRequests(tag);

    const response = await withDeadline(context, tag, () => createGuildLLMKnowledge(context, context.guildId!, {content: withRealNewlines(content)}));
    tag.text += String(response.created);

    return true;
  },

  [TagFunctions.AI_KNOWLEDGE_DELETE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai.knowledge.delete:position}
    // only NotSoAI can use this, for a member with Manage Server, the position is the fact's number in the prompt

    if (!await canChangeAIMemory(context, tag, TagFunctions.AI_KNOWLEDGE_DELETE, arg, {deferConfirm: true})) {
      return false;
    }

    if (!arg.trim()) {
      return true;
    }
    const position = parseAIPosition(arg, 'Server knowledge');

    checkAIKnowledgeChange(context, tag);
    if (!await confirmAIDestructive(context, tag, TagFunctions.AI_KNOWLEDGE_DELETE, String(position))) {
      return false;
    }
    increaseNetworkRequests(tag);

    // by the id the prompt showed there: positions shift once an earlier one in this reply is deleted
    const id = getAIKnowledgeId(tag, position);
    await withAIKnowledgeNotFound(position, () => withDeadline(context, tag, () => deleteGuildLLMKnowledge(context, context.guildId!, position, {id})));
    tag.text += String(true);

    return true;
  },

  [TagFunctions.AI_KNOWLEDGE_EDIT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai.knowledge.edit:position|fact}
    // only NotSoAI can use this, for a member with Manage Server, replaces the fact at that position

    if (!await canChangeAIMemory(context, tag, TagFunctions.AI_KNOWLEDGE_EDIT, arg)) {
      return false;
    }

    const [ positionText, text ] = split(arg, 2);
    const content = (text || '').trim().slice(0, MAX_AI_KNOWLEDGE_LENGTH);
    if (!(positionText || '').trim() || !content) {
      return true;
    }
    const position = parseAIPosition(positionText, 'Server knowledge');

    checkAIKnowledgeChange(context, tag);
    increaseNetworkRequests(tag);

    const id = getAIKnowledgeId(tag, position);
    await withAIKnowledgeNotFound(position, () => withDeadline(context, tag, () => editGuildLLMKnowledge(context, context.guildId!, position, {content: withRealNewlines(content), id})));
    tag.text += String(true);

    return true;
  },

  [TagFunctions.AI_LISTEN_STOP]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai.listen.stop}
    // only NotSoAI can use this, in its own reply (not a button it made). Ends the `.ai listen` voice conversation in
    // this server, its spoken answer still plays out. Whoever it's listening to, or a dj. Outputs `true`, or `false`
    // when it wasn't listening

    if (!await canChangeAIMemory(context, tag, TagFunctions.AI_LISTEN_STOP, arg)) {
      return false;
    }
    if (!context.guildId) {
      tag.text += String(false);
      return true;
    }
    const stopped = stopListeningFor(context.guildId, context.member);
    if (stopped === 'not_allowed') {
      throw new TagError('Only the person NotSoAI is listening to (or a DJ) can stop it');
    }
    tag.text += String(stopped === 'stopped');

    return true;
  },

  [TagFunctions.AI_MEMORY_ADD]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai.memory.add:fact} {ai.memory.add:fact|server}
    // only NotSoAI can use this, remembers a fact about the command user (everywhere, or only in this server)

    if (!await canChangeAIMemory(context, tag, TagFunctions.AI_MEMORY_ADD, arg)) {
      return false;
    }

    const [ text, scope ] = split(arg, 2);
    const content = (text || '').trim().slice(0, MAX_AI_MEMORY_LENGTH);
    if (!content) {
      return true;
    }
    const server = !!context.guildId && (scope || '').trim().toLowerCase() === 'server';

    checkAIMemoryChanges(tag);
    increaseNetworkRequests(tag);

    const { userId } = await resolveTagContextIds(context, tag);
    const response = await withDeadline(context, tag, () => createUserLLMMemory(context, userId, {content: withRealNewlines(content), server}));
    if (response.created) {
      recordAIMemoryChange(tag, 'added');
    }
    tag.text += String(response.created);

    return true;
  },

  [TagFunctions.AI_MEMORY_CLEAR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai.memory.clear}
    // only NotSoAI can use this, forgets everything about the command user (every server's memories too)

    if (!await canChangeAIMemory(context, tag, TagFunctions.AI_MEMORY_CLEAR, arg, {deferConfirm: true})) {
      return false;
    }

    checkAIMemoryChanges(tag);
    if (!await confirmAIDestructive(context, tag, TagFunctions.AI_MEMORY_CLEAR, '')) {
      return false;
    }
    increaseNetworkRequests(tag);

    const { userId } = await resolveTagContextIds(context, tag);
    const response = await withDeadline(context, tag, () => deleteUserLLMMemories(context, userId));
    if (response.count) {
      recordAIMemoryChange(tag, 'changed');
    }
    tag.text += String(response.count);

    return true;
  },

  [TagFunctions.AI_MEMORY_DELETE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai.memory.delete:position}
    // only NotSoAI can use this, the position is the memory's number in the prompt

    if (!await canChangeAIMemory(context, tag, TagFunctions.AI_MEMORY_DELETE, arg)) {
      return false;
    }

    if (!arg.trim()) {
      return true;
    }
    const position = parseAIMemoryPosition(arg);

    checkAIMemoryChanges(tag);
    increaseNetworkRequests(tag);

    const { userId } = await resolveTagContextIds(context, tag);
    const id = getAIMemoryId(tag, position);
    await withAIMemoryNotFound(position, () => withDeadline(context, tag, () => deleteUserLLMMemory(context, userId, position, {id})));
    recordAIMemoryChange(tag, 'changed');
    tag.text += String(true);

    return true;
  },

  [TagFunctions.AI_MEMORY_EDIT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ai.memory.edit:position|fact}
    // only NotSoAI can use this, replaces the memory at that position

    if (!await canChangeAIMemory(context, tag, TagFunctions.AI_MEMORY_EDIT, arg)) {
      return false;
    }

    const [ positionText, text ] = split(arg, 2);
    const content = (text || '').trim().slice(0, MAX_AI_MEMORY_LENGTH);
    if (!(positionText || '').trim() || !content) {
      return true;
    }
    const position = parseAIMemoryPosition(positionText);

    checkAIMemoryChanges(tag);
    increaseNetworkRequests(tag);

    const { userId } = await resolveTagContextIds(context, tag);
    const id = getAIMemoryId(tag, position);
    await withAIMemoryNotFound(position, () => withDeadline(context, tag, () => editUserLLMMemory(context, userId, position, {content: withRealNewlines(content), id})));
    recordAIMemoryChange(tag, 'changed');
    tag.text += String(true);

    return true;
  },

  [TagFunctions.API_AUDIO_IDENTIFY]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.audio.identify} {api.audio.identify:url}

    increaseNetworkRequests(tag);

    const url = await lastAudioOrVideoUrl(arg.trim(), context);
    if (!url) {
      throw new TagError('Cannot find any audio or video');
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_AUDIO_IDENTIFY);

    if (!(url in cachedResults)) {
      increaseNetworkRequests(tag);
      const songs = await withDeadline(context, tag, () => mediaAVToolsIdentify(context, {url}));
      // each platform's raw response is huge, only keep the song's details and its links
      cachedResults[url] = songs.map(aiIdentifiedSong);
    }

    tag.text += JSON.stringify(cachedResults[url]);

    return true;
  },

  [TagFunctions.API_CREATE_REMINDER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.create.reminder:time} {api.create.reminder:time|text}
    // only NotSoAI can use this

    if (!await canChangeAIMemory(context, tag, TagFunctions.API_CREATE_REMINDER, arg)) {
      return false;
    }

    if (!arg) {
      return true;
    }

    let [ timeText, text ] = split(arg, 2);
    if (!timeText) {
      return true;
    }

    const result = Parameters.nlpTimestamp(timeText, context);
    if (!text) {
      text = result.content;
    }

    increaseAPIManipulations(tag);
    increaseNetworkRequests(tag);

    const { communityId } = await resolveTagContextIds(context, tag);
    // todo: add a tag id to this
    const reminder = await withDeadline(context, tag, () => createReminder(context, {
      channelId: context.channelId,
      communityId,
      content: withRealNewlines(text || '').slice(0, 512),
      messageId: (context instanceof Command.Context) ? context.messageId : null,
      timestampEnd: (result.end) ? result.end.getTime() : undefined,
      timestampStart: result.start.getTime(),
    }));

    // cluster 0 schedules reminders, it gets this one from the api's REMINDER_CREATE event (insertReminder skips
    // it on other clusters and when it's already scheduled), this just saves it the wait when we're cluster 0
    if (context.cluster) {
      ReminderInterval.insertReminder(context.cluster, reminder);
    }

    tag.text += JSON.stringify(serializeReminderForTag(reminder));

    return true;
  },

  [TagFunctions.API_CREATE_REPORT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.create.report:text}
    // only NotSoAI can use this, in its own reply (not a button it made), sends a bug report or feedback to the
    // NotSoBot staff from the command user, like `report bug`. Reports about people, servers, messages or tags stay
    // with the `report` commands, they need the evidence picked by the person reporting

    if (!await canChangeAIMemory(context, tag, TagFunctions.API_CREATE_REPORT, arg)) {
      return false;
    }

    const text = arg.trim();
    if (!text) {
      return true;
    }
    if (MAX_AI_REPORT_LENGTH < text.length) {
      throw new TagError(`Reports can only be ${MAX_AI_REPORT_LENGTH} characters long`);
    }

    const results = tag.variables[PrivateVariables.RESULTS];
    if (results[TagFunctions.API_CREATE_REPORT]) {
      throw new TagError('NotSoAI can only send one report per message');
    }

    increaseNetworkRequests(tag);

    const { communityId } = await resolveTagContextIds(context, tag);
    const report = await withDeadline(context, tag, () => createReport(context, {
      channelId: context.channelId || undefined,
      communityId,
      content: text,
      platform: 'discord',
      platformCommunityId: context.guildId || undefined,
      type: ReportTypes.BUG,
    }));
    results[TagFunctions.API_CREATE_REPORT] = report.id;
    tag.text += report.id;

    return true;
  },

  [TagFunctions.API_DELETE_REMINDER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.delete.reminder:position}
    // only NotSoAI can use this, deletes one of the command user's reminders by its position (from {api.fetch.reminders})

    if (!await canChangeAIMemory(context, tag, TagFunctions.API_DELETE_REMINDER, arg)) {
      return false;
    }

    arg = arg.trim();
    if (!arg) {
      return true;
    }

    const position = parseInt(arg);
    if (isNaN(position) || position < 1) {
      throw new TagError('Reminder position must be a positive number');
    }

    increaseAPIManipulations(tag);
    increaseNetworkRequests(tag);

    const { userId } = await resolveTagContextIds(context, tag);
    try {
      await withDeadline(context, tag, () => deleteReminderPositional(context, userId, position));
    } catch(error) {
      if (error.response && error.response.status === 404) {
        throw new TagError(`Unknown reminder at position ${position}`);
      }
      throw error;
    }

    tag.text += 'true';

    return true;
  },

  [TagFunctions.API_EDIT_REMINDER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.edit.reminder:position|time} {api.edit.reminder:position|time|text} {api.edit.reminder:position||text}
    // only NotSoAI can use this, an empty time keeps the current time, no text keeps the current text

    if (!await canChangeAIMemory(context, tag, TagFunctions.API_EDIT_REMINDER, arg)) {
      return false;
    }

    if (!arg) {
      return true;
    }

    const [ positionText, timeText, text ] = split(arg, 3);
    const position = parseInt((positionText || '').trim());
    if (isNaN(position) || position < 1) {
      throw new TagError('Reminder position must be a positive number');
    }

    const options: RestOptions.EditReminder = {};
    if (timeText && timeText.trim()) {
      const result = Parameters.nlpTimestamp(timeText, context);
      options.timestampStart = result.start.getTime();
      options.timestampEnd = (result.end) ? result.end.getTime() : null;
    }
    if (text !== undefined) {
      options.content = text.slice(0, 512);
    }
    if (!('timestampStart' in options) && !('content' in options)) {
      return true;
    }

    increaseAPIManipulations(tag);
    increaseNetworkRequests(tag, 2);

    const { userId } = await resolveTagContextIds(context, tag);
    let reminder: RestResponsesRaw.Reminder;
    try {
      reminder = await withDeadline(context, tag, () => fetchReminderPositional(context, userId, position));
    } catch(error) {
      if (error.response && error.response.status === 404) {
        throw new TagError(`Unknown reminder at position ${position}`);
      }
      throw error;
    }

    // the api publishes the update so the reminder gets rescheduled
    const edited = await withDeadline(context, tag, () => editReminder(context, reminder.id, withRealNewlines(options)));
    tag.text += JSON.stringify(serializeReminderForTag(edited));

    return true;
  },

  [TagFunctions.API_FETCH_COMMANDS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.fetch.commands}
    // only NotSoAI can use this, the command user's last few commands in this channel (newest first) with what they
    // typed and what we replied, so NotSoAI can redo or build on one ("do that again but bigger")

    if (!await canChangeAIMemory(context, tag, TagFunctions.API_FETCH_COMMANDS, arg)) {
      return false;
    }
    if (!context.channelId) {
      return true;
    }

    increaseNetworkRequests(tag);

    const { userId } = await resolveTagContextIds(context, tag);
    const response = await withDeadline(context, tag, () => fetchCommandsResponses(context, {
      channelId: context.channelId!,
      limit: MAX_AI_FETCH_COMMANDS,
      userId,
    }));

    const commands: Array<Record<string, any>> = [];
    for (let result of response.results) {
      // a slash command's trigger is its interaction, there's no message with what they typed
      let input: null | string = null;
      if (result.message_trigger_type === CommandTypes.PREFIXED) {
        const trigger = await fetchAIChannelMessage(context, tag, result.message_trigger_id);
        input = (trigger) ? trigger.content.slice(0, MAX_AI_FETCH_COMMAND_TEXT_LENGTH) : null;
      }
      const reply = await fetchAIChannelMessage(context, tag, result.message_response_id);
      commands.push({
        command: result.command_id,
        input,
        output: (reply) ? {files: messageFileUrls(reply), text: reply.content.slice(0, MAX_AI_FETCH_COMMAND_TEXT_LENGTH)} : null,
        timestamp: new Date(Snowflake.timestamp(result.message_trigger_id)).toISOString(),
      });
    }
    tag.text += JSON.stringify({commands});

    return true;
  },

  [TagFunctions.API_FETCH_MUSIC]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.fetch.music}
    // only NotSoAI can use this, what's playing in this server and what's queued after it, like `music queue`

    if (!await canChangeAIMemory(context, tag, TagFunctions.API_FETCH_MUSIC, arg)) {
      return false;
    }
    if (!context.guildId) {
      throw new TagError('Music only plays in servers');
    }

    increaseNetworkRequests(tag);

    const guildId = context.guildId;
    const guild = VoiceNode.guilds.get(guildId);
    const music = await withDeadline(context, tag, () => fetchGuildMusic(context, guildId));
    const item = (x: RestResponsesRaw.GuildMusicQueueItem) => aiMusicItem(music, x);
    tag.text += JSON.stringify({
      channel_id: (guild) ? guild.channelId || null : null,
      current: (music.current) ? item(music.current) : null,
      dj_only: music.dj_only,
      loop: music.loop,
      paused: (guild) ? !!guild.paused : false,
      playing: VoiceNode.isPlaying(guildId),
      queue: music.queue.slice(0, MAX_AI_FETCH_MUSIC_QUEUE).map(item),
      queue_count: music.queue.length,
    });

    return true;
  },

  [TagFunctions.API_FETCH_REMINDERS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.fetch.reminders} {api.fetch.reminders:global}
    // only NotSoAI can use this, lists the command user's reminders (for this server, or every server if `global`)

    if (!await canChangeAIMemory(context, tag, TagFunctions.API_FETCH_REMINDERS, arg)) {
      return false;
    }

    const isGlobal = arg.trim().toLowerCase() === 'global';

    increaseNetworkRequests(tag);

    const { communityId, userId } = await resolveTagContextIds(context, tag);
    const response = await withDeadline(context, tag, () => fetchUserReminders(context, userId, {
      communityId: (isGlobal) ? undefined : (communityId || 0),
    }));
    tag.text += JSON.stringify({
      count: response.count,
      reminders: response.reminders.map(serializeReminderForTag),
    });

    return true;
  },

  [TagFunctions.API_FETCH_TAGS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.fetch.tags}
    // only NotSoAI can use this, lists the command user's tags in this server (newest first) with the start of each one

    if (!await canChangeAIMemory(context, tag, TagFunctions.API_FETCH_TAGS, arg)) {
      return false;
    }

    increaseNetworkRequests(tag);

    const { communityId, userId } = await resolveTagContextIds(context, tag);
    const response = await withDeadline(context, tag, () => fetchTags(context, {communityId, limit: MAX_AI_FETCH_TAGS, userId}));
    tag.text += JSON.stringify({
      count: response.count,
      tags: response.tags.map((x) => ({
        alias_of: (x.reference_tag) ? x.reference_tag.name : null,
        content: (x.reference_tag) ? '' : x.content.slice(0, MAX_AI_FETCH_TAG_CONTENT_LENGTH),
        locked: x.locked,
        name: x.name,
        uses: x.uses,
      })),
    });

    return true;
  },

  [TagFunctions.API_INFO_INVITE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.info.invite:code} {api.info.invite:https://discord.gg/code}

    const match = arg.trim().match(REGEX_INVITE_CODE);
    if (!match) {
      return true;
    }
    const code = match[1]!;

    const cachedResults = getResultsCache(tag, TagFunctions.API_INFO_INVITE);

    if (!(code in cachedResults)) {
      increaseNetworkRequests(tag);
      let invite: Structures.Invite;
      try {
        invite = await withDeadline(context, tag, () => context.rest.fetchInvite(code, {withCounts: true}));
      } catch(error) {
        if (error.response && error.response.statusCode === 404) {
          throw new TagError('Unknown invite');
        }
        throw error;
      }

      const { channel, guild } = invite;
      cachedResults[code] = {
        channel: (channel) ? {id: channel.id, name: channel.name, type: channel.type} : null,
        code: invite.code,
        expires_at: (invite.expiresAt) ? invite.expiresAt.toISOString() : null,
        guild: (guild) ? {
          banner_url: guild.bannerUrlFormat(null, {size: 1024}),
          created_at: new Date(guild.createdAtUnix).toISOString(),
          description: guild.description || null,
          features: guild.features.toArray().sort(),
          icon_url: guild.iconUrlFormat(null, {size: 1024}),
          id: guild.id,
          name: guild.name,
          splash_url: guild.splashUrlFormat(null, {size: 1024}),
          vanity_url_code: guild.vanityUrlCode || null,
          verification_level: guild.verificationLevel,
        } : null,
        inviter: (invite.inviter) ? {id: invite.inviter.id, username: invite.inviter.username} : null,
        member_count: invite.approximateMemberCount || 0,
        online_count: invite.approximatePresenceCount || 0,
        url: `https://discord.gg/${invite.code}`,
      };
    }

    tag.text += JSON.stringify(cachedResults[code]);

    return true;
  },

  [TagFunctions.API_SEARCH_DUCKDUCKGO_IMAGES]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.duckduckgo.images:query}

    if (!arg) {
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_DUCKDUCKGO_IMAGES);

    arg = arg.slice(0, 1024);
    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => searchDuckDuckGoImages(context, {
      query: arg,
      safe: DefaultParameters.safe(context),
    }));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    tag.text += JSON.stringify(response);
  
    return true;
  },

  [TagFunctions.API_SEARCH_IMAGES]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.images:query}
    // the user's image search provider, then the server's, then Google

    arg = arg.trim().slice(0, 1024);
    if (!arg) {
      return true;
    }

    const response = await fetchTagSearchResults<TagSearchImageResult>(context, tag, TagFunctions.API_SEARCH_IMAGES, arg);
    tag.text += JSON.stringify({provider: response.provider, results: response.results.slice(0, MAX_TAG_SEARCH_RESULTS)});

    return true;
  },

  [TagFunctions.API_SEARCH_IMGUR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.imgur:query}

    if (!arg) {
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_IMGUR);

    arg = arg.slice(0, 1024);
    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => searchImgur(context, {query: arg}));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    tag.text += JSON.stringify(response);

    return true;
  },

  [TagFunctions.API_SEARCH_REDDIT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.reddit:query} {api.search.reddit:query|subreddit}

    if (!arg) {
      return true;
    }

    let [ query, subreddit ] = split(arg, 2);
    query = (query || '').trim().slice(0, 1024);
    if (!query) {
      return true;
    }
    subreddit = (subreddit || '').trim().replace(/^\/?r\//i, '').slice(0, 20);

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_REDDIT);

    const safe = DefaultParameters.safe(context);
    // the subreddit and safe setting change the response, so cache per all of them
    const cacheKey = `${+safe}:${subreddit}:${query}`;
    if (!(cacheKey in cachedResults)) {
      increaseNetworkRequests(tag);

      const { results } = await withDeadline(context, tag, () => searchReddit(context, {
        query,
        safe,
        subreddit: subreddit || undefined,
      }));
      // the raw posts have ~100 fields each, only keep what's useful
      // media urls are left out since the command scans them before showing them, link to the post instead
      cachedResults[cacheKey] = {
        results: results.filter((post) => !safe || !post.over_18).map((post) => ({
          author: post.author,
          created_utc: post.created_utc,
          is_video: post.is_video,
          num_comments: post.num_comments,
          over_18: post.over_18,
          score: post.score,
          selftext: htmlDecode(post.selftext || '').slice(0, 1000),
          subreddit: post.subreddit,
          title: htmlDecode(post.title || ''),
          url: 'https://reddit.com' + post.permalink,
        })),
      };
    }

    tag.text += JSON.stringify(cachedResults[cacheKey]);

    return true;
  },

  [TagFunctions.API_SEARCH_STEAM]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.steam:query} (steam community users)

    arg = arg.trim().slice(0, 1024);
    if (!arg) {
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_STEAM);

    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => searchSteam(context, {query: arg}));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    tag.text += JSON.stringify(response);

    return true;
  },

  [TagFunctions.API_SEARCH_TAGS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.tags:query}
    // the public Tag Directory's tags matching the query, nsfw ones only in nsfw channels. Anyone runs one by its id
    // (`tag <id>`), so NotSoAI can point to one instead of writing it again

    const query = arg.trim().slice(0, 200);
    if (!query) {
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_TAGS);
    if (!(query in cachedResults)) {
      increaseNetworkRequests(tag);
      const nsfw = (context.channel && context.channel.nsfw) ? undefined : false;
      const response = await withDeadline(context, tag, () => fetchTagsDirectory(context, {limit: MAX_AI_SEARCH_TAGS, nsfw, query}));
      cachedResults[query] = {
        count: response.count,
        tags: response.items.map((x) => ({
          category: x.category,
          description: x.description.slice(0, MAX_AI_SEARCH_TAG_DESCRIPTION_LENGTH),
          id: x.tag.id,
          name: x.tag.name,
          servers: x.server_count,
          title: x.title,
          uses: x.tag.uses,
          verified: x.verified,
        })),
      };
    }
    tag.text += JSON.stringify(cachedResults[query]);

    return true;
  },

  [TagFunctions.API_SEARCH_URBAN]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.urban} (random definitions) {api.search.urban:term}

    arg = arg.trim().slice(0, 1024);
    if (!arg) {
      increaseNetworkRequests(tag);
      const response = await withDeadline(context, tag, () => searchUrbanRandom(context));
      tag.text += JSON.stringify(response);
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_URBAN);

    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => searchUrban(context, {query: arg}));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    tag.text += JSON.stringify(response);

    return true;
  },

  [TagFunctions.API_SEARCH_WEB]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.web:query}
    // the user's web search provider, then the server's, then DuckDuckGo

    arg = arg.trim().slice(0, 1024);
    if (!arg) {
      return true;
    }

    const response = await fetchTagSearchResults<TagSearchWebResult>(context, tag, TagFunctions.API_SEARCH_WEB, arg);
    tag.text += JSON.stringify({provider: response.provider, results: response.results.slice(0, MAX_TAG_SEARCH_RESULTS)});

    return true;
  },

  [TagFunctions.API_SEARCH_WIKIHOW]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.wikihow} (random article with its steps) {api.search.wikihow:query} (search results)

    arg = arg.trim().slice(0, 1024);
    if (!arg) {
      increaseNetworkRequests(tag);
      const response = await withDeadline(context, tag, () => searchWikihowRandom(context));
      tag.text += JSON.stringify(response);
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_WIKIHOW);

    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => searchWikihow(context, {query: arg}));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    tag.text += JSON.stringify(response);

    return true;
  },

  [TagFunctions.API_SEARCH_WOLFRAM_ALPHA]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.search.wolframalpha:query}

    arg = arg.trim().slice(0, 1024);
    if (!arg) {
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_WOLFRAM_ALPHA);

    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => searchWolframAlpha(context, {query: arg}));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    // {fields: [{name, value}], images: [url], url}
    tag.text += JSON.stringify(response);

    return true;
  },

  [TagFunctions.API_UTILITIES_EXIF]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.utilities.exif} {api.utilities.exif:url}

    increaseNetworkRequests(tag);

    const url = await lastMediaUrl(arg.trim(), context);
    if (!url) {
      throw new TagError('Cannot find any media');
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_UTILITIES_EXIF);

    if (!(url in cachedResults)) {
      increaseNetworkRequests(tag);
      const { channels, exif, metadata } = await withDeadline(context, tag, () => mediaAIVToolsExif(context, {url}));
      // vips' internal `_data` is left out except for a gif's comment, exif fields keep their name and value
      cachedResults[url] = {
        channels: {
          audio: channels.audio,
          image: channels.image.map(({ _data, ...channel }) => ({...channel, comment: _data['gif-comment'] || null})),
          video: channels.video,
        },
        exif: exif.map((field) => ({description: field.description, name: field.name, value: field.value})),
        metadata,
      };
    }

    tag.text += JSON.stringify(cachedResults[url]);

    return true;
  },

  [TagFunctions.API_UTILITIES_LOCATIONS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.utilities.locations:query}

    if (!arg) {
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_UTILITIES_LOCATIONS);

    arg = arg.slice(0, 1024);
    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => utilitiesLocations(context, {
      query: arg,
    }));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    tag.text += JSON.stringify(response);
  
    return true;
  },

  [TagFunctions.API_UTILITIES_QR_CREATE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.utilities.qr.create:text}

    if (!arg) {
      return true;
    }

    increaseNetworkRequests(tag);

    const response = await withDeadline(context, tag, () => utilitiesQrCreate(context, {query: arg.slice(0, 2048)}));
    addFileResponseToTag(context, tag, response);

    return true;
  },

  [TagFunctions.API_UTILITIES_QR_SCAN]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.utilities.qr.scan} {api.utilities.qr.scan:url}

    increaseNetworkRequests(tag);

    const url = await lastImageUrl(arg.trim(), context);
    if (!url) {
      throw new TagError('Cannot find any images');
    }

    increaseNetworkRequests(tag);

    const response = await withDeadline(context, tag, () => utilitiesQrScan(context, {url}));
    tag.text += JSON.stringify({results: response.results});

    return true;
  },

  [TagFunctions.API_UTILITIES_SCREENSHOT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.utilities.screenshot:url|browser?}

    arg = arg.trim();
    if (!arg) {
      return true;
    }

    // only a last part that's a browser counts, a `|` in the url stays part of it
    let browser: ScreenshotBrowsers | undefined;
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      const parts = split(arg);
      const insensitive = parts[parts.length - 1].trim().toLowerCase();
      if ((Object.values(ScreenshotBrowsers) as Array<string>).includes(insensitive)) {
        browser = insensitive as ScreenshotBrowsers;
        parts.pop();
        arg = parts.join(TagSymbols.SPLITTER_ARGUMENT).trim();
      }
    }

    increaseNetworkRequests(tag);

    const response = await withDeadline(context, tag, () => utilitiesScreenshot(context, {
      browser,
      safe: DefaultParameters.safe(context),
      url: arg,
    }));
    addFileResponseToTag(context, tag, response);

    return true;
  },

  [TagFunctions.API_UTILITIES_WEATHER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {api.utilities.weather:query|units?}
  
    if (!arg) {
      return true;
    }

    let units: MeasurementUnits | undefined;
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      const parts = split(arg);
      const insensitive = parts[parts.length - 1].toUpperCase();
      if (insensitive in MeasurementUnits) {
        units = insensitive as MeasurementUnits;
        parts.pop();
        arg = parts.join(TagSymbols.SPLITTER_ARGUMENT);
      }
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_UTILITIES_WEATHER);

    arg = arg.slice(0, 1024);
    // the units change the response, so cache per query and units
    const cacheKey = `${units || ''}:${arg}`;
    if (!(cacheKey in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[cacheKey] || await withDeadline(context, tag, () => utilitiesWeather(context, {
      query: arg,
      units: units,
    }));
    if (!(cacheKey in cachedResults)) {
      cachedResults[cacheKey] = response;
    }

    tag.text += JSON.stringify(response);

    return true;
  },

  [TagFunctions.ARG]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {arg} (defaults to the first one)
    // {arg:0}

    let index = parseInt(arg || '0');
    if (isNaN(index)) {
      return false;
    }

    const args = tag.variables[PrivateVariables.ARGS];
    if (index < 0) {
      index = args.length + index;
    }

    if (index in args) {
      tag.text += args[index];
    }

    return true;
  },

  [TagFunctions.ARG_SAFE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {argsafe} (defaults to the first one)
    // {argsafe:0}
  
    let index = parseInt(arg || '0');
    if (isNaN(index)) {
      return false;
    }
  
    const args = tag.variables[PrivateVariables.ARGS];
    if (index < 0) {
      index = args.length + index;
    }

    if (index in args) {
      tag.text += args[index].replace(/(?<!\\)\|/g, '\\|');
    }

    return true;
  },

  [TagFunctions.ARGS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {args}
    // {args:INDEX|INDEX2} (slice which amount of args you want)

    if (arg) {
      const args = tag.variables[PrivateVariables.ARGS];

      let [ indexStartString, indexStopString ] = split(arg, 2);

      let index = parseInt(indexStartString || '0');
      if (isNaN(index)) {
        return false;
      }

      if (index < 0) {
        index = args.length + index;
      }

      let indexStop = parseInt(indexStopString || String(tag.variables[PrivateVariables.ARGS].length));
      // this checked `index` again, so `{args:0|x}` sliced with NaN and gave nothing
      if (isNaN(indexStop)) {
        return false;
      }

      if (indexStop < 0) {
        indexStop = args.length + indexStop;
      }

      tag.text += args.slice(index, indexStop).join(' ');
    } else {
      tag.text += tag.variables[PrivateVariables.ARGS_STRING]
    }

    return true;
  },

  [TagFunctions.ARGS_LEN]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {argslen}

    tag.text += tag.variables[PrivateVariables.ARGS].length;
    return true;
  },

  [TagFunctions.ARGS_SAFE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {argssafe}
    // {argssafe:INDEX|INDEX2} (slice which amount of args you want)
  
    if (arg) {
      const args = tag.variables[PrivateVariables.ARGS];
  
      let [ indexStartString, indexStopString ] = split(arg, 2);
  
      let index = parseInt(indexStartString || '0');
      if (isNaN(index)) {
        return false;
      }
  
      if (index < 0) {
        index = args.length + index;
      }
  
      let indexStop = parseInt(indexStopString || String(tag.variables[PrivateVariables.ARGS].length));
      // this checked `index` again, so `{args:0|x}` sliced with NaN and gave nothing
      if (isNaN(indexStop)) {
        return false;
      }
  
      if (indexStop < 0) {
        indexStop = args.length + indexStop;
      }
  
      tag.text += args.slice(index, indexStop).join(' ').replace(/(?<!\\)\|/g, '\\|');
    } else {
      tag.text += tag.variables[PrivateVariables.ARGS_STRING].replace(/(?<!\\)\|/g, '\\|');
    }
  
    return true;
  },

  [TagFunctions.ATTACHMENT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult, spoiler?: boolean): Promise<boolean> => {
    // assume the arg is a url and download it
    // {attach:url|filename|description}
    // {attach:https://google.com/something.png}
    // {attach:https://google.com/something.png|something_lol.png}

    if (tag.limits.MAX_ATTACHMENTS === 0) {
      return false;
    }

    let [ urlString, filenameArg, descriptionValue ] = split(arg, 3);
    await attachFileFromUrl(context, tag, urlString, {
      description: descriptionValue,
      filename: filenameArg,
      spoiler,
    });

    return true;
  },

  [TagFunctions.ATTACHMENT_LAST]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // return last image url
    // {lastattachment}

    increaseNetworkRequests(tag);

    const url = await lastImageUrl('', context);
    if (url) {
      tag.text += url;
    }

    return true;
  },

  [TagFunctions.ATTACHMENT_SPOILER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // assume the arg is a url and download it
    // {attachspoiler:https://google.com/something.png}
    return ScriptTags[TagFunctions.ATTACHMENT](context, arg, tag, true);
  },

  [TagFunctions.ATTACHMENT_TEXT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {attachtext:text}
    // {attachtext:some text here}

    if (tag.limits.MAX_ATTACHMENTS === 0) {
      return false;
    }

    if (tag.limits.MAX_ATTACHMENTS <= tag.files.length) {
      throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
    }

    let extension = 'txt';
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      // parse the language in the future here
    }

    let filename = 'content';
    if (tag.files.length) {
      filename = `${filename}.${tag.files.length + 1}`;
    }

    // {newline}s are only turned back into newlines in the final text, the file would have the placeholder character
    const data = arg.replace(REGEX_NEWLINE_SENTINEL, '\n');
    try {
      const maxFileSize = context.maxAttachmentSize;
      // bytes like every other file is measured, not utf-16 units (9m cjk characters passed a 25mb limit)
      const size = Buffer.byteLength(data);
      if (maxFileSize < size) {
        throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
      }

      assertTotalFileSize(context, tag, size);
      tag.variables[PrivateVariables.FILE_SIZE] += size;

      tag.files.push({buffer: data, filename: `${filename}.${extension}`, spoiler: false, url: ''});
    } catch(error) {
      log.debug(error);
      throw error;
    }

    return true;
  },

  [TagFunctions.ATTACHMENT_VOICE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // assume the arg is a url and download it
    // {attach:url|filename}
    // {attach:https://google.com/something.mp3}
    // {attach:https://google.com/something.mp3|voice-message}

    if (tag.limits.MAX_ATTACHMENTS === 0) {
      return false;
    }

    if (tag.limits.MAX_ATTACHMENTS <= tag.files.length) {
      throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
    }

    let [ urlString, filenameArg ] = split(arg, 2);

    const url = await Parameters.url(urlString.trim(), context);

    increaseNetworkRequests(tag);
    try {
      const maxFileSize = context.maxAttachmentSize;
      const response = await withDeadline(context, tag, () => mediaAVToolsExtractAudio(context, {
        maxFileSize,
        mimetype: Mimetypes.AUDIO_OGG,
        url,
        waveform: true,
      }));
      const filename = filenameArg || response.items[0].file.filename_safe;
      const waveform = response.arguments && response.arguments.waveform;

      const data: Buffer = (response.items[0].file.value) ? Buffer.from(response.items[0].file.value, 'base64') : Buffer.alloc(0);
      if (maxFileSize < data.length) {
        throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
      }

      assertTotalFileSize(context, tag, data.length);
      tag.variables[PrivateVariables.FILE_SIZE] += data.length;

      tag.files.push({
        buffer: data,
        durationSecs: 2147483647, //response.items[0].file.metadata.duration / 1000,
        filename,
        response: stripFileResponse(response),
        spoiler: false,
        waveform,
        url,
      });
    } catch(error) {
      log.debug(error);
      throw error;
    }

    return true;
  },

  [TagFunctions.AVATAR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns the user's avatar url
    // {avatar}
    // {avatar:notsobot}
    // {avatar:notsobot#1}
    // {avatar:439205512425504771}

    if (arg) {
      increaseNetworkRequests(tag);
      const memberOrUser = await findMemberOrUser(arg, context);
      if (memberOrUser) {
        tag.text += memberOrUser.avatarUrlFormat({size: 1024});
      }
    } else {
      const memberOrUser = getTargetMember(context, tag) || context.user;
      tag.text += memberOrUser.avatarUrlFormat({size: 1024});
    }
    return true;
  },

  [TagFunctions.CHANNEL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns the channel's name
    // {channel}
    // {channel:general}
    // {channel:560595518129045504}

    if (arg) {
      const channel = await findChannel(arg, context);
      if (channel) {
        tag.text += channel.name;
      }
    } else {
      tag.text += (context.channel && context.guildId) ? context.channel.name : 'Direct Message';
    }

    return true;
  },

  [TagFunctions.CHANNEL_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns the channel's id
    // {channelid}
    // {channelid:general}
    // {channelid:560595518129045504}

    if (arg) {
      const channel = await findChannel(arg, context);
      if (channel) {
        tag.text += channel.id;
      }
    } else {
      tag.text += context.channelId;
    }
    return true;
  },

  [TagFunctions.CHANNEL_MENTION]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns the channel's mention
    // {channelmention}
    // {channelmention:general}
    // {channelmention:560595518129045504}

    if (arg) {
      const channel = await findChannel(arg, context);
      if (channel) {
        tag.text += channel.mention;
      }
    } else {
      tag.text += `<#${context.channelId}>`;
    }
    return true;
  },

  [TagFunctions.CHANNEL_RANDOM]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns a random channel's name
    // {randchannel}

    if (context.guild) {
      const channel = randomFromIterator<Structures.Channel>(context.guild.channels.length, context.guild.channels.values());
      tag.text += (channel) ? channel.name : '';
    } else {
      tag.text += 'Direct Message';
    }
    return true;
  },

  [TagFunctions.COMPONENT_JSON]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {componentjson:COMPONENT_JSON}

    arg = arg.trim();
    if (arg.startsWith('```') && arg.endsWith('```')) {
      const { language, text } = Parameters.codeblock(arg);
      arg = text;
    }

    // restore the previous value (it can already be set from an outer {componentjson}/code block), even on errors
    const wasChildParsing = tag.variables[PrivateVariables.IS_FROM_CHILD_PARSING];
    tag.variables[PrivateVariables.IS_FROM_CHILD_PARSING] = 1;
    let text: string;
    try {
      text = await parseValue(context, tag, arg);
    } finally {
      tag.variables[PrivateVariables.IS_FROM_CHILD_PARSING] = wasChildParsing;
    }

    let data : any = null;
    if (text) {
      try {
        // {newline} inside of json strings becomes an actual newline
        data = JSON.parse(text.replace(REGEX_NEWLINE_SENTINEL, '\\n'));
      } catch(error) {
        throw new TagError(tag.translate('tagscript.invalid_component_given'));
      }
    }

    if (!data || typeof(data) !== 'object') {
      throw new TagError(tag.translate('tagscript.invalid_component_given'));
    }

    const components: TagResultComponents = tag.components || {components: []};

    const component = parseComponentFromData(data, undefined, undefined, tag.translate);
    // pressing one sends their next message to NotSoAI as them, only its own reply (not a tag, or a button's run) can
    if (hasComponentAI(component) && (!isFromAI(context, tag) || isComponentRun(tag))) {
      throw new TagError('Only NotSoAI\'s own reply can use `ai` and `ai_input` on components');
    }
    components.components.push(component);
    checkTagComponentsLimit(components, tag.translate);
    await resolveComponentMediaUrls(context, [component], tag);

    if (components.components.length) {
      tag.components = components;
    }

    return true;
  },

  [TagFunctions.COMPONENTS_ON_TIMEOUT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // execute this tagscript code on component expire
    // {componentsontimeout:TAGSCRIPT}

    arg = arg.trim();
    if (!arg) {
      return false;
    }

    if (!tag.components) {
      tag.components = {components: []};
    }
    tag.components.onTimeout = arg;

    return true;
  },

  [TagFunctions.CHANNEL_RANDOM_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // return a random channel's id
    // {randchannelid}

    if (context.guild) {
      const channel = randomFromIterator<Structures.Channel>(context.guild.channels.length, context.guild.channels.values());
      tag.text += (channel) ? channel.id : context.channelId;
    } else {
      tag.text += context.channelId;
    }
    return true;
  },

  [TagFunctions.CHANNEL_RANDOM_MENTION]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // return a random channel's mention
    // {randchannelmention}

    if (context.guild) {
      const channel = randomFromIterator<Structures.Channel>(context.guild.channels.length, context.guild.channels.values());
      tag.text += (channel) ? channel.mention : `<#${context.channelId}>`;
    } else {
      tag.text += `<#${context.channelId}>`;
    }
    return true;
  },

  [TagFunctions.EMBED_JSON]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {embedjson:{"title": "asd"}}

    try {
      // {newline} inside of json strings becomes an actual newline
      let object = JSON.parse(arg.replace(REGEX_NEWLINE_SENTINEL, '\\n'));
      if (typeof(object) !== 'object') {
        throw new TagError(tag.translate('tagscript.invalid_embed_given'));
      }

      const embed = new Embed(object);
      if (
        !embed.size &&
        (!embed.image || !embed.image.url) &&
        (!embed.thumbnail || !embed.thumbnail.url) &&
        (!embed.video || !embed.video.url)
      ) {
        throw new TagError('this error doesn\'t matter');
      }
      tag.embeds.push(embed);
    } catch(error) {
      return false;
    }

    if (tag.limits.MAX_EMBEDS < tag.embeds.length) {
      throw new TagError(tag.translate('tagscript.embeds_surpassed_max_embeds_length_of', {max: tag.limits.MAX_EMBEDS}));
    }
    // outside of the try, a bad `$FILE_n` or a blocked download should error instead of printing the raw function
    await resolveEmbedMediaUrls(context, tag.embeds[tag.embeds.length - 1]!, tag);

    return true;
  },

  [TagFunctions.ERROR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {error:text}
    // stops the tag with `text` as its error, what `{js:console.error(`text`)}` was used for without running any code.
    // a plain TagError like the code's stderr, so {iferror} catches it (unlike {exit}). trimmed like stderr is

    throw new TagError(arg.trim());

    return true;
  },

  [TagFunctions.EVAL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {eval:{args}}
    // the argument already ran once, so this runs what it turned into (like a {request}'s response)

    tag.text += await parseUntrustedValue(context, tag, arg);

    return true;
  },

  [TagFunctions.EVAL_SILENT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {evalsilent:{args}}
    // like {eval}, what the argument turned into runs with the NotSoAI-only functions locked

    try {
      tag.text += await parseUntrustedValue(context, tag, arg);
    } catch(error) {
      if (error instanceof TagExitError || error instanceof TagTimeoutError) {
        throw error;
      }
    }

    return true;
  },

  [TagFunctions.EXIT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {exit:text?}

    throw new TagExitError(arg);

    return true;
  },

  [TagFunctions.EXIT_SILENT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {exitsilent}

    throw new TagExitError(arg, true);

    return true;
  },

  [TagFunctions.GUILD]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {guild}
    // todo: {guild:178313653177548800}

    if (context.guild) {
      tag.text += context.guild.name;
    } else {
      tag.text += 'Direct Message';
    }
    return true;
  },

  [TagFunctions.GUILD_COUNT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {guildcount}
    // todo: {guildcount:178313653177548800}

    if (context.guild) {
      tag.text += context.guild.memberCount;
    } else {
      tag.text += '2';
    }
    return true;
  },

  [TagFunctions.GUILD_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {guildid}
    // todo: {guildid:178313653177548800} (useless lmao)

    tag.text += (context.guildId) ? context.guildId : '0';
    return true;
  },

  [TagFunctions.IMAGE_INTERROGATE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // interrogate an image
    // {interrogate:cake} {interrogate:cake|clip} {interrogate:|florence-short} (last image), `-` or `_` in a model

    // only a last part that's a model counts, a `|` in the url stays part of it
    let model: MLInterrogateModels | undefined;
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      const parts = split(arg);
      const insensitive = parts[parts.length - 1].trim().toUpperCase().replace(/-/g, '_');
      if ((Object.values(MLInterrogateModels) as Array<string>).includes(insensitive)) {
        model = insensitive as MLInterrogateModels;
        parts.pop();
        arg = parts.join(TagSymbols.SPLITTER_ARGUMENT);
      }
    }

    increaseNetworkRequests(tag);

    let url = await lastImageUrl(arg.trim(), context);
    if (!url) {
      const fallbackFunction = tag.variables[PrivateVariables.SETTINGS][TagSettings.MEDIA_IV_FALLBACK];
      if (fallbackFunction && fallbackFunction in ScriptTags) {
        const textCache = tag.text;
    
        tag.text = '';
        try {
          await ScriptTags[fallbackFunction](context, arg, tag);
          url = tag.text;
        } finally {
          // a fallback that throws (inside of {iferror}) left everything printed before it gone
          tag.text = textCache;
        }
      }
    }

    if (url) {
      try {
        const response = await withDeadline(context, tag, () => utilitiesMLInterrogate(context, {model, url}));
        tag.text += response.prompt;
      } catch(error) {

      }
    }

    return true;
  },

  [TagFunctions.IMAGE_OCR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // ocr an image
    // {ocr:cake}

    increaseNetworkRequests(tag);

    let url = await lastImageUrl(arg.trim(), context);
    if (!url) {
      const fallbackFunction = tag.variables[PrivateVariables.SETTINGS][TagSettings.MEDIA_IV_FALLBACK];
      if (fallbackFunction && fallbackFunction in ScriptTags) {
        const textCache = tag.text;
    
        tag.text = '';
        try {
          await ScriptTags[fallbackFunction](context, arg, tag);
          url = tag.text;
        } finally {
          // a fallback that throws (inside of {iferror}) left everything printed before it gone
          tag.text = textCache;
        }
      }
    }

    if (url) {
      try {
        const { annotation } = await withDeadline(context, tag, () => googleContentVisionOCR(context, {url}));
        if (annotation) {
          tag.text += annotation.description;
        }
      } catch(error) {

      }
    }

    return true;
  },

  [TagFunctions.INSERT_BRACKET_LEFT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {bracketleft}
    // {bracketleft:5}

    if (arg) {
      const amount = parseInt(arg);
      if (isNaN(amount)) {
        return false;
      }
      if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
        throw new TagError(tag.translate('tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
      }
      tag.text += TagSymbols.BRACKET_LEFT.repeat(amount);
    } else {
      tag.text += TagSymbols.BRACKET_LEFT;
    }

    return true;
  },

  [TagFunctions.INSERT_BRACKET_RIGHT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {bracketright}
    // {bracketright:5}
  
    if (arg) {
      const amount = parseInt(arg);
      if (isNaN(amount)) {
        return false;
      }
      if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
        throw new TagError(tag.translate('tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
      }
      tag.text += TagSymbols.BRACKET_RIGHT.repeat(amount);
    } else {
      tag.text += TagSymbols.BRACKET_RIGHT;
    }
  
    return true;
  },

  [TagFunctions.INSERT_NEWLINE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {newline}
    // {newline:5} (5 newlines)

    if (arg) {
      const amount = parseInt(arg);
      if (isNaN(amount)) {
        return false;
      }
      if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
        throw new TagError(tag.translate('tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
      }
      tag.text += NEWLINE_SENTINEL.repeat(amount);
    } else {
      tag.text += NEWLINE_SENTINEL;
    }

    return true;
  },

  [TagFunctions.INSERT_SPLITTER_ARGUMENT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {splitterargument}
    // {splitterargument:5}

    if (arg) {
      const amount = parseInt(arg);
      if (isNaN(amount)) {
        return false;
      }
      if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
        throw new TagError(tag.translate('tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
      }
      tag.text += TagSymbols.SPLITTER_ARGUMENT.repeat(amount);
    } else {
      tag.text += TagSymbols.SPLITTER_ARGUMENT;
    }

    return true;
  },

  [TagFunctions.INSERT_SPLITTER_FUNCTION]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {splitterfunction}
    // {splitterfunction:5}

    if (arg) {
      const amount = parseInt(arg);
      if (isNaN(amount)) {
        return false;
      }
      if (amount <= 0 || tag.limits.MAX_VARIABLE_LENGTH < amount) {
        throw new TagError(tag.translate('tagscript.cannot_repeat_character_less_than_0_or', {max: tag.limits.MAX_VARIABLE_LENGTH}));
      }
      tag.text += TagSymbols.SPLITTER_FUNCTION.repeat(amount);
    } else {
      tag.text += TagSymbols.SPLITTER_FUNCTION;
    }

    return true;
  },

  [TagFunctions.IS_DM]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {isdm}

    const isDm = !context.guildId && !(context.channel && context.channel.isDmGroup) && !CommunitySettingsStore.getDiscordCommunityTarget(context);
    tag.text += String(isDm);
    return true;
  },

  [TagFunctions.JSON_CHANNEL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns a json object of the channel
    // {json.channel}
    // {json.channel:general}
    // {json.channel:560595518129045504}
  
    if (arg) {
      const channel = await findChannel(arg, context);
      if (channel) {
        tag.text += JSON.stringify(channel);
      }
    } else if (context.channel) {
      tag.text += JSON.stringify(context.channel);
    } else if (context.channelId) {
      increaseNetworkRequests(tag);
      try {
        const channel = await withDeadline(context, tag, () => context.rest.fetchChannel(context.channelId!));
        tag.text += JSON.stringify(channel);
      } catch(error) {
        
      }
    }
  
    return true;
  },

  [TagFunctions.JSON_GUILD]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns a json object of the current guild
    // {json.guild}

    const guild = getGuildObjectForJSONSerialization(context);
    if (guild) {
      tag.text += JSON.stringify(guild);
    }

    return true;
  },

  [TagFunctions.JSON_MEMBER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns a json object of the member
    // {json.member}
    // {json.member:user}

    if (arg) {
      increaseNetworkRequests(tag);
      const memberOrUser = await findMemberOrUser(arg, context);
      if (memberOrUser && memberOrUser instanceof Structures.Member) {
        tag.text += JSON.stringify(memberOrUser.toJSON(true));
      }
    } else {
      const memberOrUser = getTargetMember(context, tag);
      if (memberOrUser && memberOrUser instanceof Structures.Member) {
        tag.text += JSON.stringify(memberOrUser.toJSON(true));
      }
    }

    return true;
  },

  [TagFunctions.JSON_MEMBER_OR_USER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns a json object of the member or user
    // {json.memberoruser}
    // {json.memberoruser:user}

    if (arg) {
      increaseNetworkRequests(tag);
      const memberOrUser = await findMemberOrUser(arg, context);
      if (memberOrUser) {
        if (memberOrUser instanceof Structures.Member) {
          tag.text += JSON.stringify(memberOrUser.toJSON(true));
        } else {
          tag.text += JSON.stringify(memberOrUser);
        }
      }
    } else {
      const memberOrUser = getTargetMember(context, tag) || context.user;
      if (memberOrUser instanceof Structures.Member) {
        tag.text += JSON.stringify(memberOrUser.toJSON(true));
      } else {
        tag.text += JSON.stringify(memberOrUser);
      }
    }

    return true;
  },

  [TagFunctions.JSON_MESSAGE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns a json object of the message
    // {json.message:MESSAGE_ID?}

    if (arg) {
      const channel = context.channel;
      if (channel) {
        const member = context.member;
        if (member && !channel.can([Permissions.VIEW_CHANNEL, Permissions.READ_MESSAGE_HISTORY], member)) {
          throw new TagError(tag.translate('tagscript.you_cannot_view_the_history_of_this'));
        }
        if (!channel.canReadHistory) {
          throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
        }
      } else if (!context.inDm && !context.isBotPresent) {
        throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
      }

      const messageId = arg.trim();
      if (context.messages.has(messageId)) {
        const message = context.messages.get(messageId)!;
        if (message.channelId === context.channelId) {
          tag.text += JSON.stringify(message);
        }
      } else {
        increaseNetworkRequests(tag);
        try {
          const message = await withDeadline(context, tag, () => context.rest.fetchMessage(context.channelId!, messageId));
          tag.text += JSON.stringify(message);
        } catch(error) {
    
        }
      }
    } else if (context instanceof Command.Context) {
      tag.text += JSON.stringify(context.message);
    }

    return true;
  },

  [TagFunctions.JSON_MESSAGE_REPLY]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {json.messagereply}

    if (context instanceof Command.Context && context.message && context.message.referencedMessage) {
      tag.text += JSON.stringify(context.message.referencedMessage);
    }

    return true;
  },

  [TagFunctions.JSON_ROLE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns a json object of the role, with how many cached members have it
    // {json.role} (the command user's highest role)
    // {json.role:moderator}
    // {json.role:560595518129045504}

    const guild = context.guild;
    if (!guild) {
      return true;
    }

    let role: Structures.Role | null = null;
    if (arg.trim()) {
      role = Parameters.role(arg.trim(), context);
    } else if (context.member) {
      role = context.member.highestRole;
    }

    if (role) {
      let memberCount = 0;
      for (let [userId, member] of guild.members) {
        if (member.roles.has(role.id)) {
          memberCount++;
        }
      }
      tag.text += JSON.stringify({...role.toJSON(), member_count: memberCount});
    }

    return true;
  },

  [TagFunctions.JSON_USER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns a json object of the user
    // {json.user}
    // {json.user:user}

    if (arg) {
      increaseNetworkRequests(tag);
      const memberOrUser = await findMemberOrUser(arg, context);
      if (memberOrUser) {
        if (memberOrUser instanceof Structures.Member) {
          tag.text += JSON.stringify(memberOrUser.user);
        } else {
          tag.text += JSON.stringify(memberOrUser);
        }
      }
    } else {
      tag.text += JSON.stringify(getTargetUser(context, tag));
    }

    return true;
  },

  [TagFunctions.LIMITS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {limits}

    // the caller's own tier (or the server's), the defaults since `tag.limits.MAX_TIME` is already the picked time. A
    // verified directory tag's extra time only shows in `tag_ms`, the api doesn't give its mediascript jobs more
    const { tier } = await getMaxTimeTier(context, TagLimitDefaults);
    const mediaTier = (tier === 'directory') ? 'free' : tier;
    tag.text += JSON.stringify({
      tier,
      tag_ms: tag.limits.MAX_TIME,
      tag_left_ms: Math.max((tag.variables as any)[PrivateVariables.DEADLINE] - Date.now(), 0),
      // a whole `{mediascript}` job, links it downloads included, mediascript's own `timeleft` counts down from this
      mediascript_ms: MEDIA_COMMAND_TIME[mediaTier],
    });
    return true;
  },

  [TagFunctions.LOGICAL_AND]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {and:action|action}, unlimited actions

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    const conditionals = split(arg);
    for (let i = 0; i < conditionals.length; i++) {
      const conditional = conditionals[i];

      const text = await parseValue(context, tag, conditional);
      if (!text) {
        break;
      }

      if (i === conditionals.length - 1) {
        tag.text += text;
      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_FOR_EACH]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {foreach:jsonarray|code}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ text, code ] = split(arg, 2);
    if (!text || !code) {
      return true;
    }

    let values: Array<[string, any]>;

    text = await parseValue(context, tag, text);
    if (isNaN(parseInt(text))) {
      try {
        let object = JSON.parse(text);
        if (typeof(object) === 'string') {
          object = Parameters.stringArguments(object);
        }
        if (typeof(object) === 'object') {
          if (Array.isArray(object)) {
            values = object.map((x, i) => {
              return [String(i), x];
            });
          } else {
            values = Object.keys(object).map((x) => {
              return [String(x), object[x]];
            });
          }
        } else {
          return true;
        }
      } catch(error) {
        return true;
      }
    } else {
      const count = parseInt(text);
      if (200 < count) {
        throw new TagError(tag.translate('tagscript.cannot_have_a_for_loop_that_is'));
      }
      values = Array.from({length: count}).map((x, i) => {
        return [String(i), i];
      });
    }

    if (!values.length) {
      return true;
    }

    if (200 < values.length) {
      throw new TagError(tag.translate('tagscript.cannot_have_a_for_loop_that_is'));
    }

    const idx = tag.variables[PrivateVariables.ID_X];
    const valuex = tag.variables[PrivateVariables.VALUE_X];
    // restored even when the loop body errors (like inside {iferror}), the outer loop's values used to be lost
    try {
      for (let [key, value] of values) {
        let text: string = '';
        if (code.includes(TagSymbols.BRACKET_LEFT)) {
          tag.variables[PrivateVariables.ID_X] = String(key);
          tag.variables[PrivateVariables.VALUE_X] = (typeof(value) === 'object') ? JSON.stringify(value) : String(value);
          text = await parseValue(context, tag, code);
        } else {
          text = code;
        }
        appendTagText(context, tag, text);
      }
    } finally {
      if (idx === undefined) {
        delete tag.variables[PrivateVariables.ID_X];
      } else {
        tag.variables[PrivateVariables.ID_X] = idx;
      }
      if (valuex === undefined) {
        delete tag.variables[PrivateVariables.VALUE_X];
      } else {
        tag.variables[PrivateVariables.VALUE_X] = valuex;
      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_DELETE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    arg = arg.trim();
    if (arg.startsWith(PRIVATE_VARIABLE_PREFIX)) {
      throw new TagError(tag.translate('tagscript.tried_to_delete_a_private_variable_cannot', {prefix: PRIVATE_VARIABLE_PREFIX}));
    }
    if (tag.limits.MAX_VARIABLE_KEY_LENGTH < arg.length) {
      throw new TagError(tag.translate('tagscript.variable_cannot_be_more_than_characters', {max: tag.limits.MAX_VARIABLE_KEY_LENGTH}));
    }
    delete tag.variables[arg];

    return true;
  },

  [TagFunctions.LOGICAL_DELETE_CHANNEL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    arg = arg.trim();
    if (tag.limits.MAX_STORAGE_KEY_LENGTH < arg.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }
  
    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }
  
    if (tagId) {
      try {
        const storageId = context.channelId!;
        // tag storage goes through our api, so it counts like any other request
        increaseNetworkRequests(tag);
        dropTagStorageCache(tag, tagId);
        await withDeadline(context, tag, () => deleteTagVariable(context, tagId, TagVariableStorageTypes.CHANNEL, storageId, {
          name: arg,
        }));
      } catch(error) {

      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_DELETE_SERVER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    arg = arg.trim();
    if (tag.limits.MAX_STORAGE_KEY_LENGTH < arg.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }
  
    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }
  
    if (tagId) {
      try {
        const { communityId } = await resolveTagContextIds(context, tag);
        const storageId = communityId || context.channelId!;
        // tag storage goes through our api, so it counts like any other request
        increaseNetworkRequests(tag);
        dropTagStorageCache(tag, tagId);
        await withDeadline(context, tag, () => deleteTagVariable(context, tagId, TagVariableStorageTypes.GUILD, storageId, {
          name: arg,
        }));
      } catch(error) {

      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_DELETE_USER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    arg = arg.trim();
    if (tag.limits.MAX_STORAGE_KEY_LENGTH < arg.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }
  
    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }
  
    if (tagId) {
      try {
        const { userId } = await resolveTagContextIds(context, tag);
        const storageId = userId;
        // tag storage goes through our api, so it counts like any other request
        increaseNetworkRequests(tag);
        dropTagStorageCache(tag, tagId);
        await withDeadline(context, tag, () => deleteTagVariable(context, tagId, TagVariableStorageTypes.USER, storageId, {
          name: arg,
        }));
      } catch(error) {

      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_GET]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {get:variable-name}
    // {get:variable-name|DEFAULT VALUE HERE}

    let [ key, defaultValue ] = split(arg, 2);
    if (key === undefined) {
      return false;
    }

    key = (await parseValue(context, tag, key)).trim();
    if (tag.limits.MAX_VARIABLE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.variable_cannot_be_more_than_characters', {max: tag.limits.MAX_VARIABLE_KEY_LENGTH}));
    }

    if (key === PrivateVariables.FILES) {
      const files = tag.files.map((file) => {
        return {description: file.description, filename: file.filename};
      });
      tag.text += JSON.stringify(files);
    } else if (key in tag.variables) {
      let value = tag.variables[key];
      if (typeof(value) === 'object') {
        value = JSON.stringify(value);
      }
      tag.text += value;
    } else if (defaultValue) {
      tag.text += await parseValue(context, tag, defaultValue);
    }

    return true;
  },

  [TagFunctions.LOGICAL_GET_CHANNEL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {getchannel:variable-name}
    // {getchannel:variable-name|DEFAULT VALUE HERE}

    let [ key, defaultValue ] = split(arg, 2);
    if (key === undefined) {
      return false;
    }

    key = (await parseValue(context, tag, key)).trim();
    if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }

    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }

    if (tagId) {
      try {
        const storageId = context.channelId!;
        // tag storage goes through our api, so it counts like any other request
        increaseNetworkRequests(tag);
        const response = await withDeadline(context, tag, () => fetchTagVariable(context, tagId, TagVariableStorageTypes.CHANNEL, storageId, {
          name: key,
        }));
        tag.text += response.value;
      } catch(error) {
        if (error.response && error.response.statusCode === 404) {
          if (defaultValue) {
            tag.text += await parseValue(context, tag, defaultValue);
          }
        } else {
          throw error;
        }
      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_GET_FILE_NAME]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {getfilename:file_number}

    arg = arg.trim();
    if (!arg) {
      return false;
    }

    const fileId = parseInt(arg) - 1;
    if (isNaN(fileId)) {
      return false;
    }

    if (!(fileId in tag.files)) {
      throw new TagError(tag.translate('tagscript.file_id_does_not_exist', {id: fileId + 1}));
    }

    const file = tag.files[fileId]!;
    tag.text += file.filename;

    return true;
  },

  [TagFunctions.LOGICAL_GET_GLOBAL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {getglobal:variable-name}
    // {getglobal:variable-name|DEFAULT VALUE HERE}

    let [ key, defaultValue ] = split(arg, 2);
    if (key === undefined) {
      return false;
    }

    key = (await parseValue(context, tag, key)).trim();
    if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }

    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }

    if (tagId) {
      try {
        const storageId = '0';
        // tag storage goes through our api, so it counts like any other request
        increaseNetworkRequests(tag);
        const response = await withDeadline(context, tag, () => fetchTagVariable(context, tagId, TagVariableStorageTypes.GLOBAL, storageId, {
          name: key,
        }));
        tag.text += response.value;
      } catch(error) {
        if (error.response && error.response.statusCode === 404) {
          if (defaultValue) {
            tag.text += await parseValue(context, tag, defaultValue);
          }
        } else {
          throw error;
        }
      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_GET_SERVER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {getchannel:variable-name}
    // {getchannel:variable-name|DEFAULT VALUE HERE}

    let [ key, defaultValue ] = split(arg, 2);
    if (key === undefined) {
      return false;
    }

    key = (await parseValue(context, tag, key)).trim();
    if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }

    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }
  
    if (tagId) {
      try {
        const { communityId } = await resolveTagContextIds(context, tag);
        const storageId = communityId || context.channelId!;
        // tag storage goes through our api, so it counts like any other request
        increaseNetworkRequests(tag);
        const response = await withDeadline(context, tag, () => fetchTagVariable(context, tagId, TagVariableStorageTypes.GUILD, storageId, {
          name: key,
        }));
        tag.text += response.value;
      } catch(error) {
        if (error.response && error.response.statusCode === 404) {
          if (defaultValue) {
            tag.text += await parseValue(context, tag, defaultValue);
          }
        } else {
          throw error;
        }
      }
    }
  
    return true;
  },

  [TagFunctions.LOGICAL_GET_USER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {getuser:variable-name}
    // {getuser:variable-name|DEFAULT VALUE HERE}

    let [ key, defaultValue ] = split(arg, 2);
    if (key === undefined) {
      return false;
    }

    key = (await parseValue(context, tag, key)).trim();
    if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }

    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }
  
    if (tagId) {
      try {
        const { userId } = await resolveTagContextIds(context, tag);
        const storageId = userId;
        // tag storage goes through our api, so it counts like any other request
        increaseNetworkRequests(tag);
        const response = await withDeadline(context, tag, () => fetchTagVariable(context, tagId, TagVariableStorageTypes.USER, storageId, {
          name: key,
        }));
        tag.text += response.value;
      } catch(error) {
        if (error.response && error.response.statusCode === 404) {
          if (defaultValue) {
            tag.text += await parseValue(context, tag, defaultValue);
          }
        } else {
          throw error;
        }
      }
    }
  
    return true;
  },

  [TagFunctions.LOGICAL_INCLUDES]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {includes:text|value1|value2|value3|...}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    const values = split(arg);
    const text = await parseValue(context, tag, values[0]!);

    for (let i = 1; i < values.length; i++) {
      const value = values[i];

      const valueText = await parseValue(context, tag, value);
      if (text === valueText) {
        tag.text += String(true);
        return true;
      }
    }

    tag.text += String(false);

    return true;
  },

  [TagFunctions.LOGICAL_IF]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {if:statement|comparison|value|then:action|else:action|finally:action}
    // {if:statement|comparison|value|else:action|then:action|finally:action}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ value1, comparison, value2, conditional1, conditional2, conditional3 ] = split(arg, 6);
    if (
      value1 === undefined ||
      comparison === undefined ||
      value2 === undefined ||
      (conditional1 === undefined && conditional2 === undefined && conditional3 === undefined)
    ) {
      return false;
    }

    let then = ''
    let elseValue = '';
    let finallyValue = '';
    for (let x of [conditional1, conditional2, conditional3]) {
      if (!x) {
        continue;
      }
      if (x.startsWith('then:')) {
        if (then) {
          throw new TagError(tag.translate('tagscript.if_statement_must_have_only_one_then'));
        }
        then = x;
      } else if (x.startsWith('else:')) {
        if (elseValue) {
          throw new TagError(tag.translate('tagscript.if_statement_must_have_only_one_else'));
        }
        elseValue = x;
      } else if (x.startsWith('finally:')) {
        if (finallyValue) {
          throw new TagError(tag.translate('tagscript.if_statement_must_have_only_one_finally'));
        }
        finallyValue = x;
      } else {
        return false;
      }
    }

    if (!TAG_IF_COMPARISONS.includes(comparison as TagIfComparisons)) {
      return false;
    }

    const values: [string, string] = [value1, value2];
    for (let i in values) {
      values[i] = await parseValue(context, tag, values[i]);
    }

    let compared: boolean | undefined;
    switch (comparison) {
      case TagIfComparisons.EQUAL: {
        compared = values[0] === values[1];
      }; break;
      case TagIfComparisons.EQUAL_NOT: {
        compared = values[0] !== values[1];
      }; break;
      case TagIfComparisons.REGEX: {
        // {if:text|?|regex|then:...}, case-insensitive like {replace}
        const [ source, regex ] = values;
        compared = await withSyncTimeBudget(context, tag, () => {
          try {
            return runRegexScript<boolean>(REGEX_TEST_SCRIPT, {regex, source}, tag.limits.MAX_TIME_REGEX);
          } catch {
            throw new TagError(tag.translate('tagscript.regex_matching_errored_or_timed_out'));
          }
        });
      }; break;
      case TagIfComparisons.GREATER_THAN:
      case TagIfComparisons.GREATER_THAN_OR_EQUAL:
      case TagIfComparisons.LESS_THAN:
      case TagIfComparisons.LESS_THAN_OR_EQUAL:
      case TagIfComparisons.TILDE: {
        // the same exact comparison as {max}/{min}, this used `BigInt` which threw on `1e3` (so `{if:1e3|>|5}` was
        // false while `{max:1e3|5}` gave 1000) and cut decimals past 10 places
        const decimal1 = toPlainDecimal(values[0]);
        const decimal2 = toPlainDecimal(values[1]);
        if (decimal1 === null || decimal2 === null) {
          if (comparison === TagIfComparisons.TILDE) {
            compared = values[0].toLowerCase() === values[1].toLowerCase();
          } else {
            compared = false;
          }
        } else {
          const difference = compareDecimals(decimal1, decimal2);
          switch (comparison) {
            case TagIfComparisons.GREATER_THAN: compared = 0 < difference; break;
            case TagIfComparisons.GREATER_THAN_OR_EQUAL: compared = 0 <= difference; break;
            case TagIfComparisons.LESS_THAN: compared = difference < 0; break;
            case TagIfComparisons.LESS_THAN_OR_EQUAL: compared = difference <= 0; break;
            case TagIfComparisons.TILDE: compared = difference === 0; break;
          }
        }
      }; break;
    }

    if (compared === undefined) {
      return false;
    }

    {
      const text = (compared) ? then.slice(5) : (elseValue || '').slice(5);
      tag.text += await parseValue(context, tag, text);
    }

    if (finallyValue) {
      tag.text += await parseValue(context, tag, finallyValue.slice(8));
    }

    return true;
  },

  [TagFunctions.LOGICAL_IF_ERROR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {iferror:action|action}, unlimited actions
    // {get:error} inside an action is the message of the previous action's error

    const conditionals = split(arg);
    const previousError = tag.variables[PrivateVariables.ERROR];
    try {
      for (let conditional of conditionals) {
        try {
          tag.text += await parseValue(context, tag, conditional);
        } catch(error) {
          // the trigger was edited or deleted (an aborted `{ai}`, a cancelled job), the next action would still spend
          if (error instanceof TagExitError || error instanceof TagTimeoutError || error instanceof CommandRunCancelledError) {
            throw error;
          }
          // go to the next one if it errors
          tag.variables[PrivateVariables.ERROR] = String((error instanceof Error) ? error.message : error).slice(0, tag.limits.MAX_VARIABLE_LENGTH);
          continue;
        }
        return true;
      }
    } finally {
      // scoped like idx/valuex in {foreach}, so nested {iferror}s don't leak their error outwards
      if (previousError === undefined) {
        delete tag.variables[PrivateVariables.ERROR];
      } else {
        tag.variables[PrivateVariables.ERROR] = previousError;
      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_IS_FROM_AI]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {isfromai}

    tag.text += String(isFromAI(context, tag));

    return true;
  },

  [TagFunctions.LOGICAL_IS_FROM_COMPONENT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {isfromcomponent}

    tag.text += String(isComponentRun(tag));

    return true;
  },

  [TagFunctions.LOGICAL_IS_MAIN_TAG]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {ismaintag}

    if (tag.variables[PrivateVariables.PARENT_TAG_ID]) {
      tag.text += String(false);
    } else {
      tag.text += String(true);
    }

    return true;
  },

  [TagFunctions.LOGICAL_OR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {or:action|action}, unlimited actions

    const conditionals = split(arg);
    for (let conditional of conditionals) {
      const text = await parseValue(context, tag, conditional);
      if (text) {
        tag.text += text;
        return true;
      }
    }

    return true;
  },

  [TagFunctions.LOGICAL_SET]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {set:variable|value}
    // {set:channel|123}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ key, value ] = split(arg, 2);

    key = await parseValue(context, tag, key);
    if (key.startsWith(PRIVATE_VARIABLE_PREFIX)) {
      throw new TagError(tag.translate('tagscript.tried_to_set_a_private_variable_cannot', {prefix: PRIVATE_VARIABLE_PREFIX}));
    }

    if (tag.limits.MAX_VARIABLE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.variable_cannot_be_more_than_characters', {max: tag.limits.MAX_VARIABLE_KEY_LENGTH}));
    }

    if (!(key in tag.variables)) {
      if (tag.limits.MAX_VARIABLES <= Object.keys(tag.variables).filter((key) => !key.startsWith(PRIVATE_VARIABLE_PREFIX)).length) {
        throw new TagError(tag.translate('tagscript.reached_max_variable_amount_max_variables', {max: tag.limits.MAX_VARIABLES.toLocaleString()}));
      }
    }

    value = await parseValue(context, tag, value);
    tag.variables[key] = value.slice(0, tag.limits.MAX_VARIABLE_LENGTH).trim();

    return true;
  },

  [TagFunctions.LOGICAL_SET_CHANNEL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {setchannel:variable|value}
    // {setchannel:lastused|{userid}}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ key, value ] = split(arg, 2);

    key = await parseValue(context, tag, key);
    if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }

    const storageValue = await parseValue(context, tag, value);
    if (tag.limits.MAX_STORAGE_VALUE_LENGTH < storageValue.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_value_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_VALUE_LENGTH}));
    }

    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }
  
    if (tagId) {
      const storageId = context.channelId!;
      // tag storage goes through our api, so it counts like any other request
      increaseNetworkRequests(tag);
      dropTagStorageCache(tag, tagId);
      const response = await withDeadline(context, tag, () => putTagVariable(context, tagId, TagVariableStorageTypes.CHANNEL, storageId, {
        name: key,
        value: withRealNewlines(storageValue),
      }));
    }

    return true;
  },

  [TagFunctions.LOGICAL_SET_FILE_NAME]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {setfilename:file_number|filename?|extension?}
    // {setfilename:1|myfile}
    // {setfilename:1|myfile|txt}
    // {setfilename:1||txt}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ key, value, extension ] = split(arg, 3);

    key = await parseValue(context, tag, key);

    const fileId = parseInt(key) - 1;
    if (isNaN(fileId)) {
      return false;
    }

    if (value === undefined) {
      return false;
    }

    if (!(fileId in tag.files)) {
      throw new TagError(tag.translate('tagscript.file_id_does_not_exist', {id: fileId + 1}));
    }

    const file = tag.files[fileId]!;

    const oldFileNameParts = file.filename.split('.');
    const oldFileExtension = (1 < oldFileNameParts.length) ? oldFileNameParts.pop()! : '';
    const oldFileName = oldFileNameParts.join('.');

    value = await parseValue(context, tag, value);
    if (!value) {
      value = oldFileName;
    }

    if (extension === undefined) {
      // they did not provide one, so use the one from the old filename
      extension = oldFileExtension;
    } else {
      extension = await parseValue(context, tag, extension);
    }

    file.filename = [value, extension].filter(Boolean).join('.');

    // todo: add character limit checks

    return true;
  },

  [TagFunctions.LOGICAL_SET_GLOBAL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {setglobal:variable|value}
    // {setglobal:lastused|{userid}}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ key, value ] = split(arg, 2);
    key = await parseValue(context, tag, key);

    if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }

    const storageValue = await parseValue(context, tag, value);
    if (tag.limits.MAX_STORAGE_VALUE_LENGTH < storageValue.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_value_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_VALUE_LENGTH}));
    }

    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }

    if (tagId) {
      const storageId = '0';
      // tag storage goes through our api, so it counts like any other request
      increaseNetworkRequests(tag);
      dropTagStorageCache(tag, tagId);
      const response = await withDeadline(context, tag, () => putTagVariable(context, tagId, TagVariableStorageTypes.GLOBAL, storageId, {
        name: key,
        value: withRealNewlines(storageValue),
      }));
    }

    return true;
  },

  [TagFunctions.LOGICAL_SET_SERVER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {setserver:variable|value}
    // {setserver:lastused|{userid}}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ key, value ] = split(arg, 2);
    key = await parseValue(context, tag, key);

    if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }

    const storageValue = await parseValue(context, tag, value);
    if (tag.limits.MAX_STORAGE_VALUE_LENGTH < storageValue.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_value_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_VALUE_LENGTH}));
    }

    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }
  
    if (tagId) {
      const { communityId } = await resolveTagContextIds(context, tag);
      const storageId = communityId || context.channelId!;
      // tag storage goes through our api, so it counts like any other request
      increaseNetworkRequests(tag);
      dropTagStorageCache(tag, tagId);
      const response = await withDeadline(context, tag, () => putTagVariable(context, tagId, TagVariableStorageTypes.GUILD, storageId, {
        name: key,
        value: withRealNewlines(storageValue),
      }));
    }

    return true;
  },

  [TagFunctions.LOGICAL_SET_USER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {setuser:variable|value}
    // {setuser:lastused|{userid}}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ key, value ] = split(arg, 2);
    key = await parseValue(context, tag, key);

    if (tag.limits.MAX_STORAGE_KEY_LENGTH < key.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_cannot_be_more_than_characters', {max: tag.limits.MAX_STORAGE_KEY_LENGTH}));
    }

    const storageValue = await parseValue(context, tag, value);
    if (tag.limits.MAX_STORAGE_VALUE_LENGTH < storageValue.length) {
      throw new TagError(tag.translate('tagscript.storage_variable_value_cannot_be_more_than', {max: tag.limits.MAX_STORAGE_VALUE_LENGTH}));
    }

    let tagId: string | null = null;
    if (context.metadata && context.metadata.tag) {
      tagId = (context.metadata.tag.reference_tag) ? context.metadata.tag.reference_tag.id : context.metadata.tag.id;
    }
  
    if (tagId) {
      const { userId } = await resolveTagContextIds(context, tag);
      const storageId = userId;
      // tag storage goes through our api, so it counts like any other request
      increaseNetworkRequests(tag);
      dropTagStorageCache(tag, tagId);
      const response = await withDeadline(context, tag, () => putTagVariable(context, tagId, TagVariableStorageTypes.USER, storageId, {
        name: key,
        value: withRealNewlines(storageValue),
      }));
    }

    return true;
  },

  [TagFunctions.MATH]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {math:5+5}

    const equation = arg.trim();

    const mathWorker = tag.context.mathWorker = tag.context.mathWorker || new MathSession();
    try {
      const { result } = await withSyncTimeBudget(context, tag, () => mathWorker.evaluateTimed(equation), (value) => value.took);
      tag.text += result;
    } catch(error) {
      if (error.message.includes(MATH_ERROR_TIMEOUT_MESSAGE)) {
        throw new TagError(tag.translate('tagscript.math_equation_timed_out'))
      } else {
        throw new TagError(tag.translate('tagscript.math_equation_errored_out', {error: error.message}));
      }
    }

    return true;
  },

  [TagFunctions.MATH_ABS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {abs:number}

    const value = parseFloat(arg);
    if (isNaN(value)) {
      return false;
    }

    tag.text += Math.abs(value);

    return true;
  },

  [TagFunctions.MATH_COS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {cos:number}

    const value = parseFloat(arg);
    if (isNaN(value)) {
      return false;
    }

    tag.text += Math.cos(value);

    return true;
  },

  [TagFunctions.MATH_E]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {e}

    tag.text += Math.E;
    return true;
  },

  [TagFunctions.MATH_MAX]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {max:number|number|...}

    if (!arg) {
      return false;
    }

    // these used to drop the decimals (`{max:1.9|1.5}` gave `1`) and threw on things like `1e3`
    const numbers = split(arg).map(toPlainDecimal);
    if (numbers.some((x) => x === null)) {
      return false;
    }
    tag.text += (numbers as Array<string>).reduce((x, y) => (compareDecimals(y, x) > 0) ? y : x);

    return true;
  },

  [TagFunctions.MATH_MIN]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {min:number|number|...}

    if (!arg) {
      return false;
    }

    const numbers = split(arg).map(toPlainDecimal);
    if (numbers.some((x) => x === null)) {
      return false;
    }
    tag.text += (numbers as Array<string>).reduce((x, y) => (compareDecimals(y, x) < 0) ? y : x);

    return true;
  },

  [TagFunctions.MATH_PI]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {pi}

    tag.text += Math.PI;
    return true;
  },

  [TagFunctions.MATH_SIN]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {sin:number}

    const value = parseFloat(arg);
    if (isNaN(value)) {
      return false;
    }

    tag.text += Math.sin(value);

    return true;
  },

  [TagFunctions.MATH_TAN]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tan:number}

    const value = parseFloat(arg);
    if (isNaN(value)) {
      return false;
    }

    tag.text += Math.tan(value);

    return true;
  },

  [TagFunctions.MEDIA]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get media from arg or last media
    // {media}
    // {media:cake}

    increaseNetworkRequests(tag);

    const url = await lastMediaUrl(arg.trim(), context);
    if (url) {
      tag.text += url;
    }

    return true;
  },

  [TagFunctions.MEDIA_AUDIO]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get audio from arg or last audio
    // {audio}
    // {audio:cake}

    increaseNetworkRequests(tag);

    const url = await lastAudioUrl(arg.trim(), context);
    if (url) {
      tag.text += url;
    }

    return true;
  },

  [TagFunctions.MEDIA_AUDIO_OR_VIDEO]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get audio/video from arg or last audio/video
    // {av}
    // {av:cake}

    increaseNetworkRequests(tag);

    const url = await lastAudioOrVideoUrl(arg.trim(), context);
    if (url) {
      tag.text += url;
    }

    return true;
  },

  [TagFunctions.MEDIA_IMAGE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get image from arg or last image
    // {image}
    // {image:cake}

    increaseNetworkRequests(tag);

    const url = await lastImageUrl(arg.trim(), context);
    if (url) {
      tag.text += url;
    } else {
      const fallbackFunction = tag.variables[PrivateVariables.SETTINGS][TagSettings.MEDIA_IV_FALLBACK];
      if (fallbackFunction && fallbackFunction in ScriptTags) {
        return ScriptTags[fallbackFunction](context, arg, tag);
      }
    }

    return true;
  },

  [TagFunctions.MEDIA_IMAGE_EDIT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // edit an image based off a prompt, empty will auto generate one
    // {edit:PROMPT?|MEDIA_URL?}
    // {edit:pixelate the image}
    // {edit:pixelate the image|cake}
    // {edit:|cake}

    if (tag.limits.MAX_ATTACHMENTS === 0) {
      return false;
    }

    if (tag.limits.MAX_ATTACHMENTS <= tag.files.length) {
      throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
    }

    increaseNetworkRequests(tag);
    increaseNetworkRequestsML(tag);
  
    const maxFileSize = context.maxAttachmentSize;

    let prompt: string;
    let mediaString: string = '';
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      const parts = split(arg);

      mediaString = parts.pop()!;
      prompt = parts.join(TagSymbols.SPLITTER_ARGUMENT).trim();
    } else {
      prompt = arg;
    }

    let url = await lastImageUrl(mediaString.trim(), context);
    if (!url) {
      const fallbackFunction = tag.variables[PrivateVariables.SETTINGS][TagSettings.MEDIA_IV_FALLBACK];
      if (fallbackFunction && fallbackFunction in ScriptTags) {
        const textCache = tag.text;

        tag.text = '';
        try {
          await ScriptTags[fallbackFunction](context, mediaString, tag);
          url = tag.text;
        } finally {
          // a fallback that throws (inside of {iferror}) left everything printed before it gone
          tag.text = textCache;
        }
      }
    }

    if (!url) {
      return false;
    }

    const job = await withDeadline(context, tag, (signal) => utilitiesMLEdit(context, {
      query: prompt,
      doNotError: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_DO_NOT_ERROR],
      model: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_MODEL],
      safe: true,
      urls: [url],
    },
    ).then((x) => jobWaitForResult(context, x, undefined, signal)));
    if (job.result.error) {
      throw createJobError(tag, job);
    }
    if (!job.result.response) {
      throw new Error(tag.translate('tagscript.edit_did_not_return_a_response_should'));
    }

    const response = job.result.response;
    const filename = response.items[0].file.filename_safe;

    const data = (response.items[0].file.value) ? Buffer.from(response.items[0].file.value, 'base64') : Buffer.alloc(0);
    if (maxFileSize < data.length) {
      throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
    }

    assertTotalFileSize(context, tag, data.length);
    tag.variables[PrivateVariables.FILE_SIZE] += data.length;

    tag.files.push({
      buffer: data,
      filename,
      response: stripFileResponse(response),
      spoiler: false,
      url: '',
    });

    return true;
  },

  [TagFunctions.MEDIA_IMAGE_EDIT_URL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // edit an image based off a prompt, empty will auto generate one
    // {editurl:PROMPT?|MEDIA_URL?}
    // {editurl:pixelate the image}
    // {editurl:pixelate the image|cake}
    // {editurl:|cake}

    increaseNetworkRequests(tag);
    increaseNetworkRequestsML(tag);

    let prompt: string;
    let mediaString: string = '';
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      const parts = split(arg);

      mediaString = parts.pop()!;
      prompt = parts.join(TagSymbols.SPLITTER_ARGUMENT).trim();
    } else {
      prompt = arg;
    }

    let url = await lastImageUrl(mediaString.trim(), context);
    if (!url) {
      const fallbackFunction = tag.variables[PrivateVariables.SETTINGS][TagSettings.MEDIA_IV_FALLBACK];
      if (fallbackFunction && fallbackFunction in ScriptTags) {
        const textCache = tag.text;

        tag.text = '';
        try {
          await ScriptTags[fallbackFunction](context, mediaString, tag);
          url = tag.text;
        } finally {
          // a fallback that throws (inside of {iferror}) left everything printed before it gone
          tag.text = textCache;
        }
      }
    }

    if (!url) {
      return true;
    }

    const job = await withDeadline(context, tag, (signal) => utilitiesMLEdit(context, {
      query: prompt,
      doNotError: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_DO_NOT_ERROR],
      model: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_MODEL],
      safe: true,
      upload: true,
      uploadExpiresIn: (7 * 24 * 60 * 60),
      urls: [url],
    }).then((x) => jobWaitForResult(context, x, undefined, signal)));
    if (job.result.error) {
      throw createJobError(tag, job);
    }
    if (!job.result.response) {
      throw new Error(tag.translate('tagscript.edit_did_not_return_a_response_should'));
    }

    const response = job.result.response;
    if (response.items[0].storage) {
      addStorageUrlToTag(tag, response);
    }

    return true;
  },

  [TagFunctions.MEDIA_IMAGE_IMAGINE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // imagine an image based off a prompt, empty will auto generate one
    // {imagine}
    // {imagine:cake}

    if (tag.limits.MAX_ATTACHMENTS === 0) {
      return false;
    }

    if (tag.limits.MAX_ATTACHMENTS <= tag.files.length) {
      throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
    }

    increaseNetworkRequests(tag);
    increaseNetworkRequestsML(tag);

    const maxFileSize = context.maxAttachmentSize;

    const job = await withDeadline(context, tag, (signal) => utilitiesMLImagine(context, {
      query: arg,
      doNotError: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_DO_NOT_ERROR],
      model: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_MODEL],
      safe: true,
    }).then((x) => jobWaitForResult(context, x, undefined, signal)));
    if (job.result.error) {
      throw createJobError(tag, job);
    }
    if (!job.result.response) {
      throw new Error(tag.translate('tagscript.imagine_did_not_return_a_response_should'));
    }

    const response = job.result.response;
    const filename = response.items[0].file.filename_safe;

    const data = (response.items[0].file.value) ? Buffer.from(response.items[0].file.value, 'base64') : Buffer.alloc(0);
    if (maxFileSize < data.length) {
      throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
    }

    assertTotalFileSize(context, tag, data.length);
    tag.variables[PrivateVariables.FILE_SIZE] += data.length;

    tag.files.push({
      buffer: data,
      filename,
      response: stripFileResponse(response),
      spoiler: false,
      url: '',
    });

    return true;
  },

  [TagFunctions.MEDIA_IMAGE_IMAGINE_URL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // imagine an image based off a prompt, empty will auto generate one, will return a url
    // {imagineurl}
    // {imagineurl:cake}

    increaseNetworkRequests(tag);
    increaseNetworkRequestsML(tag);

    const job = await withDeadline(context, tag, (signal) => utilitiesMLImagine(context, {
      query: arg,
      doNotError: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_DO_NOT_ERROR],
      model: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_MODEL],
      safe: true,
      upload: true,
      uploadExpiresIn: (7 * 24 * 60 * 60),
    }).then((x) => jobWaitForResult(context, x, undefined, signal)));
    if (job.result.error) {
      throw createJobError(tag, job);
    }
    if (!job.result.response) {
      throw new Error(tag.translate('tagscript.imagine_did_not_return_a_response_should'));
    }

    const response = job.result.response;
    if (response.items[0].storage) {
      addStorageUrlToTag(tag, response);
    }

    return true;
  },

  [TagFunctions.MEDIA_IMAGE_OR_VIDEO]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get image/video from arg or last image/video
    // {iv}
    // {iv:cake}

    increaseNetworkRequests(tag);

    const url = await lastImageOrVideoUrl(arg.trim(), context);
    if (url) {
      tag.text += url;
    } else {
      const fallbackFunction = tag.variables[PrivateVariables.SETTINGS][TagSettings.MEDIA_IV_FALLBACK];
      if (fallbackFunction && fallbackFunction in ScriptTags) {
        return ScriptTags[fallbackFunction](context, arg, tag);
      }
    }

    return true;
  },

  [TagFunctions.MEDIA_LIST]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // json array of media urls from the slash attachments, the message, the reply and the text (no channel history,
    // `^` in the text adds the last one)
    // {medialist}
    // {medialist:image|4}
    // {medialist:iv|2|@cake @notsobot}

    let [ typeString, maxString, text ] = split(arg, 3);
    typeString = (typeString || '').trim().toLowerCase() || 'media';
    if (!(typeString in MEDIA_LIST_TYPES)) {
      return false;
    }

    let maxAmount = MEDIA_LIST_MAX;
    if (maxString && maxString.trim()) {
      maxAmount = parseInt(maxString);
      if (isNaN(maxAmount)) {
        return false;
      }
      maxAmount = Math.max(1, Math.min(maxAmount, MEDIA_LIST_MAX));
    }

    increaseNetworkRequests(tag);

    // a message link starts the list at that message instead: all of its media, then the media sent before it in its
    // channel until `max`, without the message's own or the reply's (`{medialist:video|10|LINK}`, NotSoAI uses it to go
    // back to an earlier turn's media)
    const parts = Parameters.stringArguments((text || '').trim(), true);
    const links = parts.map((part) => parseDiscordMessageLink(part));
    if (links.some(Boolean)) {
      const options = MEDIA_LIST_TYPES[typeString];
      const urls = new Set<string>();
      let start: Structures.Message | null = null;
      for (let link of links) {
        if (link) {
          let message: Structures.Message | null = null;
          try {
            message = await fetchMessageFromJumpLink(context, link.guildId, link.channelId, link.messageId);
          } catch(error) {

          }
          if (message) {
            start = message;
            for (let url of findMediaUrlsInMessage(message, options)) {
              urls.add(url);
            }
          }
        }
      }
      // mentions, urls and emoji next to the links
      const rest = parts.filter((part, i) => !links[i]);
      if (rest.length && urls.size < maxAmount) {
        const parseContent = withoutDiscordLinkErrors(Parameters.mediaUrlsFromContent(maxAmount - urls.size, options), []);
        for (let url of await parseContent(rest.join(' '), context)) {
          urls.add(url);
        }
      }
      // the rest from before the (last) linked message, newest first, as deep as `^` looks
      if (start && urls.size < maxAmount) {
        increaseNetworkRequests(tag);
        try {
          const messages = await context.rest.fetchMessages(start.channelId, {before: start.id, limit: MEDIA_HISTORY_LIMIT});
          for (let message of messages.values()) {
            if (maxAmount <= urls.size) {
              break;
            }
            if (message.interaction && message.hasFlagEphemeral && message.interaction.user.id !== context.userId) {
              continue;
            }
            for (let url of findMediaUrlsInMessage(message, options)) {
              urls.add(url);
            }
          }
        } catch(error) {
          // no history access, the linked message's media is still there
        }
      }
      tag.text += JSON.stringify(Array.from(urls).slice(0, maxAmount));
      return true;
    }

    // `minAmount` stays 0, at 1 it would run the user's image search fallback and look through the channel's history
    const parse = withoutDiscordLinkErrors(Parameters.mediaUrls({...MEDIA_LIST_TYPES[typeString], maxAmount}), []);
    const urls = await parse((text || '').trim(), context) as Array<string>;
    tag.text += JSON.stringify(Array.from(new Set(urls)));

    return true;
  },

  [TagFunctions.MEDIA_VIDEO]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get video from arg or last video
    // {video}
    // {video:cake}

    increaseNetworkRequests(tag);

    const url = await lastVideoUrl(arg.trim(), context);
    if (url) {
      tag.text += url;
    }

    return true;
  },

  [TagFunctions.MESSAGE_CONTENT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get message content from a message id
    // {messagecontent:MESSAGE_ID?|CHANNEL?}

    if (arg) {
      const [ messageId, channelQuery ] = split(arg, 2);
      if (!messageId) {
        return true;
      }

      let channelId: string = '';
      let channel: Structures.Channel | null = null;
      if (channelQuery) {
        increaseNetworkRequests(tag); // if its a snowflake, just check cache?
        channel = await findChannel(channelQuery, context);
        if (!channel || !channel.isText) {
          return true;
        }
        channelId = channel.id;
      } else {
        channel = context.channel;
        channelId = context.channelId!; // we dont get channel objects in dms
      }

      if (channel) {
        const member = context.member;
        if (member && !channel.can([Permissions.VIEW_CHANNEL, Permissions.READ_MESSAGE_HISTORY], member)) {
          throw new TagError(tag.translate('tagscript.you_cannot_view_the_history_of_this'));
        }
        if (!channel.canReadHistory) {
          throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
        }
      } else if (!context.inDm && !context.isBotPresent) {
        throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
      }

      let message: Structures.Message | undefined;
      if (context.messages.has(messageId)) {
        message = context.messages.get(messageId)!;
      } else {
        increaseNetworkRequests(tag);
        try {
          message = await withDeadline(context, tag, () => context.rest.fetchMessage(channelId, messageId));
        } catch(error) {

        }
      }
      if (message && message.channelId === channelId) {
        if (message.interaction && message.hasFlagEphemeral && message.interaction.user.id !== context.userId) {
          return true;
        }
        tag.text += message.content;
      }
    } else if (context instanceof Command.Context) {
      tag.text += context.message.content;
    }

    return true;
  },

  [TagFunctions.MESSAGE_LAST_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get a random message id from the past 100 messages in a channel
    // {messagelastid:NUMBER?|CHANNEL_ID?}

    const [ indexQuery, channelQuery ] = split(arg, 2);

    let index: number = 0;
    if (indexQuery === 'random' || !isNaN(indexQuery as any)) {
      if (indexQuery === 'random') {
        index = -1;
      } else if (!isNaN(indexQuery as any)) {
        index = parseInt(indexQuery);
        if (isNaN(index)) {
          index = 0;
        }
      }
    }

    if (100 <= index) {
      throw new TagError(tag.translate('tagscript.message_index_cannot_be_over_99'));
    }

    let channelId: string = '';
    let channel: Structures.Channel | null = null;
    if (channelQuery) {
      increaseNetworkRequests(tag); // if its a snowflake, just check cache?
      channel = await findChannel(channelQuery, context);
      if (!channel || !channel.isText) {
        return true;
      }
      channelId = channel.id;
    } else {
      channel = context.channel;
      channelId = context.channelId!; // we dont get channel objects in dms
    }

    if (channel) {
      const member = context.member;
      if (member && !channel.can([Permissions.VIEW_CHANNEL, Permissions.READ_MESSAGE_HISTORY], member)) {
        throw new TagError(tag.translate('tagscript.you_cannot_view_the_history_of_this'));
      }
      if (!channel.canReadHistory) {
        throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
      }
    } else if (!context.inDm && !context.isBotPresent) {
      throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
    }

    // maybe dont show the bot's messages?

    const MAX_LIMIT = (index === -1) ? 100 : Math.min(100, index + 1);

    const messagesFound: Array<Structures.Message> = [];

    let before: string | undefined;
    if (channel) {
      // maybe make this use not the channel object (for dms)?
      for (let message of channel.messages.toArray().reverse()) {
        if (MAX_LIMIT <= messagesFound.length) {
          break;
        }
        if (context instanceof Command.Context && message.id === context.messageId) {
          continue;
        }
        if (message.interaction && message.hasFlagEphemeral && message.interaction.user.id !== context.userId) {
          continue;
        }
        messagesFound.push(message);
        before = message.id;
      }
    }

    if (messagesFound.length < MAX_LIMIT) {
      increaseNetworkRequests(tag);

      const limit = MAX_LIMIT - messagesFound.length;
      const messages = await withDeadline(context, tag, () => context.rest.fetchMessages(channelId, {before, limit}));
      for (let message of messages.toArray()) {
        // `messagesFound` already has the cached messages in it, comparing against `limit` stopped early
        // (50 cached and `{messagelastid:80}` gave nothing)
        if (MAX_LIMIT <= messagesFound.length) {
          break;
        }
        if (context instanceof Command.Context && message.id === context.messageId) {
          continue;
        }
        if (message.interaction && message.hasFlagEphemeral && message.interaction.user.id !== context.userId) {
          continue;
        }
        messagesFound.push(message);
        before = message.id;
      }
    }

    if (index === -1) {
      if (messagesFound.length) {
        const message = randomFromArray(messagesFound);
        tag.text += message.id;
      }
    } else if (index in messagesFound) {
      const message = messagesFound[index];
      if (message) {
        tag.text += message.id;
      }
    }
  
    return true;
  },

  [TagFunctions.MESSAGE_RANDOM_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get a random message id from the past 100 messages in a channel
    // {randmessageid:CHANNEL_ID?}

    const channelQuery = arg.trim();

    let channelId: string = '';
    let channel: Structures.Channel | null = null;
    if (channelQuery) {
      increaseNetworkRequests(tag); // if its a snowflake, just check cache?
      channel = await findChannel(channelQuery, context);
      if (!channel || !channel.isText) {
        return true;
      }
      channelId = channel.id;
    } else {
      channel = context.channel;
      channelId = context.channelId!; // we dont get channel objects in dms
    }

    if (channel) {
      const member = context.member;
      if (member && !channel.can([Permissions.VIEW_CHANNEL, Permissions.READ_MESSAGE_HISTORY], member)) {
        throw new TagError(tag.translate('tagscript.you_cannot_view_the_history_of_this'));
      }
      if (!channel.canReadHistory) {
        throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
      }
    } else if (!context.inDm && !context.isBotPresent) {
      throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
    }

    // maybe dont show the bot's messages?

    const MAX_LIMIT = 100;

    const messagesFound: Array<Structures.Message> = [];

    let before: string | undefined;
    if (channel) {
      // maybe make this use not the channel object (for dms)?
      for (let message of channel.messages.toArray().reverse()) {
        if (MAX_LIMIT <= messagesFound.length) {
          break;
        }
        if (context instanceof Command.Context && message.id === context.messageId) {
          continue;
        }
        if (message.interaction && message.hasFlagEphemeral && message.interaction.user.id !== context.userId) {
          continue;
        }
        messagesFound.push(message);
        before = message.id;
      }
    }

    if (messagesFound.length < MAX_LIMIT) {
      increaseNetworkRequests(tag);

      const limit = MAX_LIMIT - messagesFound.length;
      const messages = await withDeadline(context, tag, () => context.rest.fetchMessages(channelId, {before, limit}));
      for (let message of messages.toArray()) {
        // `messagesFound` already has the cached messages in it, comparing against `limit` stopped early
        // (50 cached and `{messagelastid:80}` gave nothing)
        if (MAX_LIMIT <= messagesFound.length) {
          break;
        }
        if (context instanceof Command.Context && message.id === context.messageId) {
          continue;
        }
        if (message.interaction && message.hasFlagEphemeral && message.interaction.user.id !== context.userId) {
          continue;
        }
        messagesFound.push(message);
        before = message.id;
      }
    }

    if (messagesFound.length) {
      const message = randomFromArray(messagesFound);
      tag.text += message.id;
    }

    return true;
  },

  [TagFunctions.MESSAGE_USER_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // get a message's author's id
    // {messageuserid:MESSAGE_ID?|CHANNEL_ID?}

    if (arg) {
      const [ messageId, channelQuery ] = split(arg, 2);
      if (!messageId) {
        return true;
      }

      let channelId: string = '';
      let channel: Structures.Channel | null = null;
      if (channelQuery) {
        increaseNetworkRequests(tag); // if its a snowflake, just check cache?
        channel = await findChannel(channelQuery, context);
        if (!channel || !channel.isText) {
          return true;
        }
        channelId = channel.id;
      } else {
        channel = context.channel;
        channelId = context.channelId!; // we dont get channel objects in dms
      }

      if (channel) {
        const member = context.member;
        if (member && !channel.can([Permissions.VIEW_CHANNEL, Permissions.READ_MESSAGE_HISTORY], member)) {
          throw new TagError(tag.translate('tagscript.you_cannot_view_the_history_of_this'));
        }
        if (!channel.canReadHistory) {
          throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
        }
      } else if (!context.inDm && !context.isBotPresent) {
        throw new TagError(tag.translate('tagscript.bot_cannot_view_the_history_of_this'));
      }

      let message: Structures.Message | undefined;
      if (context.messages.has(messageId)) {
        message = context.messages.get(messageId)!;
      } else {
        increaseNetworkRequests(tag);
        try {
          message = await withDeadline(context, tag, () => context.rest.fetchMessage(channelId, messageId));
        } catch(error) {
      
        }
      }
      if (message && message.channelId === channelId) {
        if (message.interaction && message.hasFlagEphemeral && message.interaction.user.id !== context.userId) {
          return true;
        }
        tag.text += message.author.id;
      }
    } else if (context instanceof Command.Context) {
      tag.text += context.message.author.id;
    }

    return true;
  },
 
  [TagFunctions.MEDIASCRIPT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // mediascript 1
    // {mediascript:mediascript code here}

    if (tag.limits.MAX_ATTACHMENTS === 0) {
      return false;
    }

    if (tag.limits.MAX_ATTACHMENTS <= tag.files.length) {
      throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
    }

    let code = arg.trim();
    if (!code) {
      return false;
    }

    const files: Array<RequestFile> = [];
    const keyCache: Record<string, string> = {};
    code = code.replace(URL_FILE_REPLACEMENT_REGEX, (match, group1, group2, offset) => {
      if (!(group1 in keyCache)) {
        const file = tag.files[parseInt(group1) - 1];
        if (!file) {
          throw new TagError(tag.translate('tagscript.invalid_file_provided'));
        }
        if (!file.buffer) {
          // every reference to a url-only file is its url (this cached a FILE_n that was never sent, so later
          // references pointed at whichever file got that number next)
          keyCache[group1] = file.url;
          return file.url;
        }

        keyCache[group1] = `FILE_${files.length + 1}`;
        files.push({filename: file.filename, value: file.buffer});
        if (!group2) {
          // kill it from tag.files
          file.deleted = true;
        }
      }
      return keyCache[group1];
    });

    // backwards since splicing shifts the later files down
    for (let i = tag.files.length - 1; 0 <= i; i--) {
      if (tag.files[i].deleted) {
        tag.files.splice(i, 1);
      }
    }

    increaseNetworkRequests(tag);

    try {
      const job = await withDeadline(context, tag, (signal) => utilitiesMediascript(context, {
        code,
        files,
        maxFileSizeStrict: true,
        mlDiffusionModel: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_MODEL],
        safe: DefaultParameters.safe(context),
      }).then((x) => jobWaitForResult(context, x, undefined, signal)));
      if (job.result.error) {
        throw new TagError(tag.translate('tagscript.mediascript_error', {error: job.result.error}));
      }
      if (!job.result.response) {
        throw new Error(tag.translate('tagscript.mediascript_did_not_return_a_response_should'));
      }

      const response = job.result.response;
      if (response.arguments) {
        for (let key in response.arguments) {
          // stored as-is, going through {set} parsed the values as tagscript (a `{...}` in them ran) and cut them at `|`
          setVariableRaw(tag, key, response.arguments[key]);
        }
      }

      const filename = response.items[0].file.filename_safe;
      
      let data: Buffer | string = (response.items[0].file.value) ? Buffer.from(response.items[0].file.value, 'base64') : Buffer.alloc(0);
      if (response.items[0].file.metadata.mimetype.startsWith('text/')) {
        data = data.toString();
      }

      const maxFileSize = context.maxAttachmentSize;
      if (maxFileSize < data.length) {
        throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
      }
      assertTotalFileSize(context, tag, data.length);
      
      tag.variables[PrivateVariables.FILE_SIZE] += data.length;
      
      tag.files.push({
        buffer: data,
        filename,
        response: stripFileResponse(response),
        spoiler: false,
        url: '',
      });

    } catch(error) {
      log.debug(error);
      throw error;
    }

    return true;
  },

  [TagFunctions.MEDIASCRIPT_MAYBE_URL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {mediascriptmaybeurl:mediascript code here}

    let code = arg.trim();
    if (!code) {
      return false;
    }

    const files: Array<RequestFile> = [];
    const keyCache: Record<string, string> = {};
    code = code.replace(URL_FILE_REPLACEMENT_REGEX, (match, group1, group2, offset) => {
      if (!(group1 in keyCache)) {
        const file = tag.files[parseInt(group1) - 1];
        if (!file) {
          throw new TagError(tag.translate('tagscript.invalid_file_provided'));
        }
        if (!file.buffer) {
          // every reference to a url-only file is its url (this cached a FILE_n that was never sent, so later
          // references pointed at whichever file got that number next)
          keyCache[group1] = file.url;
          return file.url;
        }

        keyCache[group1] = `FILE_${files.length + 1}`;
        files.push({filename: file.filename, value: file.buffer});
        if (!group2) {
          // kill it from tag.files
          file.deleted = true;
        }
      }
      return keyCache[group1];
    });

    // backwards since splicing shifts the later files down
    for (let i = tag.files.length - 1; 0 <= i; i--) {
      if (tag.files[i].deleted) {
        tag.files.splice(i, 1);
      }
    }

    increaseNetworkRequests(tag);

    try {
      const job = await withDeadline(context, tag, (signal) => utilitiesMediascript(context, {
        code,
        files,
        maxFileSizeStrict: false,
        mlDiffusionModel: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_MODEL],
        safe: DefaultParameters.safe(context),
      }).then((x) => jobWaitForResult(context, x, undefined, signal)));
      if (job.result.error) {
        throw new TagError(tag.translate('tagscript.mediascript_error', {error: job.result.error}));
      }
      if (!job.result.response) {
        throw new Error(tag.translate('tagscript.mediascript_did_not_return_a_response_should'));
      }

      const response = job.result.response;
      if (response.arguments) {
        for (let key in response.arguments) {
          // stored as-is, going through {set} parsed the values as tagscript (a `{...}` in them ran) and cut them at `|`
          setVariableRaw(tag, key, response.arguments[key]);
        }
      }

      if (response.items[0].storage) {
        addStorageUrlToTag(tag, response);
      } else {
        // the other file functions check this before they start, this only knows it's adding a file now
        if (tag.limits.MAX_ATTACHMENTS <= tag.files.length) {
          throw new TagError(tag.translate('tagscript.attachments_surpassed_max_attachments_length_of', {max: tag.limits.MAX_ATTACHMENTS}));
        }
        const maxFileSize = context.maxAttachmentSize;
        const filename = response.items[0].file.filename_safe;

        let data: Buffer | string = (response.items[0].file.value) ? Buffer.from(response.items[0].file.value, 'base64') : Buffer.alloc(0);
        if (response.items[0].file.metadata.mimetype.startsWith('text/')) {
          data = data.toString();
        }

        if (maxFileSize < data.length) {
          throw new TagError(tag.translate('tagscript.attachment_surpassed_max_file_size_of_bytes', {max: maxFileSize}));
        }
        assertTotalFileSize(context, tag, data.length);

        tag.variables[PrivateVariables.FILE_SIZE] += data.length;

        tag.files.push({
          buffer: data,
          filename,
          response: stripFileResponse(response),
          spoiler: false,
          url: '',
        });
      }
    } catch(error) {
      throw error;
    }

    return true;
  },

  [TagFunctions.MEDIASCRIPT_URL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // mediascripturl 1
    // {mediascripturl:mediascript code here}

    let code = arg.trim();
    if (!code) {
      return false;
    }

    const files: Array<RequestFile> = [];
    const keyCache: Record<string, string> = {};
    code = code.replace(URL_FILE_REPLACEMENT_REGEX, (match, group1, group2, offset) => {
      if (!(group1 in keyCache)) {
        const file = tag.files[parseInt(group1) - 1];
        if (!file) {
          throw new TagError(tag.translate('tagscript.invalid_file_provided'));
        }
        if (!file.buffer) {
          // every reference to a url-only file is its url (this cached a FILE_n that was never sent, so later
          // references pointed at whichever file got that number next)
          keyCache[group1] = file.url;
          return file.url;
        }

        keyCache[group1] = `FILE_${files.length + 1}`;
        files.push({filename: file.filename, value: file.buffer});
        if (!group2) {
          // kill it from tag.files
          file.deleted = true;
        }
      }
      return keyCache[group1];
    });

    // backwards since splicing shifts the later files down
    for (let i = tag.files.length - 1; 0 <= i; i--) {
      if (tag.files[i].deleted) {
        tag.files.splice(i, 1);
      }
    }

    increaseNetworkRequests(tag);

    try {
      const job = await withDeadline(context, tag, (signal) => utilitiesMediascript(context, {
        code,
        files,
        maxFileSizeStrict: false,
        mlDiffusionModel: tag.variables[PrivateVariables.SETTINGS][TagSettings.ML_IMAGINE_MODEL],
        safe: DefaultParameters.safe(context),
        upload: true,
        uploadExpiresIn: (7 * 24 * 60 * 60),
      }).then((x) => jobWaitForResult(context, x, undefined, signal)));
      if (job.result.error) {
        throw new TagError(tag.translate('tagscript.mediascript_error', {error: job.result.error}));
      }
      if (!job.result.response) {
        throw new Error(tag.translate('tagscript.mediascript_did_not_return_a_response_should'));
      }

      const response = job.result.response;
      if (response.items[0].storage) {
        addStorageUrlToTag(tag, response);
      }

      if (response.arguments) {
        for (let key in response.arguments) {
          // stored as-is, going through {set} parsed the values as tagscript (a `{...}` in them ran) and cut them at `|`
          setVariableRaw(tag, key, response.arguments[key]);
        }
      }

    } catch(error) {
      throw error;
    }

    return true;
  },

  [TagFunctions.NOTSOSPACE_COMMUNITY_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    const { communityId } = await resolveTagContextIds(context, tag);
    tag.text += communityId ?? '';
    return true;
  },

  [TagFunctions.NOTSOSPACE_USER_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    const { userId } = await resolveTagContextIds(context, tag);
    tag.text += userId;
    return true;
  },

  [TagFunctions.NOTSOSPACE_COMMUNITY_NAME]: spaceContextField('community_name'),

  [TagFunctions.NOTSOSPACE_COMMUNITY_URL]: spaceContextField('community_url'),

  [TagFunctions.NOTSOSPACE_USER_NAME]: spaceContextField('user_name'),

  [TagFunctions.NOTSOSPACE_USER_HANDLE]: spaceContextField('user_handle'),

  [TagFunctions.NOTSOSPACE_USER_URL]: spaceContextField('user_url'),

  [TagFunctions.NSFW]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // errors the command if the channel/user isnt suppose to use nsfw
    // {nsfw}

    if (DefaultParameters.safe(context)) {
      throw new TagError(tag.translate('tagscript.cannot_use_a_nsfw_tag_here'));
    }

    return true;
  },

  [TagFunctions.MUSIC_CONTROL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {music.control:pause} {music.control:resume} {music.control:skip} {music.control:volume|150} {music.control:speed|1.25}
    // {music.control:effect_add|bassboost} {music.control:effect_remove|bassboost} {music.control:effect_clear}
    // {music.control:seek|1:30} {music.control:loop|track} {music.control:leave}
    // only NotSoAI can use this, in its own reply (not a button it made). The same rules as the music commands: them in
    // our channel, dj mode, and the server's votes (a vote counts as theirs, like running `skip`). Outputs `true` when
    // it happened, or `voted x/y` when it needs more votes

    if (!await canChangeAIMemory(context, tag, TagFunctions.MUSIC_CONTROL, arg)) {
      return false;
    }

    const [ actionText, valueText ] = split(arg, 2);
    const action = (actionText || '').trim().toLowerCase();
    if (!action) {
      return true;
    }
    if (!AI_MUSIC_CONTROL_ACTIONS.includes(action)) {
      throw new TagError(`Music actions are ${AI_MUSIC_CONTROL_ACTIONS.map((x) => `\`${x}\``).join(', ')}`);
    }

    const { channel, guildId, member } = checkAIMusicControl(context, tag);
    const translate = tag.translate;
    increaseNetworkRequests(tag);

    if (action === 'volume') {
      const volume = parseMusicVolume(valueText || '', context);
      if (volume === null) {
        throw new TagError('`volume` needs a value from 0 to 200, like `{music.control:volume|150}`');
      }
      const refusal = await withDeadline(context, tag, () => musicSoundSettingRefusal(context, translate, member, guildId));
      if (refusal) {
        throw musicRefusalError(refusal);
      }
      if (volume !== DEFAULT_MUSIC_VOLUME && !(await withDeadline(context, tag, () => fetchGuildMusic(context, guildId))).premium) {
        throw new TagError('Volumes other than 100% need a premium server');
      }
      if (!await withDeadline(context, tag, () => VoiceNode.setVolume(guildId, volume))) {
        throw new TagError('Nothing is playing in this server');
      }
      tag.text += String(true);
      return true;
    }

    // like `music speed`: them in our channel and a dj with dj mode on, anything but 1x needs a premium server
    if (action === 'speed') {
      const speed = parseMusicValue(() => parseMusicSpeed(valueText || '', context));
      if (speed === null) {
        throw new TagError('`speed` needs a value from 0.5x to 2x, like `{music.control:speed|1.25}`');
      }
      const refusal = await withDeadline(context, tag, () => musicSoundSettingRefusal(context, translate, member, guildId));
      if (refusal) {
        throw musicRefusalError(refusal);
      }
      if (speed !== DEFAULT_MUSIC_SPEED && !(await withDeadline(context, tag, () => fetchGuildMusic(context, guildId))).premium) {
        throw new TagError('Speeds other than 1x need a premium server');
      }
      if (!await withDeadline(context, tag, () => VoiceNode.setTempo(guildId, speed))) {
        throw new TagError('Nothing is playing in this server');
      }
      tag.text += String(true);
      return true;
    }

    // like `music effect add/remove/clear`: them in our channel and a dj with dj mode on, putting one on needs a premium
    // server. `false` when there was nothing to take off
    if (action === 'effect_add' || action === 'effect_clear' || action === 'effect_remove') {
      const refusal = await withDeadline(context, tag, () => musicSoundSettingRefusal(context, translate, member, guildId));
      if (refusal) {
        throw musicRefusalError(refusal);
      }
      const player = await withDeadline(context, tag, () => VoiceNode.getPlayer(guildId));
      const current = musicKnownEffects(player && player.effects);
      let effects: Array<string>;
      if (action === 'effect_clear') {
        effects = [];
      } else {
        const effect = parseMusicEffect(valueText || '');
        if (!effect) {
          throw new TagError(`\`${action}\` needs one of these effects: ${MUSIC_EFFECTS_SORTED.join(', ')}`);
        }
        if (action === 'effect_add') {
          const { conflicting, kept } = stackMusicEffects([...current, effect]);
          if (kept.length <= current.length) {
            throw new TagError((conflicting.length) ?
              `${musicEffectName(effect)} doesn't go with ${musicEffectName(conflicting[0].other)}, which is on` :
              `Only ${MAX_MUSIC_EFFECTS} effects can be on at once`);
          }
          if (!(await withDeadline(context, tag, () => fetchGuildMusic(context, guildId))).premium) {
            throw new TagError('Effects need a premium server');
          }
          effects = kept;
        } else {
          // the last of it when it's on more than once, like `music effect remove`
          const removing = current.lastIndexOf(effect);
          effects = current.filter((_, index) => index !== removing);
        }
      }
      if (effects.length === current.length && action !== 'effect_add') {
        tag.text += String(false);
        return true;
      }
      if (!await withDeadline(context, tag, () => VoiceNode.setEffects(guildId, effects))) {
        throw new TagError('Nothing is playing in this server');
      }
      tag.text += String(true);
      return true;
    }

    // like `music seek`: djs only with dj mode on. The time is of how long it takes to hear at the speed (what
    // `music info` shows), the node seeks in the track's own
    if (action === 'seek') {
      const time = (valueText || '').trim();
      const seconds = (time) ? parseMusicValue(() => Parameters.seconds(time, true, context)) : NaN;
      if (isNaN(seconds) || seconds < 0) {
        throw new TagError('`seek` needs a time, like `{music.control:seek|1:30}` or `{music.control:seek|90}`');
      }
      const refusal = await withDeadline(context, tag, () => fetchMusicDjRefusal(context, translate, guildId, member));
      if (refusal) {
        throw musicRefusalError(refusal);
      }
      const speed = VoiceNode.guilds.get(guildId)!.speed || 1;
      if (!await withDeadline(context, tag, () => VoiceNode.seek(guildId, Math.round(seconds * 1000 * speed)))) {
        throw new TagError('Nothing is playing in this server');
      }
      tag.text += String(true);
      return true;
    }

    // like `music loop`: djs only with dj mode on. `false` when it already was
    if (action === 'loop') {
      const loop = AI_MUSIC_LOOP_MODES[(valueText || '').trim().toLowerCase()];
      if (!loop) {
        throw new TagError('`loop` needs `off`, `track` or `queue`, like `{music.control:loop|track}`');
      }
      const refusal = await withDeadline(context, tag, () => fetchMusicDjRefusal(context, translate, guildId, member));
      if (refusal) {
        throw musicRefusalError(refusal);
      }
      const music = await withDeadline(context, tag, () => fetchGuildMusic(context, guildId));
      if (music.loop === loop) {
        tag.text += String(false);
        return true;
      }
      await withDeadline(context, tag, () => editGuildMusic(context, guildId, {loop}));
      tag.text += String(true);
      return true;
    }

    // like `music leave` pressing Keep: djs only with dj mode on (they're in our channel already). The queue stays and
    // the playing track's held, `music play` or `music resume` carries on from there. Nothing queued just leaves
    if (action === 'leave') {
      const music = await withDeadline(context, tag, () => fetchGuildMusic(context, guildId));
      const refusal = musicDjRefusal(translate, member, music);
      if (refusal) {
        throw musicRefusalError(refusal);
      }
      if (music.current || music.queue.length) {
        VoiceNode.hold(guildId);
      } else {
        VoiceNode.leave(guildId, true);
      }
      tag.text += String(true);
      return true;
    }

    // dj mode makes it a vote for everyone but djs (`musicVote`)
    const music = await withDeadline(context, tag, () => fetchGuildMusic(context, guildId));
    // a skip between tracks is for the link converting to play next
    const target = (action === 'skip') ? musicSkipTarget(music, VoiceNode.isPlaying(guildId)) : music.current;
    if (!target) {
      throw new TagError('Nothing is playing in this server');
    }

    const guild = VoiceNode.guilds.get(guildId)!;
    if ((action === 'pause' && guild.paused) || (action === 'resume' && !guild.paused)) {
      tag.text += String(false);
      return true;
    }

    const kind = (action === 'pause') ? MusicVoteKinds.PAUSE : (action === 'resume') ? MusicVoteKinds.RESUME : MusicVoteKinds.SKIP;
    const vote = musicVote(kind, member, channel, target, music);
    if (!vote.done) {
      tag.text += `voted ${vote.votes}/${vote.needed}`;
      return true;
    }

    let done: unknown;
    switch (action) {
      case 'pause': {
        done = await withDeadline(context, tag, () => VoiceNode.setPaused(guildId, true));
        clearMusicVotes(MusicVoteKinds.RESUME, guildId);
      }; break;
      case 'resume': {
        done = await withDeadline(context, tag, () => VoiceNode.setPaused(guildId, false));
        clearMusicVotes(MusicVoteKinds.PAUSE, guildId);
      }; break;
      case 'skip': done = await withDeadline(context, tag, () => VoiceNode.skip(guildId, target.id)); break;
    }
    if (!done) {
      throw new TagError('Nothing is playing in this server');
    }
    tag.text += String(true);

    return true;
  },

  [TagFunctions.MUSIC_IDENTIFY]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {music.identify}
    // only NotSoAI can use this, the song the server's music is on right now ("what song is this?"), like `music listen`
    // with the bot as the target: a track's already known, a link or file (a mix, a long video) is identified from
    // where it's playing, one request. Someone else's audio needs `music listen`, the voice node listens to one thing
    // per server and `.ai listen` may be using it

    if (!await canChangeAIMemory(context, tag, TagFunctions.MUSIC_IDENTIFY, arg)) {
      return false;
    }
    const guildId = context.guildId;
    if (!guildId) {
      throw new TagError('Music only plays in servers');
    }

    increaseNetworkRequests(tag);

    const music = await withDeadline(context, tag, () => fetchGuildMusic(context, guildId));
    const current = music.current;
    if (!current) {
      throw new TagError('Nothing is playing in this server');
    }
    const player = (VoiceNode.guilds.has(guildId)) ? await withDeadline(context, tag, () => VoiceNode.getPlayer(guildId)).catch(() => null) : null;
    // the node's position is the file's own time (whatever the speed), a held track's is where it stopped
    const position = Math.max(Math.round((player) ? player.position : (music.held_position || 0)), 0);

    let songs: null | Array<Record<string, any>> = null;
    if (current.source !== 'opus') {
      const url = (current.track && current.track.url) || current.url;
      const cachedResults = getResultsCache(tag, TagFunctions.MUSIC_IDENTIFY);
      const key = `${url}@${Math.floor(position / 1000)}`;
      if (!(key in cachedResults)) {
        increaseNetworkRequests(tag);
        const found = await withDeadline(context, tag, () => mediaAVToolsIdentify(context, {start: position, url}));
        cachedResults[key] = found.map(aiIdentifiedSong);
      }
      songs = cachedResults[key];
    }
    tag.text += JSON.stringify({position, songs, track: aiMusicItem(music, current)});

    return true;
  },

  [TagFunctions.MUSIC_PLAY]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {music.play:lorde royals} {music.play:https://open.spotify.com/track/...}
    // only NotSoAI can use this, in its own reply (not a button it made). Queues like `music play` in the command user's
    // voice channel (joining it), the server's queue rules and limits apply. A text search takes the best result the
    // queue rules allow instead of asking to pick. Outputs what was queued as JSON

    if (!await canChangeAIMemory(context, tag, TagFunctions.MUSIC_PLAY, arg)) {
      return false;
    }

    const query = arg.trim();
    if (!query) {
      return true;
    }

    const { channel } = findVoiceChannel(context);
    if (!channel) {
      throw new TagError((context.guildId) ? 'They need to be in a voice channel the bot can join and speak in' : 'Music only plays in servers');
    }
    const guildId = channel.guildId;

    const results = tag.variables[PrivateVariables.RESULTS];
    if (MAX_AI_MUSIC_PLAYS <= (results[TagFunctions.MUSIC_PLAY] || 0)) {
      throw new TagError(`NotSoAI can only queue music ${MAX_AI_MUSIC_PLAYS} times per message`);
    }
    results[TagFunctions.MUSIC_PLAY] = (results[TagFunctions.MUSIC_PLAY] || 0) + 1;
    increaseNetworkRequests(tag);

    const translate = tag.translate;
    try {
      const search = await withDeadline(context, tag, () => searchMusic(context, query));
      if (!search.results.length) {
        throw new TagError('No songs found for that');
      }

      let played: Awaited<ReturnType<typeof VoiceNode.play>>;
      let collection: null | string = null;
      if (search.type === 'collection') {
        // a premium server perk (the api checks too)
        const music = await withDeadline(context, tag, () => fetchGuildMusic(context, guildId));
        if (!music.premium) {
          throw new TagError('Albums and playlists need a premium server, queue their songs one at a time instead');
        }
        collection = (search.collection && search.collection.name) || 'Playlist';
        played = await withDeadline(context, tag, () => VoiceNode.play(context, context.client, guildId, channel.id, search.results, context.userId, collection));
      } else {
        // the best result the server's queue rules allow (too long, already queued), the api would refuse the others
        let result = search.results[0];
        if (search.type === 'search') {
          const music = await withDeadline(context, tag, () => fetchGuildMusic(context, guildId)).catch(() => null);
          const allowed = search.results.find((x) => x.track && !musicResultRuledOut(translate, music, x.track));
          if (!allowed) {
            throw new TagError(musicResultRuledOut(translate, music, result.track!) || 'No songs found for that');
          }
          result = allowed;
        }
        played = await withDeadline(context, tag, () => VoiceNode.play(context, context.client, guildId, channel.id, result, context.userId));
      }

      // where it landed, `position` 1 is playing now. Gone already means the node failed it (a link that won't convert)
      const music = await withDeadline(context, tag, () => fetchGuildMusic(context, guildId)).catch(() => null);
      const queued = (played.batch) ? played.batch.items : [played.item];
      const found = (music) ? [music.current, ...music.queue].find((x) => x && x.id === played.item.id) : null;
      if (music && !found) {
        throw new TagError('It was queued but couldn\'t be played');
      }
      // the queue couldn't be fetched, its position is a guess
      const track = (music && found) ? aiMusicItem(music, found) : aiMusicItem({current: (played.joined) ? null : played.item}, played.item);
      results[PrivateVariables.AI_MUSIC_PLAYED] = [
        ...(results[PrivateVariables.AI_MUSIC_PLAYED] || []),
        {added: queued.length, collection, item: found || played.item, position: (music && found) ? track.position : null},
      ];
      tag.text += JSON.stringify({
        added: queued.length,
        collection,
        joined: played.joined,
        not_added: (played.batch && search.collection) ? Math.max(search.collection.total - queued.length, 0) : 0,
        track,
      });
    } catch(error) {
      if (error instanceof TagError) {
        throw error;
      }
      // the queue is full, the track's gone from opus.rip, a youtube link, no voice nodes
      const apiError = await getApiError(error);
      if (apiError) {
        const key = getApiErrorTranslationKey(apiError.code);
        throw new TagError((key) ? getCachedTranslator(context).translateMaybe(key, apiError.message) : apiError.message);
      }
      throw error;
    }

    return true;
  },

  [TagFunctions.NSFW_FILTER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // returns an empty string if the content is deemed NSFW, will cut to 2000 characters
    // {nsfwfilter:text}

    increaseNetworkRequests(tag);
    increaseNetworkRequestsSafety(tag);

    if (arg) {
      const [ isAwfulNSFW ] = await checkNSFW(context, arg.slice(0, 2000), {context: 'tag', safe: DefaultParameters.safe(context)});
      if (!isAwfulNSFW) {
        tag.text += arg.slice(0, 2000);
      }
    }
  
    return true;
  },

  [TagFunctions.PAGE_JSON]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {pagejson:{"embed": {"title": "asd"}}}
    // {pagejson:[{"embed": {"title": "asd"}}]}
    // {pagejson:{"components": [{"type": 17, "components": [{"type": 10, "content": "asd"}]}]}}

    const pages: Array<any> = [];
    try {
      // {newline} inside of json strings becomes an actual newline
      let data = JSON.parse(arg.replace(REGEX_NEWLINE_SENTINEL, '\\n'));
      if (Array.isArray(data)) {
        for (let child of data) {
          pages.push(child);
        }
      } else {
        pages.push(data);
      }
    } catch(error) {
      throw new TagError(tag.translate('tagscript.invalid_page_given'));
    }

    const pagesStart = tag.pages.length;
    for (let page of pages) {
      let components: Array<Record<string, any>> | undefined;
      let content: string | undefined;
      let embeds: Array<Embed> | undefined;
      let filenames: Array<string> | undefined;
      // `typeof null` is 'object' too, `{pagejson:null}` crashed on `'content' in page`
      if (!page || typeof(page) !== 'object') {
        throw new TagError(tag.translate('tagscript.invalid_page_given'));
      }
      if ('content' in page && typeof(page.content) === 'string') {
        content = page.content;
      }
      if ('embed' in page && typeof(page.embed) === 'object') {
        try {
          const embed = new Embed(page.embed);
          if (
            !embed.size &&
            (!embed.image || !embed.image.url) &&
            (!embed.thumbnail || !embed.thumbnail.url) &&
            (!embed.video || !embed.video.url)
          ) {
            throw new TagError('this error doesn\'t matter');
          }
          embeds = [embed];
        } catch(error) {
          throw new TagError(tag.translate('tagscript.invalid_page_given'));
        }
      }
      if ('files' in page && Array.isArray(page.files)) {
        for (let filename of page.files) {
          if (filename && typeof(filename) === 'string' && filename.startsWith('attachment://')) {
            if (!filenames) {
              filenames = [];
            }
            filenames.push(filename);
          }
        }
      }

      if ('components' in page) {
        components = parsePageComponents(page.components, tag);
      }

      if (!content && !embeds && !filenames && !components) {
        throw new TagError(tag.translate('tagscript.invalid_page_given'));
      }

      tag.pages.push({components, content, embeds, filenames});

      if (tag.limits.MAX_PAGES < tag.pages.length) {
        throw new TagError(tag.translate('tagscript.pages_surpassed_max_pages_length_of', {max: tag.limits.MAX_PAGES}));
      }
    }

    // every page has been built and checked, only now download what the media urls point to
    await resolvePagesMediaUrls(context, tag, pagesStart);

    return true;
  },

  [TagFunctions.PLATFORM]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {platform}

    tag.text += 'discord';
    return true;
  },

  [TagFunctions.PREFIX]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // the prefix used
    // {prefix}

    if (context instanceof Interaction.InteractionContext) {
      tag.text += '/';
    } else {
      tag.text += context.prefix;
    }

    return true;
  },

  [TagFunctions.REPLY_CONTENT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {replycontent}

    if (context instanceof Command.Context && context.message && context.message.referencedMessage) {
      const { content } = context.message.referencedMessage;
      tag.text += content;
    }

    return true;
  },

  [TagFunctions.REPLY_USER_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {replyuserid}

    if (context instanceof Command.Context && context.message && context.message.referencedMessage) {
      const { author } = context.message.referencedMessage;
      tag.text += author.id;
    }

    return true;
  },

  [TagFunctions.REQUEST]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {request:{headers, method, url}} jsonify body

    const options: RestOptions.UtilitiesProxyRequest = {method: '', url: ''};
    try {
      // {newline} like {embedjson}, the body got the placeholder character instead
      let object = JSON.parse(arg.replace(REGEX_NEWLINE_SENTINEL, '\\n'));
      // `null` too, `'method' in null` threw and came out as a parse error
      if (!object || typeof(object) !== 'object') {
        throw new TagRequestError('Request options are invalid.');
      }

      if (!('method' in object) || typeof(object.method) !== 'string') {
        throw new TagRequestError('Request method is invalid.');
      }

      options.method = object.method.trim().toUpperCase();
      if (!options.method || !(options.method in ProxyRequestMethods)) {
        throw new TagRequestError('Request method is invalid.');
      }

      if (!('url' in object) || typeof(object.url) !== 'string') {
        throw new TagRequestError('Request url is invalid.');
      }

      options.url = await Parameters.url(object.url.trim(), context);
      if (!options.url) {
        throw new TagRequestError('Request url is invalid.');
      }

      switch (options.method) {
        case ProxyRequestMethods.PATCH:
        case ProxyRequestMethods.POST:
        case ProxyRequestMethods.PUT: {
          // support {files: {key: filename}}
          if ('json' in object) {
            if (typeof(object.json) !== 'object') {
              throw new TagRequestError('Request json is invalid. (allowed: Object, Array)');
            }
            options.dataJSON = object.json;
          }
          if ('data' in object) {
            if ('json' in object) {
              throw new TagRequestError('Request cannot have both json and data.');
            }
            if (
              typeof(object.data) !== 'object' ||
              object.data === null ||
              Array.isArray(object.data) ||
              !Object.values(object.data).every((value) => ['boolean', 'number', 'string'].includes(typeof(value)))
            ) {
              throw new TagRequestError('Request data is invalid. (allowed: Record<string, string | number | boolean>)');
            }
            options.data = object.data;
          }
        }; break;
      }

      if ('headers' in object) {
        if (typeof(object.headers) !== 'object' || Array.isArray(object.headers)) {
          throw new TagRequestError('Request headers are invalid. (allowed: Record<string, string>)');
        }
        options.headers = object.headers;
      }

      if ('query' in object) {
        if (typeof(object.query) !== 'object' || Array.isArray(object.query)) {
          throw new TagRequestError('Request query is invalid. (allowed: Record<string, string>)');
        }
        options.query = object.query;
      }

    } catch(error) {
      if (error instanceof TagRequestError) {
        throw error;
      }
      throw new TagError(tag.translate('tagscript.request_options_failed_to_parse'));
    }

    increaseNetworkRequests(tag);

    try {
      const response = await withDeadline(context, tag, () => utilitiesProxyRequest(context, options));
      tag.text += JSON.stringify(response);
    } catch(error) {
      // the detailed errors used to be thrown inside the `try` that only meant to catch a bad json body, so they were
      // swallowed and everything came out as the generic `request_failed`
      if (error.response) {
        let information: any = null;
        try {
          information = await error.response.json();
        } catch(parseError) {

        }
        if (information && typeof(information) === 'object') {
          if ('errors' in information && information.errors && typeof(information.errors) === 'object') {
            const description: Array<string> = [];
            for (let key in information.errors) {
              const value = information.errors[key];
              let message: string;
              if (typeof(value) === 'object') {
                message = JSON.stringify(value);
              } else {
                message = String(value);
              }
              description.push(`**${key}**: ${message}`);
            }
            if (description.length) {
              throw new TagError(tag.translate('tagscript.requested_failed', {details: description.join('\n')}));
            }
          }
          if ('message' in information && information.message) {
            throw new TagError(String(information.message));
          }
        }
      }
      throw new TagError(tag.translate('tagscript.request_failed'));
    }

    return true;
  },

  [TagFunctions.RNG_CHOOSE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {choose:50|100}
    // {choose:most frags|least frags}

    if (!arg) {
      return false;
    }

    let value: string;
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      const choices = split(arg);
      value = randomFromArray<string>(choices);
    } else {
      value = arg;
    }

    tag.text += await parseValue(context, tag, value);

    return true;
  },

  [TagFunctions.RNG_RANGE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {range:50}
    // {range:50|100}
    // {random:50|100}

    if (!arg) {
      return false;
    }

    let firstValue = '0', secondValue = '0';
    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      secondValue = arg.split('.').shift()!;
    } else {
      const firstSplitter = arg.indexOf(TagSymbols.SPLITTER_ARGUMENT);
      firstValue = arg.slice(0, firstSplitter).split('.').shift()!;
      secondValue = arg.slice(firstSplitter + 1).split('.').shift()!;
    }

    // a million digit number (`{range:{repeat:1000000|9}}`) took a quarter second of blocking bigint maths per call
    if (MAX_RANGE_DIGITS < firstValue.length || MAX_RANGE_DIGITS < secondValue.length) {
      return false;
    }

    // `isNaN` lets through numbers `BigInt` can't read (`1e3`, `Infinity`) and it throws a SyntaxError on them
    let first: bigint, second: bigint;
    try {
      first = BigInt(firstValue);
      second = BigInt(secondValue);
    } catch(error) {
      return false;
    }

    tag.text += bigIntGenerateBetween(first, second);

    return true;
  },

  [TagFunctions.RNG_UUID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {uuid:version?}
    // {uuid:4}
    // {uuid:7}

    switch (arg) {
      case '':
      case '4': tag.text += crypto.randomUUID(); break;
      case '7': tag.text += randomUUIDv7(); break;
      default: {
        return false;
      };
    }

    return true;
  },

  [TagFunctions.SEARCH_DUCKDUCKGO_IMAGES]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {search.duckduckgo.images:cat}
    // {search.duckduckgo.images:1|cat}

    if (!arg) {
      return true;
    }

    let page = -1;
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      const firstSplitter = arg.indexOf(TagSymbols.SPLITTER_ARGUMENT);
      const firstValue = arg.slice(0, firstSplitter).trim().toLowerCase() || '0';
      if (firstValue === 'random' || !isNaN(firstValue as any)) {
        if (firstValue === 'random') {
          page = -1;
        } else if (!isNaN(firstValue as any)) {
          page = parseInt(firstValue);
          if (isNaN(page)) {
            page = 0;
          }
        }
        arg = arg.slice(firstSplitter + 1);
      }
    }

    const cachedResults = getResultsCache(tag, TagFunctions.API_SEARCH_DUCKDUCKGO_IMAGES);

    arg = arg.slice(0, 1024);
    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => searchDuckDuckGoImages(context, {
      query: arg,
      safe: DefaultParameters.safe(context),
    }));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    const { results } = response;
    // past the end gives the last result (this used `length`, which is one past the end, so it gave nothing)
    page = Math.min(page, results.length - 1);
    if (page === -1) {
      page = Math.floor(Math.random() * results.length);
    }
    page = Math.max(page, 0);

    const result = results[page];
    if (result) {
      tag.text += result.image;
    }
  
    return true;
  },

  [TagFunctions.SEARCH_GOOGLE_IMAGES]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {search.google.images:cat}
    // {search.google.images:1|cat}

    if (!arg) {
      return true;
    }

    let page = -1;
    if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      const firstSplitter = arg.indexOf(TagSymbols.SPLITTER_ARGUMENT);
      const firstValue = arg.slice(0, firstSplitter).trim().toLowerCase() || '0';
      if (firstValue === 'random' || !isNaN(firstValue as any)) {
        if (firstValue === 'random') {
          page = -1;
        } else if (!isNaN(firstValue as any)) {
          page = parseInt(firstValue);
          if (isNaN(page)) {
            page = 0;
          }
        }
        arg = arg.slice(firstSplitter + 1);
      }
    }

    const cachedResults = getResultsCache(tag, TagFunctions.SEARCH_GOOGLE_IMAGES);

    arg = arg.slice(0, 1024);
    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const results = cachedResults[arg] || await withDeadline(context, tag, () => searchGoogleImages(context, {
      query: arg,
      safe: DefaultParameters.safe(context),
    }));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = results;
    }

    // past the end gives the last result (this used `length`, which is one past the end, so it gave nothing)
    page = Math.min(page, results.length - 1);
    if (page === -1) {
      page = Math.floor(Math.random() * results.length);
    }
    page = Math.max(page, 0);

    const result = results[page];
    if (result) {
      tag.text += result.imageUrl;
    }

    return true;
  },

  [TagFunctions.SEARCH_IMAGES]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {search.images:cat}
    // {search.images:1|cat}
    // one image url from the user's image search provider, then the server's, then Google

    let [ page, query ] = parseTagSearchPage(arg);
    query = query.trim().slice(0, 1024);
    if (!query) {
      return true;
    }

    const { results } = await fetchTagSearchResults<TagSearchImageResult>(context, tag, TagFunctions.API_SEARCH_IMAGES, query);
    const result = pickTagSearchResult(results, page);
    if (result) {
      tag.text += result.image;
    }

    return true;
  },

  [TagFunctions.SEARCH_WEB]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {search.web:cat}
    // {search.web:0|cat}
    // one result's url from the user's web search provider, then the server's, then DuckDuckGo

    let [ page, query ] = parseTagSearchPage(arg);
    query = query.trim().slice(0, 1024);
    if (!query) {
      return true;
    }

    const { results } = await fetchTagSearchResults<TagSearchWebResult>(context, tag, TagFunctions.API_SEARCH_WEB, query);
    const result = pickTagSearchResult(results, page);
    if (result) {
      tag.text += result.url;
    }

    return true;
  },

  [TagFunctions.SEARCH_YOUTUBE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {search.youtube:cat}

    if (!arg) {
      return true;
    }

    const cachedResults = getResultsCache(tag, TagFunctions.SEARCH_YOUTUBE);

    arg = arg.slice(0, 1024);
    if (!(arg in cachedResults)) {
      increaseNetworkRequests(tag);
    }

    const response = cachedResults[arg] || await withDeadline(context, tag, () => searchYoutube(context, {
      query: arg,
    }));
    if (!(arg in cachedResults)) {
      cachedResults[arg] = response;
    }

    const result = response.results.find((x) => x.type === YoutubeResultTypes.VIDEO);
    if (result) {
      tag.text += result.url;
    }

    return true;
  },

  [TagFunctions.SETTINGS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {settings:SETTING|VALUE}
    // {settings:MEDIA_IV_FALLBACK|search.google.images}
    // {settings:MEDIA_IV_FALLBACK|SEARCH_GOOGLE_IMAGES}
    // {settings:ML_IMAGINE_DO_NOT_ERROR|} (empty value clears it)

    const parts = split(arg);
    if (parts.length !== 2) {
      return false;
    }

    const settingValue = parts[0].trim();
    let value = parts[1].trim();

    const setting = settingValue.toUpperCase() as TagSettings;
    if (!(setting in TagSettings)) {
      return false;
    }

    const settings = tag.variables[PrivateVariables.SETTINGS];
    switch (setting) {
      case TagSettings.AI_PERSONALITY: {
        if (value) {
          settings[setting] = value;
        } else {
          delete settings[setting];
        }
      }; break;
      case TagSettings.AI_MODEL: {
        if (value) {
          value = value.toUpperCase();
          if (value in TagGenerationModels) {
            settings[setting] = value as TagGenerationModels;
          } else {
            throw new TagError(tag.translate('tagscript.ai_model_must_be_one_of', {choices: Object.values(TagGenerationModels).map((x) => Markup.codestring(x)).join(', ')}));
          }
        } else {
          delete settings[setting];
        }
      }; break;
      case TagSettings.ALLOW_COMPONENT_EXECUTIONS_FROM_EVERYONE:
      case TagSettings.DISPLAY_MEDIA_AS_NATIVE:
      case TagSettings.ML_IMAGINE_DO_NOT_ERROR: {
        // false (or empty) clears it, since false is the default
        if (value && textToBoolean(value)) {
          settings[setting] = true;
        } else {
          delete settings[setting];
        }
      }; break;
      case TagSettings.MEDIA_AV_FALLBACK: {
        if (value) {
          const parsedValue = parseFallbackSetting(value, {
            [TagFunctions.SEARCH_YOUTUBE]: [TagFunctions.SEARCH_YOUTUBE],
          });
          if (parsedValue) {
            settings[setting] = parsedValue as TagFunctions.SEARCH_YOUTUBE;
          }
        } else {
          delete settings[setting];
        }
      }; break;
      case TagSettings.MEDIA_IV_FALLBACK: {
        if (value) {
          // imagine falls back to the url version, the media functions need a url back (not an attached file)
          const parsedValue = parseFallbackSetting(value, {
            [TagFunctions.MEDIA_IMAGE_IMAGINE_URL]: [TagFunctions.MEDIA_IMAGE_IMAGINE, TagFunctions.MEDIA_IMAGE_IMAGINE_URL],
            [TagFunctions.SEARCH_DUCKDUCKGO_IMAGES]: [TagFunctions.SEARCH_DUCKDUCKGO_IMAGES, 'SEARCH_DUCK_DUCK_GO_IMAGES'],
            [TagFunctions.SEARCH_GOOGLE_IMAGES]: [TagFunctions.SEARCH_GOOGLE_IMAGES],
          });
          if (parsedValue) {
            settings[setting] = parsedValue as TagFunctions.MEDIA_IMAGE_IMAGINE_URL | TagFunctions.SEARCH_DUCKDUCKGO_IMAGES | TagFunctions.SEARCH_GOOGLE_IMAGES;
          }
        } else {
          delete settings[setting];
        }
      }; break;
      case TagSettings.ML_IMAGINE_MODEL: {
        if (value) {
          value = value.toUpperCase();
          if (value in MLDiffusionModels) {
            settings[setting] = value as MLDiffusionModels;
          } else if (value === 'SDXL_TURBO') {
            // removed model, old tags that still pick it fall back to the default instead of erroring
            delete settings[setting];
          } else {
            throw new TagError(tag.translate('tagscript.ml_imagine_model_must_be_one_of', {choices: Object.values(MLDiffusionModels).map((x) => Markup.codestring(x)).join(', ')}));
          }
        } else {
          delete settings[setting];
        }
      }; break;
      default: {
        throw new TagError(tag.translate('tagscript.settings_must_be_one_of', {choices: Object.values(TagSettings).join(', ')}));
        return false;
      };
    }

    return true;
  },

  [TagFunctions.SETTINGS_SET_SERVER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {settings.set.server} {settings.set.server:SETTING} {settings.set.server:SETTING|value}
    // only NotSoAI can use this, in its own reply (not a button it made), for a member with Manage Server
    // no setting outputs every setting as json, no value outputs the current value, `clear` resets it

    if (!await canChangeAIMemory(context, tag, TagFunctions.SETTINGS_SET_SERVER, arg)) {
      return false;
    }

    const [ settingText, valueText ] = split(arg, 2);
    return setServerSetting(context, tag, settingText || '', valueText || '');
  },

  [TagFunctions.SETTINGS_SET_SERVER_AI_PERSONALITY]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {settings.set.server.ai.personality:prompt?}
    // same as {settings.set.server:AI_PERSONALITY|prompt}, the personality can have `|` in it

    if (!await canChangeAIMemory(context, tag, TagFunctions.SETTINGS_SET_SERVER_AI_PERSONALITY, arg)) {
      return false;
    }

    return setServerSetting(context, tag, TagServerSettings.AI_PERSONALITY, arg);
  },

  [TagFunctions.SETTINGS_SET_USER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {settings.set.user} {settings.set.user:SETTING} {settings.set.user:SETTING|value}
    // only NotSoAI can use this, no setting outputs every setting as json, no value outputs the current value, `clear` resets it

    if (!await canChangeAIMemory(context, tag, TagFunctions.SETTINGS_SET_USER, arg)) {
      return false;
    }

    const [ settingText, valueText ] = split(arg, 2);
    // `ai model` and `ai-model` work too
    const name = (settingText || '').trim().toUpperCase().replace(/[\s.-]+/g, '_');
    if (name && !(name in TagUserSettings)) {
      throw new TagError(`Unknown setting \`${settingText.trim().slice(0, 64)}\`, must be one of ${Object.values(TagUserSettings).join(', ')}`);
    }

    const oldSettings = await withDeadline(context, tag, () => UserSettingsStore.getOrFetchByDiscordId(context, context.userId));
    if (!oldSettings) {
      throw new Error('Error fetching your current settings');
    }

    if (!name) {
      const settings: Record<string, string> = {};
      for (const [key, setting] of Object.entries(TAG_USER_SETTINGS)) {
        settings[key] = await setting.text(oldSettings[setting.field], context);
      }
      settings.AI_PERSONALITY = oldSettings.ml_llm_personality || '';
      settings.LOCALE = oldSettings.locale || '';
      settings.TIMEZONE = oldSettings.timezone || '';
      tag.text += JSON.stringify(settings);
      return true;
    }

    const setting = TAG_USER_SETTINGS[name as TagUserSettings];
    const value = (valueText || '').trim();
    if (!value) {
      tag.text += await setting.text(oldSettings[setting.field], context);
      return true;
    }

    const newValue = (value.toLowerCase() === 'clear') ? setting.cleared : await setting.parse(value, context);
    if (oldSettings[setting.field] === newValue) {
      tag.text += String(false);
    } else {
      increaseNetworkRequests(tag);
      await withDeadline(context, tag, () => editUserSettings(context, context.userId, {[setting.option]: newValue}));

      tag.text += String(true);
    }

    return true;
  },

  [TagFunctions.SETTINGS_SET_USER_AI_PERSONALITY]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {settings.set.user.ai.personality:prompt?}
    // only NotSoAI can use this

    if (!await canChangeAIMemory(context, tag, TagFunctions.SETTINGS_SET_USER_AI_PERSONALITY, arg)) {
      return false;
    }

    const oldSettings = await withDeadline(context, tag, () => UserSettingsStore.getOrFetchByDiscordId(context, context.userId));
    if (!oldSettings) {
      throw new Error(tag.translate('tagscript.error_fetching_your_current_ai_model_preference'))
    }

    if (!arg) {
      tag.text += oldSettings.ml_llm_personality || '';
      return true;
    }

    const personality = (arg.toLowerCase() === 'clear') ? null :  arg;
    if (oldSettings.ml_llm_personality === personality) {
      tag.text += String(false);
    } else {
      await withDeadline(context, tag, () => editUserSettings(context, context.userId, {
        mlLLMPersonality: personality,
      }));

      tag.text += String(true);
    }

    return true;
  },

  [TagFunctions.SETTINGS_SET_USER_LOCALE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {settings.set.user.locale:locale?}
    // only NotSoAI can use this, empty outputs the current locale, `clear` clears it

    if (!await canChangeAIMemory(context, tag, TagFunctions.SETTINGS_SET_USER_LOCALE, arg)) {
      return false;
    }

    const oldSettings = await withDeadline(context, tag, () => UserSettingsStore.getOrFetchByDiscordId(context, context.userId));
    if (!oldSettings) {
      throw new Error('Error fetching your current locale preference');
    }

    arg = arg.trim();
    if (!arg) {
      tag.text += oldSettings.locale || '';
      return true;
    }

    const locale = (arg.toLowerCase() === 'clear') ? null : await Parameters.locale(arg, context);
    if (oldSettings.locale === locale) {
      tag.text += String(false);
    } else {
      increaseNetworkRequests(tag);
      await withDeadline(context, tag, () => editUserSettings(context, context.userId, {locale}));

      tag.text += String(true);
    }

    return true;
  },

  [TagFunctions.SETTINGS_SET_USER_TIMEZONE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {settings.set.user.timezone:timezone?}
    // only NotSoAI can use this, empty outputs the current timezone, `clear` clears it

    if (!await canChangeAIMemory(context, tag, TagFunctions.SETTINGS_SET_USER_TIMEZONE, arg)) {
      return false;
    }

    const oldSettings = await withDeadline(context, tag, () => UserSettingsStore.getOrFetchByDiscordId(context, context.userId));
    if (!oldSettings) {
      throw new Error('Error fetching your current timezone preference');
    }

    arg = arg.trim();
    if (!arg) {
      tag.text += oldSettings.timezone || '';
      return true;
    }

    let timezone: string | null = null;
    if (arg.toLowerCase() !== 'clear') {
      timezone = resolveTimezone(arg);
      if (!timezone) {
        throw new TagError(`Unknown timezone \`${arg.slice(0, 64)}\`, use an IANA name like \`America/New_York\``);
      }
    }

    if (oldSettings.timezone === timezone) {
      tag.text += String(false);
    } else {
      increaseNetworkRequests(tag);
      await withDeadline(context, tag, () => editUserSettings(context, context.userId, {timezone}));

      tag.text += String(true);
    }

    return true;
  },

  [TagFunctions.STRING_INDEX_OF]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {indexof:string|text}
    // {indexof:,|the cat jumped, over a dog}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ indexValue, text ] = split(arg, 2);

    indexValue = await parseValue(context, tag, indexValue);
    text = await parseValue(context, tag, text);

    tag.text += text.indexOf(indexValue);

    return true;
  },

  [TagFunctions.STRING_JSONIFY]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {jsonify:text}

    tag.text += JSON.stringify(arg);
    return true;
  },

  [TagFunctions.STRING_ONE_OF]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {oneof:choices1|choice2|choice3|...}
  
    if (!arg) {
      return false;
    }

    const [ value, ...choices ] = split(arg);
    if (!value || !choices.length) {
      return true;
    }

    {
      const insensitive = value.toLowerCase();
      for (let choice of choices) {
        if (choice.toLowerCase().includes(insensitive)) {
          tag.text += choice;
          return true;
        }
      }
    }

    const search = new MiniSearch({
      fields: ['id'],
      storeFields: ['id'],
      searchOptions: {
        fuzzy: true,
        prefix: true,
      },
    });
    // minisearch throws on duplicate ids, and repeated choices are valid tagscript. indexing is synchronous, 200k
    // choices (an argument built with {repeat}) blocked the bot for a third of a second per call
    search.addAll([...new Set(choices)].slice(0, MAX_ONE_OF_FUZZY_CHOICES).map((id) => ({id})));

    const results = search.search(value);
    if (results.length) {
      tag.text += results[0].id!;
    }

    return true;
  },

  [TagFunctions.STRING_LENGTH]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {len:text}

    tag.text += arg.length;
    return true;
  },

  [TagFunctions.STRING_LOWER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {lower:text}

    tag.text += arg.toLowerCase();
    return true;
  },

  [TagFunctions.STRING_MARKUP_BOLD]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupbold:text}

    tag.text += Markup.bold(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_CODEBLOCK]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupcodeblock:text}
  
    tag.text += Markup.codeblock(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_CODESTRING]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupcodestring:text}

    tag.text += Markup.codestring(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_ESCAPE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupescape:text}

    tag.text += Markup.escape.all(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_HEADER_BIG]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupheaderbig:text}

    tag.text += Markup.headerBig(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_HEADER_MEDIUM]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupheadermedium:text}

    tag.text += Markup.headerMedium(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_HEADER_SMALL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupheadersmall:text}

    tag.text += Markup.headerSmall(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_ITALICS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupitalics:text}
  
    tag.text += Markup.italics(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_LIST_DOTTED]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markuplistdotted:text|text|...}

    tag.text += split(arg).map((x) => {
      return Markup.list(x);
    }).join('\n');

    return true;
  },

  [TagFunctions.STRING_MARKUP_LIST_NUMBERED]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markuplistnumbered:text|text|...}

    tag.text += split(arg).map((x, i) => {
      return Markup.list(x, {ordered: i + 1});
    }).join('\n');
  
    return true;
  },

  [TagFunctions.STRING_MARKUP_QUOTE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupquote:text}

    tag.text += Markup.quote(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_SPOILER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupspoiler:text}

    tag.text += Markup.spoiler(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_STRIKE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupstrike:text}

    tag.text += Markup.strike(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_SUBTEXT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupsubtext:text}

    tag.text += Markup.subtext(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_TIME]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markuptime:timestamp?|format?}
    // {markuptime:RELATIVE}
    // {markuptime:1700000000000|R}

    let format: MarkupTimestampStyles | undefined;
    let timestamp: string = '';
    if (arg.length) {
      format = parseMarkupTimestampStyle(arg);
      if (format) {
        // only the format was given
      } else if (arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
        const parts = split(arg);

        const suspectedFormat = parts.pop()!;
        format = parseMarkupTimestampStyle(suspectedFormat);
        if (!format) {
          parts.push(suspectedFormat);
        }
        timestamp = parts.join(TagSymbols.SPLITTER_ARGUMENT).trim();
      } else {
        timestamp = arg.trim();
      }
    }

    let date: Date;
    if (!timestamp) {
      date = new Date();
    } else if (/^-?[0-9]+$/.test(timestamp)) {
      // milliseconds
      date = new Date(parseInt(timestamp));
    } else {
      // date string
      date = new Date(timestamp);
    }

    if (isNaN(date.getTime())) {
      return false;
    }

    tag.text += Markup.timestamp(date, format);
    return true;
  },

  [TagFunctions.STRING_MARKUP_UNDERLINE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupunderline:text}

    tag.text += Markup.underline(arg);
    return true;
  },

  [TagFunctions.STRING_MARKUP_URL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {markupurl:text|url|comment?}

    let [ text, url, comment ] = split(arg, 3);

    tag.text += Markup.url(text, url, comment);
    return true;
  },

  [TagFunctions.STRING_REPEAT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {repeat:50|lol}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    const [ amountText, ...value ] = split(arg);
    const amount = parseInt(amountText.trim());
    // `repeat()` throws a RangeError on negatives
    if (isNaN(amount) || amount < 0) {
      return false;
    }

    const text = value.join(TagSymbols.SPLITTER_ARGUMENT).trim();

    const maxTextLength = getMaxTextLength(context, tag);
    if (maxTextLength < (text.length * amount) + tag.text.length) {
      throw new TagError(tag.translate('tagscript.text_exceeded_bytes', {max: maxTextLength}));
    }
    tag.text += text.repeat(amount);

    return true;
  },

  [TagFunctions.STRING_REPLACE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {replace:regex|with|in}
    // {replace:(cake\|josh)|tom|cake went with josh to the store}
    // {replace:"|in:"help"|with:'}
    // {replace:"|with:'|in:"help"}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ regex, part1, ...part2s ] = split(arg);
    if (regex === undefined || part1 === undefined || !part2s.length) {
      return false;
    }

    let part2 = part2s.join(TagSymbols.SPLITTER_ARGUMENT);

    let replaceWith = '';
    let source = '';

    if (part1.startsWith('with:')) {
      replaceWith = part1.slice(5);
      source = part2;
    } else if (part2.startsWith('with:')) {
      replaceWith = part2.slice(5);
      source = part1;
    } else {
      replaceWith = part1;
      source = part2;
    }
    if (source.startsWith('in:')) {
      source = source.slice(3);
    }

    regex = regex.trim();
    if (isLiteralReplace(regex, replaceWith)) {
      // join builds the whole string right away (unlike the rope `replace` makes), so check the size before it does
      const parts = source.split(regex);
      const length = source.length + (parts.length - 1) * (replaceWith.length - regex.length);
      const maxTextLength = getMaxTextLength(context, tag);
      if (maxTextLength < tag.text.length + length) {
        throw new TagError(tag.translate('tagscript.text_exceeded_bytes', {max: maxTextLength}));
      }
      tag.text += parts.join(replaceWith);
      return true;
    }

    // an empty regex matches between every character, so a 20k source and 20k replacement made a 400m character
    // string in a few ms. it's only a rope until something flattens it, so check the length before keeping it
    const replaced: string = await withSyncTimeBudget(context, tag, () => {
      try {
        return runRegexScript<string>(REGEX_REPLACE_SCRIPT, {regex, replaceWith, source}, tag.limits.MAX_TIME_REGEX);
      } catch {
        throw new TagError(tag.translate('tagscript.text_replacing_errored_or_timed_out'));
      }
    });
    appendTagText(context, tag, replaced);

    return true;
  },

  [TagFunctions.STRING_REVERSE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {reverse:text}

    // by code point, `split('')` cut emojis (surrogate pairs) in half
    tag.text += Array.from(arg).reverse().join('');
    return true;
  },

  [TagFunctions.STRING_SUB]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {substring:text|start}
    // {substring:text|start|end}

    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    const [ text, startText, endText ] = split(arg, 3);
    if (!text || !startText) {
      return false;
    }

    const start = parseInt(await parseValue(context, tag, startText));
    if (isNaN(start)) {
      return false;
    }

    let end: number | undefined;
    if (endText !== undefined) {
      end = await parseInt(await parseValue(context, tag, endText));
      if (isNaN(end)) {
        return false;
      }
    }

    const parsedText = await parseValue(context, tag, text);
    tag.text += parsedText.substring(start, end);

    return true;
  },

  [TagFunctions.STRING_TRANSLATE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // translate some text
    // {translate:TEXT|LANGUAGE?}
    // {translate:cake}
    // {translate:cake|russian}

    increaseNetworkRequests(tag);

    if (arg.length) {
      const parts = split(arg);

      let text: string;

      let language: GoogleLocales;
      if (2 <= parts.length) {
        const suspectedLanguage = parts.pop()!;
        try {
          language = await Parameters.locale(suspectedLanguage, context);
        } catch(error) {
          parts.push(suspectedLanguage);
          language = await Parameters.locale('', context);
        }

        text = parts.join(TagSymbols.SPLITTER_ARGUMENT).trim();
      } else {
        language = await Parameters.locale('', context);
        text = parts[0]!;
      }

      if (text) {
        try {
          const { translated_text: translatedText } = await withDeadline(context, tag, () => googleTranslate(context, {text: withRealNewlines(text), to: language}));
          tag.text += translatedText.trim();
        } catch(error) {

        }
      }
    }

    return true;
  },

  [TagFunctions.STRING_UPPER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {upper:text}

    tag.text += arg.toUpperCase();
    return true;
  },

  [TagFunctions.STRING_URL_ENCODE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {url:text}

    tag.text += encodeURIComponent(arg);
    return true;
  },

  [TagFunctions.TAG]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tag:tag_id|arguments}

    let [ tagId, tagArguments ] = split(arg, 2);
    tagId = tagId.trim();
    tagArguments = tagArguments || '';
    if (!tagId || !isSnowflake(tagId)) {
      throw new TagError(tag.translate('tagscript.invalid_tag_id'));
    }

    // ignore tag executions in code and componentjson
    if (tag.variables[PrivateVariables.IS_FROM_CHILD_PARSING]) {
      return false;
    }

    increaseTagExecutions(tag);
    increaseNetworkRequests(tag);

    try {
      const { communityId, userId } = await resolveTagContextIds(context, tag);
      const fetchedTag = await withDeadline(context, tag, () => fetchTagId(context, tagId));

      const isAllowed = (
        fetchedTag.is_on_directory
        || (!!communityId && fetchedTag.community_id === communityId)
        || (
          !fetchedTag.community_id
          && (
            (!!(context.metadata && context.metadata.tag) && fetchedTag.user.id === context.metadata.tag.user.id)
            || (!communityId && fetchedTag.user.id === userId)
          )
        )
      );

      if (!isAllowed) {
        throw new TagError(tag.translate('tagscript.cannot_call_this_tag'));
        return false;
      }

      await increaseUsage(context, fetchedTag);

      const oldTag = context.metadata && context.metadata.tag;

      const oldVariables = Object.assign({}, tag.variables);
      const variables = Object.create(null);
      if (oldTag && oldTag.id === fetchedTag.id) {
        Object.assign(variables, oldVariables);
      } else {
        // only the ones that are set, copying unset ones (`error`, `idx`, `valuex`) made keys holding `undefined` that
        // `{get:idx|default}` found and printed as `undefined`, in this tag and in the caller after it
        for (let storedKey of Object.values(PrivateVariables)) {
          if (storedKey in tag.variables) {
            variables[storedKey] = tag.variables[storedKey];
          }
        }
        // a copy, `{settings}` in someone else's tag used to change ours (the AI personality, components usable by
        // everyone on our message). Results stay shared, they hold this run's limits (one report, one created tag)
        variables[PrivateVariables.SETTINGS] = Object.assign({}, tag.variables[PrivateVariables.SETTINGS]);
      }
      variables[PrivateVariables.ARGS_STRING] = tagArguments;
      variables[PrivateVariables.ARGS] = Parameters.stringArguments(tagArguments);
      // the called tag is a user's tag, even if NotSoAI called it
      variables[PrivateVariables.IS_FROM_AI] = 0;

      if (context.metadata && context.metadata.tag) {
        variables[PrivateVariables.PARENT_TAG_ID] = context.metadata.tag.id;
      }

      if (context.metadata) {
        context.metadata.tag = fetchedTag;
      }

      // always restore the calling tag, even if the called tag errors (like inside of {iferror})
      // otherwise storage functions after this would read/write the called tag's storage
      try {
        const tagContent = (fetchedTag.reference_tag) ? fetchedTag.reference_tag.content : fetchedTag.content;
        const argParsed = await parse(context, tagContent, tagArguments, variables, tag.context, tag.limits, tag.files, true, {
          unescapeText: tag.unescapesText,
        });
        normalizeTagResults(tag, argParsed);

        if (oldTag && oldTag.id === fetchedTag.id) {
          Object.assign(tag.variables, argParsed.variables);
        } else {
          for (let storedKey of Object.values(PrivateVariables)) {
            if (storedKey === PrivateVariables.SETTINGS) {
              continue;
            }
            if (storedKey in argParsed.variables) {
              (tag.variables as any)[storedKey] = argParsed.variables[storedKey];
            } else {
              delete (tag.variables as any)[storedKey];
            }
          }
        }
      } catch(error) {
        // keep whatever limits the called tag used up, `parse` uses the same `variables` object we gave it
        for (let storedKey of TAG_LIMIT_VARIABLES) {
          if (storedKey in variables) {
            tag.variables[storedKey] = variables[storedKey];
          }
        }
        throw error;
      } finally {
        tag.variables[PrivateVariables.ARGS_STRING] = oldVariables[PrivateVariables.ARGS_STRING];
        tag.variables[PrivateVariables.ARGS] = oldVariables[PrivateVariables.ARGS];
        tag.variables[PrivateVariables.PARENT_TAG_ID] = oldVariables[PrivateVariables.PARENT_TAG_ID];
        tag.variables[PrivateVariables.IS_FROM_AI] = oldVariables[PrivateVariables.IS_FROM_AI];

        if (context.metadata) {
          context.metadata.tag = oldTag;
        }
      }
    } catch(error) {
      throw error;
      return false;
    }

    return true;
  },

  [TagFunctions.TAG_CONTENT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tagcontent}

    if (context.metadata && context.metadata.tag) {
      const currentTag = context.metadata.tag;
      tag.text += (currentTag.reference_tag) ? currentTag.reference_tag.content : currentTag.content;
    }

    return true;
  },

  [TagFunctions.TAG_CREATE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tag.create:name|content}
    // only NotSoAI can use this, in its own reply (not a button it made), saves a new tag for the command user here
    // the content is parsed like any argument, so NotSoAI wraps code in {ignore:} to save it instead of running it

    if (!await canChangeAIMemory(context, tag, TagFunctions.TAG_CREATE, arg)) {
      return false;
    }

    const [ nameText, content ] = split(arg, 2);
    const name = Parameters.tagName(nameText || '').trim().toLowerCase();
    if (!name || !content || !content.trim()) {
      throw new TagError('A tag needs a name and content');
    }
    // the api's limits, checked here so the error says which one
    if (MAX_AI_TAG_NAME_LENGTH < name.length) {
      throw new TagError(`Tag names can only be ${MAX_AI_TAG_NAME_LENGTH} characters long`);
    }
    if (MAX_AI_TAG_CONTENT_LENGTH < content.length) {
      throw new TagError(`Tag content can only be ${MAX_AI_TAG_CONTENT_LENGTH} characters long`);
    }

    const results = tag.variables[PrivateVariables.RESULTS];
    if (results[TagFunctions.TAG_CREATE]) {
      throw new TagError('NotSoAI can only create one tag per message');
    }

    increaseAPIManipulations(tag);
    increaseNetworkRequests(tag, 2);

    const { communityId } = await resolveTagContextIds(context, tag);
    // only new tags, one that already exists here (even the user's own) is left alone so a reply can't overwrite it
    let exists = false;
    try {
      const existing = await withDeadline(context, tag, () => fetchTag(context, {communityId, name}));
      exists = !existing.is_on_directory;
    } catch(error) {
      if (!error.response || error.response.statusCode !== 404) {
        throw error;
      }
    }
    if (exists) {
      throw new TagError(`A tag named \`${name}\` already exists in this server, pick another name`);
    }

    const created = await withDeadline(context, tag, () => putTag(context, {communityId, content: withRealNewlines(content), name}));
    results[TagFunctions.TAG_CREATE] = created.id;
    tag.text += created.name;

    return true;
  },

  [TagFunctions.TAG_DELETE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tag.delete:name}
    // only NotSoAI can use this, in its own reply (not a button it made), deletes one of the command user's own tags here

    if (!await canChangeAIMemory(context, tag, TagFunctions.TAG_DELETE, arg, {deferConfirm: true})) {
      return false;
    }

    if (!arg.trim()) {
      return true;
    }

    increaseNetworkRequests(tag, 2);

    const found = await fetchAIOwnTag(context, tag, arg);
    if (!await confirmAIDestructive(context, tag, TagFunctions.TAG_DELETE, found.name)) {
      return false;
    }
    await withDeadline(context, tag, () => deleteTag(context, {communityId: found.community_id || undefined, name: found.name}));
    tag.text += String(true);

    return true;
  },

  [TagFunctions.TAG_EDIT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tag.edit:name|content}
    // only NotSoAI can use this, in its own reply (not a button it made), replaces one of the command user's own tags'
    // content here. the content is parsed like {tag.create}'s, so NotSoAI wraps code in {ignore:}

    if (!await canChangeAIMemory(context, tag, TagFunctions.TAG_EDIT, arg)) {
      return false;
    }

    const [ nameText, content ] = split(arg, 2);
    if (!content || !content.trim()) {
      throw new TagError('A tag edit needs a name and the new content');
    }
    if (MAX_AI_TAG_CONTENT_LENGTH < content.length) {
      throw new TagError(`Tag content can only be ${MAX_AI_TAG_CONTENT_LENGTH} characters long`);
    }

    increaseNetworkRequests(tag, 2);

    const found = await fetchAIOwnTag(context, tag, nameText || '');
    // an alias would turn into a regular tag, `tag edit` asks about that so this doesn't
    if (found.reference_tag) {
      throw new TagError(`\`${found.name}\` is an alias of \`${found.reference_tag.name}\`, edit that tag instead`);
    }
    // PUT /tags upserts by name in the tag's own server
    const edited = await withDeadline(context, tag, () => putTag(context, {communityId: found.community_id || undefined, content: withRealNewlines(content), name: found.name}));
    tag.text += edited.name;

    return true;
  },

  [TagFunctions.TAG_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tagid}
  
    if (context.metadata && context.metadata.tag) {
      tag.text += context.metadata.tag.id;
    }
  
    return true;
  },

  [TagFunctions.TAG_NAME]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tagname}

    if (context.metadata && context.metadata.tag) {
      tag.text += context.metadata.tag.name;
    }

    return true;
  },

  [TagFunctions.TAG_OWNER_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {tagownerid}

    if (context.metadata && context.metadata.tag) {
      tag.text += context.metadata.tag.user.discord_id || '';
    }

    return true;
  },

  [TagFunctions.TEXT]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {text:https://google.com}

    const url = await Parameters.url(arg.trim(), context);
    increaseNetworkRequests(tag);

    try {
      const maxFileSize = context.maxAttachmentSize;
      const response = await withDeadline(context, tag, () => utilitiesFetchText(context, {maxFileSize, url}));

      const text = await response.text();
      appendTagText(context, tag, text);

    } catch(error) {
      log.debug(error);
      throw error;
    }

    return true;
  },

  [TagFunctions.TEXT_FROM_HTML]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {textfromhtml:https://google.com}

    const url = await Parameters.url(arg.trim(), context);
    increaseNetworkRequests(tag);

    try {
      const maxFileSize = context.maxAttachmentSize;
      const response = await withDeadline(context, tag, () => utilitiesFetchText(context, {
        maxFileSize,
        stripHtml: true,
        url,
      }));

      const text = await response.text();
      appendTagText(context, tag, text);
    } catch(error) {
      log.debug(error);
      throw error;
    }

    return true;
  },

  [TagFunctions.TIME_UNIX]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {unix}
    // {unix:time string}

    if (arg) {
      try {
        const result = Parameters.nlpTimestamp(arg, context);
        tag.text += result.start.getTime();
      } catch(error) {
        
      }
    } else {
      tag.text += Date.now();
    }

    return true;
  },

  [TagFunctions.TIME_UNIX_FROM_SNOWFLAKE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {unixsnowflake:SNOWFLAKE}

    if (arg) {
      // it's `BigInt(arg)` inside, which throws a SyntaxError on anything that isn't a number
      try {
        tag.text += Snowflake.timestamp(arg.trim());
      } catch(error) {
        return false;
      }
    }

    return true;
  },

  [TagFunctions.TIME_UNIX_SECONDS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {unixs}
    // {unixs:time string}

    if (arg) {
      try {
        const result = Parameters.nlpTimestamp(arg, context);
        tag.text += Math.floor(result.start.getTime() / 1000);
      } catch(error) {
        
      }
    } else {
      tag.text += Math.floor(Date.now() / 1000);
    }

    return true;
  },

  [TagFunctions.TRANSCRIBE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // transcribe an audio/video clip
    // {transcribe:URL?}

    increaseNetworkRequests(tag);

    let url = await lastAudioOrVideoUrl(arg.trim(), context);
    if (!url) {
      const fallbackFunction = tag.variables[PrivateVariables.SETTINGS][TagSettings.MEDIA_AV_FALLBACK];
      if (fallbackFunction && fallbackFunction in ScriptTags) {
        const textCache = tag.text;

        tag.text = '';
        try {
          await ScriptTags[fallbackFunction](context, arg, tag);
          url = tag.text;
        } finally {
          // a fallback that throws (inside of {iferror}) left everything printed before it gone
          tag.text = textCache;
        }
      }
    }

    if (url) {
      try {
        const { duration, languages, text } = await withDeadline(context, tag, () => mediaAVToolsTranscribe(context, {url}));
        if (text) {
          tag.text += text;
        }
      } catch(error) {

      }
    }

    return true;
  },

  [TagFunctions.TRAVERSE_JSON]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {traversejson:string|json}
    // {traversejson:cake[0].test|{"cake":[{"test":"a"}]}}
  
    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    const [ path, text ] = split(arg, 2);
    if (!path || !text) {
      return false;
    }

    try {
      const object = JSON.parse(text);
      const result = traverseJSON(object, path);
      if (result !== undefined) {
        tag.text += (typeof(result) === 'object') ? JSON.stringify(result) : result;
      }
    } catch(error) {
      return false;
    }

    return true;
  },

  [TagFunctions.TYPE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {type:type|variable|default?}
    // {type:number|asd|0}
  
    if (!arg.includes(TagSymbols.SPLITTER_ARGUMENT)) {
      return false;
    }

    let [ type, text, defaultValue ] = split(arg, 3);
    if (!type) {
      return false;
    }

    switch (type.toLowerCase()) {
      case 'float': {
        let value = parseFloat(text);
        if (isNaN(value)) {
          if (!defaultValue) {
            return true;
          }
          value = parseFloat(defaultValue);
        }
        if (isNaN(value)) {
          return false;
        }
        tag.text += value;
      }; break;
      case 'number': {
        let value = parseInt(text);
        if (isNaN(value)) {
          if (!defaultValue) {
            return true;
          }
          value = parseInt(defaultValue);
        }
        if (isNaN(value)) {
          return false;
        }
        tag.text += value;
      }; break;
      default: {
        return false;
      };
    }
  
    return true;
  },

  [TagFunctions.USER_AVATAR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {useravatar}
    // {useravatar:user}
  
    if (arg) {
      increaseNetworkRequests(tag);
      const memberOrUser = await findMemberOrUser(arg, context);
      if (memberOrUser) {
        if (memberOrUser instanceof Structures.Member) {
          tag.text += memberOrUser.user.avatarUrlFormat({size: 1024});
        } else {
          tag.text += memberOrUser.avatarUrlFormat({size: 1024});
        }
      }
    } else {
      tag.text += getTargetUser(context, tag).avatarUrlFormat({size: 1024});
    }
  
    return true;
  },

  [TagFunctions.USER_DISCRIMINATOR]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {discrim}
    // {discrim:user}

    if (arg) {
      increaseNetworkRequests(tag);
      const user = await findMemberOrUser(arg, context);
      if (user) {
        tag.text += user.discriminator;
      }
    } else {
      tag.text += getTargetUser(context, tag).discriminator;
    }

    return true;
  },

  [TagFunctions.USER_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {id}
    // {id:user}

    if (arg) {
      increaseNetworkRequests(tag);
      const user = await findMemberOrUser(arg, context);
      if (user) {
        tag.text += user.id;
      }
    } else {
      tag.text += getTargetUser(context, tag).id;
    }

    return true;
  },

  [TagFunctions.USER_MENTION]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {mention}
    // {mention:user}
  
    if (arg) {
      increaseNetworkRequests(tag);
      const user = await findMemberOrUser(arg, context);
      if (user) {
        tag.text += user.mention;
      }
    } else {
      tag.text += getTargetUser(context, tag).mention;
    }
    return true;
  },

  [TagFunctions.USER_NAME]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {name}
    // {name:user}
  
    if (arg) {
      increaseNetworkRequests(tag);
      const user = await findMemberOrUser(arg, context);
      if (user) {
        tag.text += user.username;
      }
    } else {
      tag.text += getTargetUser(context, tag).username;
    }
  
    return true;
  },

  [TagFunctions.USER_NICK]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {nick}
    // {nick:user}
  
    if (arg) {
      increaseNetworkRequests(tag);
      const user = await findMemberOrUser(arg, context);
      if (user) {
        tag.text += user.name;
      }
    } else {
      const member = getTargetMember(context, tag);
      tag.text += (member) ? member.name : context.user.name;
    }
  
    return true;
  },

  [TagFunctions.USER_RANDOM]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {randuser}

    // make sure guild is ready `Guild.ready` before getting a random member
    if (context.guild) {
      if (!context.guild.isReady) {
        // a guild too big to load in full picks from the members we have cached
        await requestAllGuildMembers(context.guild);
      }
      const member = randomFromIterator<Structures.Member>(context.guild.members.length, context.guild.members.values());
      tag.text += member.name;
    } else {
      // is dm
      const user = randomFromArray<Structures.User>([context.user, context.client.user as Structures.User]);
      tag.text += user.name;
    }
    return true;
  },

  [TagFunctions.USER_RANDOM_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {randuserid}

    // make sure guild is ready `Guild.ready` before getting a random member
    if (context.guild) {
      if (!context.guild.isReady) {
        // a guild too big to load in full picks from the members we have cached
        await requestAllGuildMembers(context.guild);
      }
      const member = randomFromIterator<Structures.Member>(context.guild.members.length, context.guild.members.values());
      tag.text += member.id;
    } else {
      // is dm
      const user = randomFromArray<Structures.User>([context.user, context.client.user as Structures.User]);
      tag.text += user.id;
    }
    return true;
  },

  [TagFunctions.USER_RANDOM_ONLINE]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {randonline}

    // all online users are already in cache pretty sure
    if (context.guild) {
      // no presences cached (no presence intent, or everyone offline) used to crash on `undefined`, use the invoker
      const online = context.guild.members.filter((member) => !!member.presence);
      const member = (online.length) ? randomFromArray<Structures.Member>(online) : (context.member || context.user);
      tag.text += member.name;
    } else {
      // is dm
      const user = randomFromArray<Structures.User>([context.user, context.client.user as Structures.User]);
      tag.text += user.name;
    }
    return true;
  },

  [TagFunctions.USER_RANDOM_ONLINE_ID]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {randonlineid}

    // all online users are already in cache pretty sure
    if (context.guild) {
      // no presences cached (no presence intent, or everyone offline) used to crash on `undefined`, use the invoker
      const online = context.guild.members.filter((member) => !!member.presence);
      const member = (online.length) ? randomFromArray<Structures.Member>(online) : (context.member || context.user);
      tag.text += member.id;
    } else {
      // is dm
      const user = randomFromArray<Structures.User>([context.user, context.client.user as Structures.User]);
      tag.text += user.id;
    }
    return true;
  },

  [TagFunctions.USER_RANDOM_ONLINE_TAG]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {randonlinetag}

    // all online users are already in cache pretty sure
    if (context.guild) {
      // no presences cached (no presence intent, or everyone offline) used to crash on `undefined`, use the invoker
      const online = context.guild.members.filter((member) => !!member.presence);
      const member = (online.length) ? randomFromArray<Structures.Member>(online) : (context.member || context.user);
      tag.text += member.toString();
    } else {
      // is dm
      const user = randomFromArray<Structures.User>([context.user, context.client.user as Structures.User]);
      tag.text += user.toString();
    }
    return true;
  },

  [TagFunctions.USER_RANDOM_TAG]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {randusertag}

    // make sure guild is ready `Guild.ready` before getting a random member
    if (context.guild) {
      if (!context.guild.isReady) {
        // a guild too big to load in full picks from the members we have cached
        await requestAllGuildMembers(context.guild);
      }
      const member = randomFromIterator<Structures.Member>(context.guild.members.length, context.guild.members.values());
      tag.text += member.toString();
    } else {
      // is dm
      const user = randomFromArray<Structures.User>([context.user, context.client.user as Structures.User]);
      tag.text += user.toString();
    }
    return true;
  },

  [TagFunctions.USER_STATUS]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {userstatus}
    // {userstatus:user}

    if (arg) {
      increaseNetworkRequests(tag);
      const memberOrUser = await findMemberOrUser(arg, context);
      if (memberOrUser && memberOrUser instanceof Structures.Member) {
        const presence = memberOrUser.presence;
        tag.text += (presence) ? presence.status : 'offline';
      }
    } else {
      const member = getTargetMember(context, tag);
      if (member) {
        const presence = member.presence;
        tag.text += (presence) ? presence.status : 'offline';
      }
    }

    return true;
  },

  [TagFunctions.USER_TAG]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {usertag}
    // {usertag:user}

    if (arg) {
      increaseNetworkRequests(tag);
      const user = await findMemberOrUser(arg, context);
      if (user) {
        tag.text += user.toString();
      }
    } else {
      tag.text += getTargetUser(context, tag).toString();
    }
    return true;
  },

  [TagFunctions.VARIABLES]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {variables}

    tag.text += JSON.stringify(tag.variables);

    return true;
  },

  [TagFunctions.VARIABLES_CHANNEL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {variableschannel}

    const tagId = getStorageTagId(context);
    const storage = (tagId) ? await fetchTagStorage(context, tag, tagId) : null;
    tag.text += JSON.stringify((storage) ? storage.channel : {});

    return true;
  },

  [TagFunctions.VARIABLES_GLOBAL]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {variablesglobal}

    const tagId = getStorageTagId(context);
    const storage = (tagId) ? await fetchTagStorage(context, tag, tagId) : null;
    tag.text += JSON.stringify((storage) ? storage.global : {});

    return true;
  },

  [TagFunctions.VARIABLES_SERVER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {variablesserver}

    const tagId = getStorageTagId(context);
    const storage = (tagId) ? await fetchTagStorage(context, tag, tagId) : null;
    tag.text += JSON.stringify((storage) ? storage.server : {});

    return true;
  },

  [TagFunctions.VARIABLES_USER]: async (context: Command.Context | Interaction.InteractionContext, arg: string, tag: TagResult): Promise<boolean> => {
    // {variablesuser}

    const tagId = getStorageTagId(context);
    const storage = (tagId) ? await fetchTagStorage(context, tag, tagId) : null;
    tag.text += JSON.stringify((storage) ? storage.user : {});

    return true;
  },
});
