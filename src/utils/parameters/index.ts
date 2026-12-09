import * as chrono from 'chrono-node';
import { onlyEmoji } from 'emoji-aware';

import { Command, Interaction, Structures } from 'detritus-client';
import {
  ChannelTypes,
  Locales as DiscordLocales,
  LocalesText as DiscordLocalesText,
  DiscordRegexNames,
} from 'detritus-client/lib/constants';
import { ComponentContext, Markup, getFirstArgument, parseMentionsInText, regex as discordRegex } from 'detritus-client/lib/utils';
import { Endpoints as DiscordEndpoints } from 'detritus-client-rest';
import { Timers } from 'detritus-utils';

import * as juration from 'juration';
import MiniSearch from 'minisearch';
import * as moment from 'moment';
import 'moment-timezone';

import CommunitySettingsStore from '../../stores/communitysettings';
import { getServerPremiumUsers } from '../../stores/premiumservers';
import SavedFontsStore from '../../stores/savedfonts';
import TagCustomCommandStore from '../../stores/tagcustomcommands';
import UserStore from '../../stores/users';
import UserSettingsStore from '../../stores/usersettings';

import {
  fetchTag,
  fetchTagId,
  fetchTagsDirectory,
  fetchUserVoices,
  searchDuckDuckGoImages,
  searchGoogleImages,
  utilitiesMLImagine,
} from '../../api';
import { CDN, CUSTOM } from '../../api/endpoints';
import { RestResponsesRaw } from '../../api/types';
import { captureCommandError } from '../../sentry';
import {
  FOUR_CHAN_BOARDS_NSFW,
  FourChanBoards,
  GoogleLocales,
  GoogleLocalesText,
  MEDIA_HISTORY_LIMIT,
  MediaMemeFonts,
  MediaMemeFontsToText,
  TimezoneSearchPreferences,
  TimezonesToText,
  TTSVoices,
  TTSVoicesToText,
  UserSettingsFallbacksMediaImageTypes,
  UserFlags,
  MAX_PIPE_COMMANDS,
  PIPEABLE_COMMAND_CATEGORIES,
  TTS_VOICES,
} from '../../constants';
import {
  DefaultParameters,
  TagFormatter,
  durationToMilliseconds,
  createDiscordLinkError,
  fetchMemberOrUserById,
  fetchMessageFromJumpLink,
  fetchMessageLinkForMedia,
  findFileUrlInMessage,
  findLinkedMessageTextUrl,
  findMediaUrlInEmbed,
  findMediaUrlInMessage,
  findMediaUrlsInMessage,
  findMediaUrlInMessages,
  findMediaUrlsInMessages,
  findMemberByChunkText,
  findMembersByChunkText,
  findUrlInMessages,
  findUrlsInMessages,
  getRecentCachedChannelMessages,
  getOrFetchRealUrl,
  getOrFetchRealUrls,
  getOrRefreshAttachmentUrl,
  getTimezoneAbbreviation,
  getTimezoneFromContext,
  isDiscordNonMediaLink,
  isFileAttachment,
  isSnowflake,
  jobWaitForResult,
  parseDiscordMessageLink,
  parseTagDirectoryUrl,
  searchTimezones,
  toCodePointForTwemoji,
  validateUrl,
  FindMediaUrlOptions,
} from '../../utils';

import { getCachedTranslator } from '../i18n';

import * as AutoComplete from './autocomplete';
import * as ContextMenu from './context-menu';
import * as Prefixed from './prefixed';
import * as Slash from './slash';
import { SAVED_FONT_NAME, normalizeSavedFontName } from './fonts';
import { DiscordLinkError, SelectedMediaKindError, UserError } from '../errors';
import { findSelectedMediaUrls, findSelectedText, getSelectedMessage, markSelectedMediaUsed } from '../selectedmedia';

export { AutoComplete, ContextMenu, Prefixed, Slash };

export * from './fonts';
export * from './prefixed';


// the replied to message can be deleted or in a channel we can't read, treat that as no reply instead of erroring
async function fetchReplyMessage(context: Command.Context): Promise<Structures.Message | null> {
  const { messageReference } = context.message;
  if (messageReference && messageReference.messageId) {
    if (messageReference.message) {
      return messageReference.message;
    }
    try {
      return await context.rest.fetchMessage(messageReference.channelId, messageReference.messageId);
    } catch(error) {

    }
  }
  return null;
}



const ARRAY_OF_FLOATS_REGEX = /-?\d*\.?\d+(?:[eE][-+]?\d+)?/g;

export function arrayOfFloats(value: string, context?: Command.Context | Interaction.InteractionContext): Array<number> | null {
  const floats: Array<number> = [];
  if (value) {
    const matches = value.match(ARRAY_OF_FLOATS_REGEX);
    if (matches) {
      for (let match of matches) {
        const number = parseFloat(match);
        if (isNaN(number)) {
          throw new UserError(getCachedTranslator(context).translate('params.invalid_float'));
        }
        floats.push(number);
      }
    }
  }
  return (floats.length) ? floats : null;
}


export function days(value: string): number {
  let days: number;
  if (isNaN(value as any)) {
    days = Math.round(moment.duration(seconds(value), 'seconds').asDays());
  } else {
    days = parseInt(value);
  }
  return days;
}


const COORDINATE_REGEX = /[\(]?(-?\d*\.?\d+|\d)(?:\s*,\s*(-?\d*\.?\d+|\d))?[\)]?/g;

export function hueCurveCoordinates(value: string, context?: Command.Context | Interaction.InteractionContext): Array<[number, number]> | null {
  const coordinates: Array<[number, number]> = [];
  if (value) {
    for (let match of value.matchAll(COORDINATE_REGEX)) {
      let x = 0;
      let y = 0;
      if (match[2]) {
        x = parseFloat(match[1]);
        y = parseFloat(match[2]);
      } else {
        y = parseFloat(match[1]);
      }
      if (isNaN(x) || isNaN(y)) {
        throw new UserError(getCachedTranslator(context).translate('params.invalid_coordinate'));
      }
      coordinates.push([x, y]);
    }
  }
  return (coordinates.length) ? coordinates : null;
}


// a 4chan board id from what was typed: `/G/`, ` g ` and `technology` (its title) are all `g`. Exact matches only, a fuzzy
// one would quietly search some other board. Nothing typed is a random board (the formatter), the api still checks it
export function fourChanBoard(value: string, context?: Command.Context | Interaction.InteractionContext): string | null {
  const text = value.trim().toLowerCase();
  if (!text) {
    return null;
  }
  // own keys only, `constructor` is `in` every object
  const id = text.replace(/\//g, '');
  if (Object.prototype.hasOwnProperty.call(FourChanBoards, id) || FOUR_CHAN_BOARDS_NSFW.has(id)) {
    return id;
  }
  // a full title, or the start of one when only one title starts with it (`fitnes`, not `vid` or `fi`)
  const title = AutoComplete.toFourChanBoardSearchText(text);
  const prefixed: Array<string> = [];
  for (let board in FourChanBoards) {
    const boardTitle = AutoComplete.toFourChanBoardSearchText(FourChanBoards[board]);
    if (boardTitle === title) {
      return board;
    }
    if (boardTitle.startsWith(title)) {
      prefixed.push(board);
    }
  }
  if (3 <= title.length && prefixed.length === 1) {
    return prefixed[0];
  }
  const suggestions = AutoComplete.searchFourChanBoards(text, 5);
  const boards = ((suggestions.length) ? suggestions : ['g', 'v', 'fit']).map((board) => {
    return Markup.codestring(AutoComplete.formatFourChanBoard(board));
  }).join(', ');
  throw new Error(getCachedTranslator(context).translate('search_4chan.unknown_board', {
    board: Markup.codestring(value.trim()),
    boards,
  }));
}


const localeGoogleSearch = new MiniSearch({
  fields: ['id', 'name'],
  storeFields: ['id', 'name'],
  searchOptions: {
    boost: {id: 2},
    fuzzy: true,
    prefix: true,
  },
});
localeGoogleSearch.addAll(Object.entries(GoogleLocalesText).map(([key, name]) => {
  return {id: key, name};
}));

export async function locale(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<GoogleLocales> {
  if (!value) {
    return await DefaultParameters.locale(context);
  }

  value = value.toLowerCase().replace(/_/g, ' ');
  if (value === 'random') {
    const locales = Object.keys(GoogleLocalesText) as Array<GoogleLocales>;
    return locales[Math.floor(Math.random() * locales.length)];
  }

  const results = localeGoogleSearch.search(value);
  if (results.length) {
    return results[0]!.id as GoogleLocales;
  }

  const locales = Object.values(GoogleLocalesText).map((locale) => {
    if (locale.includes(',')) {
      return `(\`${locale}\`)`;
    }
    return `\`${locale}\``;
  });
  throw new UserError(getCachedTranslator(context).translate('params.must_be_one_of', {choices: locales.join(', ')}));
}

// for `.help` and the commands page (see `getArgChoices`)
Object.assign(locale, {
  choices: Object.entries(GoogleLocalesText).map(([value, description]) => ({description, value})),
});


const localeDiscordSearch = new MiniSearch({
  fields: ['id', 'key', 'name'],
  storeFields: ['id'],
  searchOptions: {
    boost: {id: 2},
    fuzzy: true,
    prefix: true,
  },
});
localeDiscordSearch.addAll(Object.entries(DiscordLocales).map(([key, id]) => {
  const name = DiscordLocalesText[id] || '';
  return {id, key, name};
}));

export async function localeDiscord(value: string, context?: Command.Context | Interaction.InteractionContext): Promise<DiscordLocales | null> {
  if (!value) {
    return null;
  }

  const results = localeDiscordSearch.search(value);
  if (results.length) {
    return results[0]!.id as DiscordLocales;
  }

  const locales = Object.values(DiscordLocalesText).map((locale) => {
    if (locale.includes(',')) {
      return `(\`${locale}\`)`;
    }
    return `\`${locale}\``;
  });
  throw new UserError(getCachedTranslator(context).translate('params.must_be_one_of', {choices: locales.join(', ')}));
}


export interface NLPTimestampResult {
  content: string,
  contentTimestamp: string,
  end: Date | null,
  start: Date,
}

const customChrono = chrono.casual.clone();
customChrono.refiners.push({
  refine: (context, results) => {
    // If there is no AM/PM (meridiem) specified,
    // let all time between 1:00 - 5:00 be PM (13.00 - 17.00)
    for (let result of results) {
      // only continue if hour is specified AND meridiem is not specified
      // e.g. `next week at 5` (`next week at 5 pm` will be skipped)
      if (result.start.isCertain('hour') && !result.start.isCertain('meridiem')) {
        const hour = (result.start.get('hour') || 0);
        if (1 <= hour && hour <= 5) {
          result.start.assign('meridiem', 1);
          result.start.assign('hour', hour + 12);
        }
      }
    }
    return results;
  },
});


function mergeText(text1: string, text2: string): string {
  if (text1.endsWith(' ') && text2.startsWith(' ')) {
    return text1 + text2.slice(1);
  }
  return text1 + text2;
}

const IGNORE_WORDS = ['in', 'and', 'about', 'to', 'between'];
export function nlpTimestamp(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): NLPTimestampResult {
  let instant: Date;
  if (context) {
    if (context instanceof Interaction.InteractionContext) {
      instant = context.interaction.createdAt;
    } else {
      instant = context.message.editedAt || context.message.createdAt;
    }
  } else {
    instant = new Date();
  }

  // `.remind me in 5 minutes`, only the word "me" (this used to strip "me" off of "meeting" too)
  if (/^me(\s|$)/i.test(value)) {
    value = value.slice(2).trim();
  }

  const results = customChrono.parse(value, {
    instant,
    timezone: getTimezoneAbbreviation(getTimezoneFromContext(context)),
  }, {forwardDate: true});
  if (!results.length) {
    throw new UserError(getCachedTranslator(context).translate('params.no_time'));
  }

  /*
   - 'about elon musk in 5 days and 5 minutes' == [{text: '5 days'}, {text: '5 minutes'}]
   - 'in 5 days and 5 minutes about elon musk' == [{text: '5 days'}, {text: '5 minutes'}]
   - 'next friday at 4pm do something funny' == [{text: 'next friday at 4pm'}]
   - 'do the laundry tomorrow' == [{text: 'tomorrow'}]
   - '2d unmute me' == []
   - 'cake in 5 days about lol' == [{text: 'in 5 days'}]
  */

  let content: string = '';
  let contentTimestamp: string = '';
  let lastIndex = 0;

  const now = Date.now();

  let end = 0;
  let start = 0;
  for (let result of results) {
    const text = value.slice(lastIndex, result.index);
    lastIndex = result.index + result.text.length; // 25, 30

    if (IGNORE_WORDS.includes(text.trim())) {
      contentTimestamp += text;
    } else {
      content = mergeText(content, text);
    }
    contentTimestamp += result.text;

    // add up the time

    start += (result.start.date().getTime() - now);
    if (result.end) {
      end += (result.end.date().getTime() - now);
    }
  }
  content = mergeText(content, value.slice(lastIndex)).trim();
  contentTimestamp = contentTimestamp.trim();

  const insensitiveParts = content.toLowerCase().split(' ');
  if (IGNORE_WORDS.includes(insensitiveParts[0])) {
    content = content.slice(insensitiveParts[0].length).trim();
  }
  if (1 < insensitiveParts.length && IGNORE_WORDS.includes(insensitiveParts[insensitiveParts.length - 1])) {
    content = content.slice(0, content.length - insensitiveParts[insensitiveParts.length - 1].length).trim();
  }

  return {
    end: (end) ? new Date(instant.getTime() + end) : null,
    content,
    contentTimestamp,
    start: new Date(instant.getTime() + start),
  };
}


export interface NumberOptions {
  max?: number,
  min?: number,
}

export function number(options: NumberOptions = {}) {
  return (valueStrOrNum: number | string, context?: Command.Context | Interaction.InteractionContext): number => {
    const translate = getCachedTranslator(context).translate;
    // parseInt alone takes `5 -user @someone` as 5, so an unknown flag would silently turn into a looser command
    if (typeof(valueStrOrNum) === 'string' && !/^[-+]?\d+$/.test(valueStrOrNum.trim())) {
      throw new UserError(translate('params.value_number'));
    }
    const value = parseInt(valueStrOrNum as string);
    if (isNaN(value)) {
      throw new UserError(translate('params.value_number'));
    }
    if (options.max !== undefined && options.min !== undefined) {
      if (value < options.min || options.max < value) {
        throw new UserError(translate('params.value_between', {max: options.max, min: options.min}));
      }
    } else if (options.max !== undefined) {
      if (options.max < value) {
        throw new UserError(translate('params.value_less_than', {max: options.max}));
      }
    } else if (options.min !== undefined) {
      if (value < options.min) {
        throw new UserError(translate('params.value_more_than', {min: options.min}));
      }
    }
    return value;
  };
}


// a list of whole numbers split by commas or spaces (`1,0`, `2 3`), each checked like `number`, at most `maxAmount`
export function numbers(options: NumberOptions & {maxAmount?: number} = {}) {
  const parse = number(options);
  return (value: string, context?: Command.Context | Interaction.InteractionContext): Array<number> => {
    const pieces = (value || '').split(/[\s,]+/).filter(Boolean);
    const values = pieces.map((piece) => parse(piece, context));
    return (options.maxAmount !== undefined) ? values.slice(0, options.maxAmount) : values;
  };
}


function parseMentionsWithContext(
  context: Command.Context | Interaction.InteractionContext,
  value: string,
  message?: Structures.Message | null,
): string {
  if (!value) {
    return value;
  }
  let ctx: Structures.Message | Structures.Interaction;
  if (message) {
    ctx = message;
  } else if (context instanceof Command.Context) {
    ctx = context.message;
  } else if (context instanceof Interaction.InteractionContext) {
    ctx = context.interaction;
  } else {
    throw new Error('Unknown Context Passed');
  }
  return parseMentionsInText(ctx, value);
}


async function resolveSelectedTextCaret(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
  parseMentions: boolean,
): Promise<{resolved: boolean, value: string}> {
  if (!value || value.trim() !== '^') {
    return {resolved: false, value};
  }
  const selected = await findSelectedText(context);
  if (!selected) {
    return {resolved: false, value};
  }
  markSelectedMediaUsed(context, selected.selection);
  const text = (parseMentions) ? parseMentionsWithContext(context, selected.text, selected.message) : selected.text;
  return {resolved: true, value: text};
}


export async function parsedMentionsText(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<string> {
  const caret = await resolveSelectedTextCaret(value, context, true);
  if (caret.resolved) {
    return caret.value;
  }
  return parseMentionsWithContext(context, value);
}


// a cell of a `columns`x`rows` grid, 1-based in reading order (left to right, then top to bottom)
export interface OverlayPosition {
  cell: number,
  columns: number,
  rows: number,
}

export const OVERLAY_POSITION_MAX_GRID = 10;

// the named spots are the cells of a 3x3 grid
export const OverlayPositionNames: Record<string, number> = Object.freeze({
  topleft: 1,
  top: 2,
  topright: 3,
  left: 4,
  center: 5,
  right: 6,
  bottomleft: 7,
  bottom: 8,
  bottomright: 9,
});

// `topright`, `top-right`, `top right` or `COLUMNSxROWS:CELL` (`3x3:2`, `4x2:7`)
export function overlayPosition(
  value: string,
  context?: Command.Context | Interaction.InteractionContext,
): OverlayPosition | undefined {
  if (!value) {
    return undefined;
  }
  const translate = getCachedTranslator(context).translate;
  const text = value.toLowerCase().replace(/[\s_-]+/g, '').replace(/centre|middle/, 'center');
  if (text in OverlayPositionNames) {
    return {cell: OverlayPositionNames[text], columns: 3, rows: 3};
  }
  const match = text.match(/^(\d+)x(\d+):(\d+)$/);
  if (!match) {
    const choices = [...Object.keys(OverlayPositionNames), 'COLUMNSxROWS:CELL'].map((x) => Markup.codestring(x)).join(', ');
    throw new UserError(translate('params.must_be_one_of', {choices: `(${choices})`}));
  }
  const columns = parseInt(match[1]);
  const rows = parseInt(match[2]);
  const cell = parseInt(match[3]);
  for (let size of [columns, rows]) {
    if (size < 1 || OVERLAY_POSITION_MAX_GRID < size) {
      throw new UserError(translate('params.value_between', {max: OVERLAY_POSITION_MAX_GRID, min: 1}));
    }
  }
  if (cell < 1 || columns * rows < cell) {
    throw new UserError(translate('params.value_between', {max: columns * rows, min: 1}));
  }
  return {cell, columns, rows};
}


export function percentage(value: number | string): number {
  if (typeof(value) === 'string') {
    value = value.replace(/%/g, '');
  }
  const percentage = parseFloat(value as string);
  if (isNaN(percentage)) {
    return percentage;
  }
  // `Math.min` was missing its upper bound, so "500%" came out as 5
  return Math.max(0, Math.min(percentage / 100, 1));
}


const MAX_PHOSIMP_FILTER = 1256;

export function phosimpFilters(value: string, context?: Command.Context | Interaction.InteractionContext): Array<number> {
  if (value) {
    return value.split(' ').map((x) => x.trim()).filter((x) => x).map((x) => {
      const filter = parseInt(x);
      if (isNaN(filter)) {
        throw new UserError(getCachedTranslator(context).translate('params.phosimp_number'));
      }
      // the api's filters go from 0 to 1256 (the message said 999 and only negatives were rejected here)
      if (filter < 0 || MAX_PHOSIMP_FILTER < filter) {
        throw new UserError(getCachedTranslator(context).translate('params.phosimp_range'));
      }
      return filter;
    });
  }
  return [];
}


export interface PipingCommand {
  command: Command.Command,
  commandArgs: Record<string, any>
}

// an explicit `pipeable` wins; otherwise media categories can be piped
function isPipeableCommand(metadata: {category?: any, pipeable?: boolean}): boolean {
  if (typeof(metadata.pipeable) === 'boolean') {
    return metadata.pipeable;
  }
  return PIPEABLE_COMMAND_CATEGORIES.includes(metadata.category);
}


export async function pipingCommands(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<Array<PipingCommand>> {
  const commandClient = context.commandClient;
  if (!commandClient) {
    throw new Error('need prefix command client');
  }

  const pipers: Array<PipingCommand> = [];
  if (value) {
    const contents = value.split(';').map((x) => x.trim()).filter(Boolean);
    // more used to be dropped without a word, how many runs a job per step is checked once it's known which they are
    if (MAX_PIPE_COMMANDS < contents.length) {
      throw new UserError(getCachedTranslator(context).translate('params.pipe_too_many', {max: MAX_PIPE_COMMANDS}));
    }
    for (let content of contents) {
      const attributes = {content, prefix: ''};
      const command = await commandClient.getCommand(attributes);
      if (command && command.metadata && command.metadata.id && isPipeableCommand(command.metadata)) {
        // only while this step's args parse (its media is the pipe's), a step that fails to parse doesn't leave it on
        context.metadata = context.metadata || {};
        context.metadata.shouldSkipMediaCheck = true;
        let parsed: Awaited<ReturnType<typeof command.getArgs>>;
        try {
          parsed = await command.getArgs(attributes, context as any);
        } finally {
          context.metadata.shouldSkipMediaCheck = false;
        }
        const {errors, parsed: commandArgs} = parsed;
        if (Object.keys(errors).length) {
          throw new UserError(getCachedTranslator(context).translate('params.pipe_parse_error', {command: `\`${command.name}\``}));
        }
        pipers.push({command, commandArgs});
      } else {
        throw new UserError(getCachedTranslator(context).translate('media.pipe.not_pipeable', {command: content}));
      }
    }
  }
  const mlCount = pipers.reduce((x, y) => {
    const commandId = (y.command.metadata && y.command.metadata.id) || '';
    if (commandId.includes('tools.ml')) {
      return x + 1;
    }
    return x;
  }, 0);
  if (3 <= mlCount) {
    throw new UserError(getCachedTranslator(context).translate('params.pipe_too_many_ml'));
  }
  return pipers;
}


// a component context too, for the duration fields in the warning buttons' modals
export function seconds(value: number | string, allowFloats: boolean = false, context?: ComponentContext | Command.Context | Interaction.InteractionContext): number {
  const valueString = String(value);
  try {
    let duration = durationToMilliseconds(valueString);
    if (duration) {
      duration = duration / 1000;
    } else {
      duration = juration.parse(valueString);
    }
    return (allowFloats) ? duration : Math.floor(duration);
  } catch(error) {
    if (typeof(error) === 'string') {
      let text = error.slice(error.indexOf(':', error.indexOf(':') + 1) + 1).trim();
      if (text === 'a falsey value') {
        throw new UserError(getCachedTranslator(context).translate('params.unable_to_parse'));
      }
      if (25 < text.length) {
        text = text.slice(0, 22) + '...';
      }
      throw new UserError(getCachedTranslator(context).translate('params.time_format', {text: Markup.codestring(text)}));
    }
    throw error;
  }
}


export interface SecondsOptions {
  float?: boolean,
  negatives?: boolean,
}

export function secondsWithOptions(options: SecondsOptions = {}) {
  const allowFloats = (options.float || options.float === undefined);
  const allowNegatives = !!options.negatives;

  return (value: number | string, context?: ComponentContext | Command.Context | Interaction.InteractionContext): number => {
    const valueString = String(value).trim();
    const isNegative = (allowNegatives) ? valueString.startsWith('-') : false;

    let duration = seconds(valueString, allowFloats, context);
    if (isNegative && 0 < duration) {
      duration = -duration;
    }
    // `-5` parsed fine and went straight through for commands that don't take negatives (ban clean)
    if (!allowNegatives && duration < 0) {
      throw new UserError(getCachedTranslator(context).translate('params.time_format', {text: Markup.codestring(valueString)}));
    }

    if (allowFloats) {
      return duration;
    }
    return Math.floor(duration);
  }
}


export function snowflake(value: string, context?: Command.Context | Interaction.InteractionContext): string {
  if (!isSnowflake(value)) {
    throw new UserError(getCachedTranslator(context).translate('params.snowflake'));
  }
  return value;
}


export interface StringOptions {
  maxLength?: number,
  minLength?: number,
}

export function string(options: StringOptions = {}) {
  return (value: string, context?: Command.Context | Interaction.InteractionContext): string => {
    const translate = getCachedTranslator(context).translate;
    if (options.maxLength !== undefined && options.minLength !== undefined) {
      if (value.length < options.minLength || options.maxLength < value.length) {
        throw new UserError(translate('params.length_between', {max: options.maxLength, min: options.minLength}));
      }
    } else if (options.maxLength !== undefined) {
      if (options.maxLength < value.length) {
        throw new UserError(translate('params.length_less_than', {max: options.maxLength}));
      }
    } else if (options.minLength !== undefined) {
      if (value.length < options.minLength) {
        throw new UserError(translate('params.length_more_than', {min: options.minLength}));
      }
    }
    return value;
  };
}


export function stringLowerCase(options: StringOptions = {}) {
  const stringify = string(options);
  return (value: string) => {
    return stringify(value.toLowerCase());
  };
}


export function selectedText(options: StringOptions & {parseMentions?: boolean} = {}) {
  const validate = string(options);
  return async (value: string, context?: Command.Context | Interaction.InteractionContext): Promise<string> => {
    if (context) {
      const caret = await resolveSelectedTextCaret(value, context, !!options.parseMentions);
      if (caret.resolved) {
        value = caret.value;
      }
    }
    return validate(value, context);
  };
}


export async function url(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<string> {
  if (value) {
    // it's in the form of <@123>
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
      if (context instanceof Command.Context && context.message.mentions.has(userId)) {
        user = context.message.mentions.get(userId) as Structures.Member | Structures.User;
      } else if (context.guild && context.guild.members.has(userId)) {
        user = context.guild.members.get(userId)!;
      } else if (context.users.has(userId)) {
        user = context.users.get(userId)!;
      } else {
        try {
          user = await context.rest.fetchUser(userId);
        } catch(error) {
          
        }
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
          const codepoint = toCodePointForTwemoji(emoji);
          return CUSTOM.TWEMOJI_SVG(codepoint) + '?convert=true';
        }
      }
    }

    {
      const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, value) as {matches: Array<{text: string}>};
      if (matches.length) {
        const [ { text } ] = matches;
        value = text;
      }
    }

    if (!/^https?:\/\//.test(value)) {
      value = `https://${value}`;
    }

    if (!validateUrl(value)) {
      throw new UserError(getCachedTranslator(context).translate('params.malformed_url'));
    }

    return (await getOrFetchRealUrl(context, value)) || value;
  }

  if (context instanceof Command.Context) {
    const message = await fetchReplyMessage(context);
    if (message) {
      if (message.content) {
        return url(message.content, context);
      }
    }
  }

  return value;
}


/* NotSoBot Stuff */

export async function NotSoTag(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<false | null | RestResponsesRaw.Tag> {
  if (value) {
    try {
      const tagId = parseTagDirectoryUrl(value) || value;
      if (isSnowflake(tagId)) {
        try {
          const tag = await fetchTagId(context, tagId);
          if (tag.is_on_directory) {
            return tag;
          }
        } catch(error) {

        }
      }

      // the api rejects names over 64 characters with a 400 (after stripping newlines), so it can't be a tag (e.g. a pasted attachment url)
      if (64 < value.replace(/[\r\n]/g, '').length) {
        return false;
      }

      const target = CommunitySettingsStore.getDiscordCommunityTarget(context);
      const community = target ? await CommunitySettingsStore.getOrFetch(context, target.serverId, {kind: target.kind}) : null;
      return await fetchTag(context, {
        communityId: community?.id,
        name: value,
      });
    } catch(error) {
      if (error.response && error.response.statusCode === 404) {
        return false;
      }
      captureCommandError(context, error, 'parameter');
      throw error;
    }
  }
  return null;
}


export async function tagCustomCommand(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<false | null | RestResponsesRaw.Tag> {
  let tag: null | RestResponsesRaw.Tag = null;
  if (value) {
    if (isSnowflake(value)) {
      try {
        tag = await fetchTagId(context, value);
        if (!tag.is_command) {
          // just search the tag names now, someone gave a tag id for another tag
          tag = null;
        }
      } catch(error) {
        
      }
    }

    // problem arises is if someone has a server tag name of someone's user command's id, it will use that instead
    const insensitive = value.toLowerCase();
    if (context.guildId) {
      const tags = await TagCustomCommandStore.maybeGetOrFetchGuildCommands(context, context.guildId);
      if (tags) {
        if (tag && tags.has(tag.id)) {
          // see if tag exists in the guild commands, if not then just search via text
          return tags.get(tag.id)!;
        } else {
          const found = tags.find((x) => x.name === insensitive);
          if (found) {
            return found;
          }
        }
      }
    }
    {
      const tags = await TagCustomCommandStore.maybeGetOrFetchUserCommands(context, context.userId);
      if (tags) {
        if (tag && tags.has(tag.id)) {
          // see if tag exists in the user commands, if not then just search via text
          return tags.get(tag.id)!;
        } else {
          const found = tags.find((x) => x.name === insensitive);
          if (found) {
            return found;
          }
        }
      }
    }
    // a tag id from somewhere else isn't one of this server's (or the user's) commands, don't let it be removed from here
    return false;
  }
  return null;
}


export async function tagContent(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<string> {
  if (value) {
    // if its https://discord.com/channels/:guildId/:channelId/:messageId
    const referencedUrls = await getOrFetchRealUrls(context, value, undefined, true);
    if (referencedUrls.length) {
      return referencedUrls.map((url) => `{attach:${url}}`).join('');
    }
  } else {
    if (context instanceof Command.Context) {
      // check the message's attachments/stickers first
      {
        const urls = findMediaUrlsInMessages([context.message]);
        if (urls.length) {
          return [
            value,
            urls.map((url) => `{attach:${url}}`).join(''),
          ].filter((x) => x).join('\n');
        }
      }

      // check for reply and if it has an image
      {
        const message = await fetchReplyMessage(context);
        if (message) {
          const urls = findUrlsInMessages([message]);
          if (urls.length) {
            return [
              value,
              urls.map((url) => `{attach:${url}}`).join(''),
            ].filter((x) => x).join('\n');
          }
        }
      }
    }
  }

  return value.trim();
}


export function tagName(
  value: string,
): string {
  return value.replace(/\r?\n|\r/g, '');
}


// for `tag get`: a tag directory id/link, or a tag (name or id) from the user's DMs with the bot
export async function tagToGet(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<false | null | RestResponsesRaw.Tag> {
  if (value) {
    try {
      const directoryTagId = parseTagDirectoryUrl(value);
      const tagId = directoryTagId || ((isSnowflake(value)) ? value : null);

      const user = await UserStore.getOrFetch(context, context.userId);

      if (tagId) {
        try {
          const tag = await fetchTagId(context, tagId);
          if (tag.is_on_directory) {
            return tag;
          }
          // your own personal tag
          if (user && tag.user.id === user.id && !tag.community_id) {
            return tag;
          }
        } catch(error) {
          if (!error.response || error.response.statusCode !== 404) {
            throw error;
          }
        }
        if (directoryTagId) {
          return false;
        }
        // could still be a tag named after a number, search for it below
      }

      if (!user) {
        return false;
      }
      return await fetchTag(context, {
        name: value,
      });
    } catch(error) {
      if (error.response && error.response.statusCode === 404) {
        return false;
      }
      captureCommandError(context, error, 'parameter');
      throw error;
    }
  }
  return null;
}


// for `tag directory add`: one of your own tags (name or id) from your DMs with the bot
export async function tagToAddToDirectory(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<false | null | RestResponsesRaw.Tag> {
  if (value) {
    try {
      const user = await UserStore.getOrFetch(context, context.userId);
      if (!user) {
        return false;
      }

      if (isSnowflake(value)) {
        try {
          const tag = await fetchTagId(context, value);
          if (tag.user.id === user.id && !tag.community_id && !tag.is_on_directory) {
            return tag;
          }
        } catch(error) {
          if (!error.response || error.response.statusCode !== 404) {
            throw error;
          }
        }
        // could still be a tag named after a number, search for it below
      }

      const tag = await fetchTag(context, {
        name: value,
      });
      if (tag.user.id !== user.id) {
        return false;
      }
      return tag;
    } catch(error) {
      if (error.response && error.response.statusCode === 404) {
        return false;
      }
      captureCommandError(context, error, 'parameter');
      throw error;
    }
  }
  return null;
}


export async function tagFromDirectoryToEdit(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<false | null | RestResponsesRaw.Tag> {
  if (value) {
    try {
      const user = await UserStore.getOrFetch(context, context.userId);
      if (!user) {
        return false;
      }

      const directoryTagId = parseTagDirectoryUrl(value);
      const tagId = directoryTagId || ((isSnowflake(value)) ? value : null);
      if (tagId) {
        try {
          const tag = await fetchTagId(context, tagId);
          if (tag.is_on_directory && tag.user.id === user.id) {
            return tag;
          }
        } catch(error) {
          if (!error.response || error.response.statusCode !== 404) {
            throw error;
          }
        }
        if (directoryTagId) {
          return false;
        }
        // could still be a tag named after a number, search for it below
      }

      const insensitive = value.trim().toLowerCase();
      const { items } = await fetchTagsDirectory(context, {
        limit: 25,
        query: `user:${user.id} ${value}`,
      });
      const match = items.find((item) => item.tag.user.id === user.id && item.tag.name.toLowerCase() === insensitive);
      return (match) ? match.tag : false;
    } catch(error) {
      if (error.response && error.response.statusCode === 404) {
        return false;
      }
      captureCommandError(context, error, 'parameter');
      throw error;
    }
  }
  return null;
}


// `alaska`, `mst` or `America/Anchorage` -> a timezone we support, same matching as the slash command autocomplete
// returns null when nothing matches (and undefined when nothing was given)
export function timezone(
  value: string,
  context?: Command.Context | Interaction.InteractionContext,
): string | null | undefined {
  value = (value || '').trim();
  if (!value) {
    return undefined;
  }
  const lowered = value.toLowerCase().replace(/\s\s+/g, ' ');
  for (let key in TimezonesToText) {
    if (key.toLowerCase() === lowered) {
      return key;
    }
  }
  if (Object.prototype.hasOwnProperty.call(TimezoneSearchPreferences, lowered)) {
    return (TimezoneSearchPreferences as any)[lowered];
  }
  // prefer the abbreviation a label shows like `(MST)`, and the main zone for shared ones
  const abbreviations = Object.entries(TimezonesToText).filter(([key, text]) => text.toLowerCase().endsWith(`(${lowered})`));
  if (abbreviations.length) {
    const main = abbreviations.find(([key, text]) => text.includes(' Time ('));
    return (main || abbreviations[0])[0];
  }
  const results = searchTimezones(value);
  return (results.length) ? results[0].value : null;
}


export interface QuoteTarget {
  message: null | Structures.Message,
  text: string,
  user: null | Structures.Member | Structures.User,
}

// what `quote` quotes: a message link (or the id of one in this channel), the message replied to when there's no text,
// or text said as whoever's mentioned first (their latest message without text), as the user otherwise
export async function quote(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<QuoteTarget> {
  value = value.trim();
  const target: QuoteTarget = {message: null, text: value, user: null};
  if (!value) {
    if (context instanceof Command.Context) {
      target.message = await fetchReplyMessage(context);
    }
    return target;
  }

  const [ first ] = value.split(/\s+/, 1);
  const rest = value.slice(first.length).trim();

  if (first === '^') {
    const selected = getSelectedMessage(context);
    if (selected) {
      markSelectedMediaUsed(context, selected.selection);
      target.message = selected.message;
      target.text = '';
      return target;
    }
  }

  // https://discord.com/channels/:guildId/:channelId/:messageId, only from channels the user can read
  const messageLink = parseDiscordMessageLink(first);
  if (messageLink) {
    try {
      target.message = await fetchMessageFromJumpLink(context, messageLink.guildId, messageLink.channelId, messageLink.messageId);
    } catch(error) {}
    if (target.message) {
      target.text = '';
      return target;
    }
  }

  const mention = discordRegex(DiscordRegexNames.MENTION_USER, first) as {matches: Array<{id: string}>};
  const userId = (mention.matches.length) ? mention.matches[0].id : (isSnowflake(first) ? first : null);
  if (userId) {
    // a bare id can be a message in this channel
    if (!mention.matches.length && context.channelId) {
      try {
        target.message = await fetchMessageFromJumpLink(context, context.guildId, context.channelId, userId);
      } catch(error) {}
      if (target.message) {
        target.text = '';
        return target;
      }
    }
    try {
      target.user = await fetchMemberOrUserById(context, userId);
    } catch(error) {}
    if (target.user) {
      target.text = rest;
    }
  }
  return target;
}


// `tweet` and `truth`'s target: like `quote`'s, but the text after a message's link (or beside a reply) is kept. a
// message with text beside it is quoted under that text, one by itself is the post
export async function postTarget(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<QuoteTarget> {
  value = value.trim();
  const target: QuoteTarget = {message: null, text: value, user: null};
  if (context instanceof Command.Context) {
    target.message = await fetchReplyMessage(context);
  }
  if (!value) {
    return target;
  }

  const [ first ] = value.split(/\s+/, 1);
  const rest = value.slice(first.length).trim();

  if (first === '^') {
    const selected = getSelectedMessage(context);
    if (selected) {
      markSelectedMediaUsed(context, selected.selection);
      target.message = selected.message;
      target.text = rest;
      return target;
    }
  }

  const messageLink = parseDiscordMessageLink(first);
  if (messageLink) {
    let message: null | Structures.Message = null;
    try {
      message = await fetchMessageFromJumpLink(context, messageLink.guildId, messageLink.channelId, messageLink.messageId);
    } catch(error) {}
    if (message) {
      target.message = message;
      target.text = rest;
      return target;
    }
  }

  const mention = discordRegex(DiscordRegexNames.MENTION_USER, first) as {matches: Array<{id: string}>};
  if (mention.matches.length) {
    try {
      target.user = await fetchMemberOrUserById(context, mention.matches[0].id);
    } catch(error) {}
    if (target.user) {
      target.text = rest;
    }
  }
  return target;
}


// the most a post's count can be (the api's too)
export const MAX_POST_COUNT = 999_999_999_999;
const COUNT_UNITS: Record<string, number> = {b: 1_000_000_000, k: 1_000, m: 1_000_000};
const REGEX_COUNT = /^(\d[\d,]*(?:\.\d+)?)([kmb])?$/;

// a whole number the way people write a post's counts: `1234`, `1,234`, `12.5k`, `3m`, `1.2b`. null when it isn't one
export function parseCount(value: string): null | number {
  const match = value.trim().toLowerCase().match(REGEX_COUNT);
  if (!match) {
    return null;
  }
  const total = Math.round(parseFloat(match[1].replace(/,/g, '')) * ((match[2]) ? COUNT_UNITS[match[2]] : 1));
  return (Number.isFinite(total) && total <= MAX_POST_COUNT) ? total : null;
}

export function count(value: string, context?: Command.Context | Interaction.InteractionContext): number {
  const total = parseCount(value);
  if (total === null) {
    throw new UserError(getCachedTranslator(context).translate('params.invalid_count'));
  }
  return total;
}

// a count that can be under 0, like a reddit score: `-40`, `+7`, `-12.5k`. null when it isn't one
export function parseSignedCount(value: string): null | number {
  const match = value.trim().match(/^([+\-−]?)\s*(.*)$/);
  const total = (match) ? parseCount(match[2]) : null;
  if (total === null) {
    return null;
  }
  // `-0` is 0
  return (match && match[1] && match[1] !== '+' && total) ? -total : total;
}

export function signedCount(value: string, context?: Command.Context | Interaction.InteractionContext): number {
  const total = parseSignedCount(value);
  if (total === null) {
    throw new UserError(getCachedTranslator(context).translate('params.invalid_count'));
  }
  return total;
}


// the most hours a steam review shows (the api's too)
export const MAX_HOURS = 999_999.9;
const REGEX_HOURS = /^(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(k)?\s*(?:h|hrs?|hours?)?$/;

// hours played the way people write them: `0.3`, `.3`, `4,812.5`, `4812.5h`, `12 hrs`, `1.2k`. kept to a tenth of an
// hour like steam shows them, null when it isn't one
export function parseHours(value: string): null | number {
  const match = value.trim().toLowerCase().match(REGEX_HOURS);
  if (!match) {
    return null;
  }
  const total = Math.round(parseFloat(match[1].replace(/,/g, '')) * ((match[2]) ? 1_000 : 1) * 10) / 10;
  return (Number.isFinite(total) && total <= MAX_HOURS) ? total : null;
}

export function hours(value: string, context?: Command.Context | Interaction.InteractionContext): number {
  const total = parseHours(value);
  if (total === null) {
    throw new UserError(getCachedTranslator(context).translate('params.invalid_hours'));
  }
  return total;
}


export interface Reaction {
  count: number,
  // a custom emoji as `<:name:id>`, a unicode one as is
  emoji: string,
}

export const MAX_REACTIONS = 10;
const REGEX_REACTION_CUSTOM_EMOJI = /^<a?:\w{2,32}:\d{15,21}>$/;
// one emoji and nothing else: flags, keycaps, and pictographs with their skin tones, variation selectors and zwj joins
const REGEX_REACTION_UNICODE_EMOJI = /^(?:[\u{1F1E6}-\u{1F1FF}]{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}]|[\u{E0020}-\u{E007F}]|\u200D\p{Extended_Pictographic})*)$/u;

// `quote`'s reactions: emojis each followed by how many reacted (1 when left out), like `👍 12 😂 3.4k <:pog:123> 40`
export function reactions(value: string, context?: Command.Context | Interaction.InteractionContext): Array<Reaction> {
  const found: Array<Reaction> = [];
  let counted = true;
  for (let part of value.trim().split(/\s+/).filter(Boolean)) {
    if (REGEX_REACTION_CUSTOM_EMOJI.test(part) || REGEX_REACTION_UNICODE_EMOJI.test(part)) {
      found.push({count: 1, emoji: part});
      counted = false;
      continue;
    }
    // a number belongs to the emoji before it, once
    const total = (counted) ? null : parseCount(part);
    if (total === null || total < 1) {
      throw new UserError(getCachedTranslator(context).translate('params.invalid_reactions', {max: MAX_REACTIONS}));
    }
    found[found.length - 1].count = Math.min(total, 999_999_999);
    counted = true;
  }
  if (!found.length || MAX_REACTIONS < found.length) {
    throw new UserError(getCachedTranslator(context).translate('params.invalid_reactions', {max: MAX_REACTIONS}));
  }
  return found;
}


// a point in time from text, past ones too (`jan 6 2021 9:41am`, `2 hours ago`, `yesterday at 5`), in their timezone
export function timestampAny(value: string, context: Command.Context | Interaction.InteractionContext): Date {
  const instant = (context instanceof Interaction.InteractionContext) ? context.interaction.createdAt : (context.message.editedAt || context.message.createdAt);
  const timezone = getTimezoneFromContext(context);
  // how far their clock is from utc right now, what chrono reads every clock time with
  const offset = moment.tz(instant, timezone).utcOffset();
  const results = customChrono.parse(value, {instant, timezone: offset});
  if (!results.length) {
    throw new UserError(getCachedTranslator(context).translate('params.no_time'));
  }
  // a date in the other half of the year has another offset there (daylight saving), `jul 20 8:17pm` asked for in
  // november came out as 9:17pm. the clock time chrono read is put on that date in their timezone instead
  const clock = moment.utc(results[0].start.date()).add(offset, 'minutes').format('YYYY-MM-DDTHH:mm:ss');
  return moment.tz(clock, timezone).toDate();
}


// a flag that's on by itself and can name one of a few values (`-verified`, `-verified gold`): `fallback` with nothing
// after it, else the choice that was named
export function flagChoice<T extends string>(choices: ReadonlyArray<T>, fallback: T, aliases: Record<string, T> = {}) {
  return (value: string, context?: Command.Context | Interaction.InteractionContext): T => {
    const text = value.trim().toLowerCase();
    if (!text) {
      return fallback;
    }
    if (text in aliases) {
      return aliases[text];
    }
    if ((choices as ReadonlyArray<string>).includes(text)) {
      return text as T;
    }
    const names = choices.map((choice) => Markup.codestring(choice)).join(', ');
    throw new UserError(getCachedTranslator(context).translate('params.must_be_one_of', {choices: `(${names})`}));
  };
}


// which look of a site that has had two (`-layout old`). `old` is always the earlier one, and the flag by itself is the
// one the site doesn't draw by default (`fallback`)
export function postLayout(fallback: 'old' | 'new', aliases: Record<string, 'old' | 'new'> = {}) {
  return flagChoice(['old', 'new'] as const, fallback, aliases);
}


// a flag that names a few of its choices at once (`-badges mod sub`), split on spaces or commas, each one once and in
// the order typed. `none` by itself is an empty list (asking for none isn't leaving the flag out). past `max` the rest
// are dropped
export function flagChoices<T extends string>(
  choices: ReadonlyArray<T>,
  options: {aliases?: Record<string, T>, max?: number} = {},
) {
  const aliases = options.aliases || {};
  return (value: string, context?: Command.Context | Interaction.InteractionContext): Array<T> => {
    const found: Array<T> = [];
    const parts = value.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
    if (parts.length === 1 && parts[0] === 'none') {
      return found;
    }
    for (let part of (parts.length) ? parts : ['']) {
      const choice = (part in aliases) ? aliases[part] : (((choices as ReadonlyArray<string>).includes(part)) ? part as T : null);
      if (choice === null) {
        // the flag with nothing after it too, there's no choice it could mean
        const names = [...choices, 'none'].map((choice) => Markup.codestring(choice)).join(', ');
        throw new UserError(getCachedTranslator(context).translate('params.must_be_one_of', {choices: `(${names})`}));
      }
      if (!found.includes(choice)) {
        found.push(choice);
      }
    }
    return (options.max) ? found.slice(0, options.max) : found;
  };
}


async function resolveTargetText(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<{message: Structures.Message | null, value: string}> {
  if (value && value.trim() === '^') {
    const selected = await findSelectedText(context);
    if (selected) {
      markSelectedMediaUsed(context, selected.selection);
      return {message: selected.message, value: selected.text};
    }
  }

  if (value) {
    const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, value) as {matches: Array<{text: string}>};
    if (matches.length) {
      const [ { text } ] = matches;

      // if its https://discord.com/channels/:guildId/:channelId/:messageId
      {
        const messageLink = parseDiscordMessageLink(text);
        if (messageLink) {
          const message = await fetchMessageFromJumpLink(context, messageLink.guildId, messageLink.channelId, messageLink.messageId);
          if (!message) {
            // the user can't read that channel, don't leak it
          } else if (message.content) {
            value = message.content;
          } else if (message.embeds.length) {
            for (let [embedId, embed] of message.embeds) {
              if (embed.description) {
                value = embed.description;
                if (value.startsWith('```') && value.endsWith('```')) {
                  value = value.slice(3, -3).trim();
                  const newLineIndex = value.indexOf('\n');
                  if (newLineIndex !== -1) {
                    value = value.slice(newLineIndex).trim();
                  }
                }
                break;
              }
            }
          }
        }
      }
    }
  }

  if (!value) {
    // check if reply exists
    if (context instanceof Command.Context) {
      const message = await fetchReplyMessage(context);
      if (message) {
        if (message.content) {
          value = message.content;
        } else if (message.embeds.length) {
          for (let [embedId, embed] of message.embeds) {
            if (embed.description) {
              value = embed.description;
              if (value.startsWith('```') && value.endsWith('```')) {
                value = value.slice(3, -3).trim();
                const newLineIndex = value.indexOf('\n');
                if (newLineIndex !== -1) {
                  value = value.slice(newLineIndex).trim();
                }
              }
              break;
            }
          }
        }
      }
    }

    if (!value) {
      const selected = await findSelectedText(context);
      if (selected) {
        markSelectedMediaUsed(context, selected.selection);
        return {message: selected.message, value: selected.text};
      }
    }
  }

  return {message: null, value};
}


export async function targetText(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<string> {
  const result = await resolveTargetText(value, context);
  return result.value;
}


export async function targetTextWithParsedMentions(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<string> {
  const result = await resolveTargetText(value, context);
  return parseMentionsWithContext(context, result.value, result.message);
}


const oneOfTextToSpeechVoices = Prefixed.oneOf<TTSVoices>({choices: TTSVoices, descriptions: TTSVoicesToText});


// the font files caption, meme and recaption take (the api checks the file itself, these only pick the attachment)
export const FONT_FILE_EXTENSIONS = ['.ttf', '.otf', '.woff', '.woff2'];

// a Vegas Pro project, or a Vegas Movie Studio one (`.vf`, the same chunks with another root GUID, the api reads both)
export const VEG_FILE_EXTENSIONS = ['.veg', '.vf'];
export const MIDI_FILE_EXTENSIONS = ['.mid', '.midi'];

// an attachment with one of `extensions` on the message, or on the one it replies to
export async function findFileUrl(context: Command.Context, extensions: Array<string>): Promise<null | string> {
  const file = findFileUrlInMessage(context.message, extensions);
  if (file) {
    return file;
  }
  const message = await fetchReplyMessage(context);
  return (message) ? findFileUrlInMessage(message, extensions) : null;
}

export interface MediaFontArgs {
  // a bundled font, or one of their saved fonts' names
  font?: MediaMemeFonts | string,
  fontUrl?: string,
}

const oneOfMediaMemeFonts = Prefixed.oneOf<MediaMemeFonts>({choices: MediaMemeFonts, descriptions: MediaMemeFontsToText});

// one of the caller's saved fonts named exactly `value`, their own before the server's (`scope` only looks in one)
export async function findSavedFont(
  context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
  value: string,
  scope?: 'guild' | 'user',
): Promise<null | RestResponsesRaw.SavedFont> {
  const name = normalizeSavedFontName(value);
  if (!SAVED_FONT_NAME.test(name)) {
    return null;
  }
  const fonts = await SavedFontsStore.getOrFetch(context);
  for (let key of (scope) ? [scope] : ['user', 'guild'] as const) {
    const font = fonts[key]?.items.find((item) => item.name === name);
    if (font) {
      return font;
    }
  }
  return null;
}

// a font for caption, meme, recaption and the Default Font settings: a bundled font's exact key, then one of their saved
// fonts by name (`scope` like `findSavedFont`), then the bundled font it fuzzily matches (like `oneOf`). The saved fonts
// are only fetched for a name that isn't a bundled key
export async function mediaFont(
  value: string,
  context?: Command.Context | Interaction.InteractionContext,
  scope?: 'guild' | 'user',
): Promise<MediaMemeFonts | string | undefined> {
  const text = value.trim();
  if (!text) {
    return undefined;
  }
  const key = text.toUpperCase() as MediaMemeFonts;
  if (Object.values(MediaMemeFonts).includes(key)) {
    return key;
  }
  if (context) {
    const saved = await findSavedFont(context, text, scope);
    if (saved) {
      return saved.name;
    }
  }
  return oneOfMediaMemeFonts(text, context) ?? undefined;
}
// the bundled fonts for `.help` and the commands page (see `getArgChoices`), saved ones are per user and server
Object.assign(mediaFont, {choices: oneOfMediaMemeFonts.choices});

// the Default Font settings, only their own saved fonts or only the server's can be one
export async function mediaFontUser(value: string, context?: Command.Context | Interaction.InteractionContext) {
  return mediaFont(value, context, 'user');
}
export async function mediaFontServer(value: string, context?: Command.Context | Interaction.InteractionContext) {
  return mediaFont(value, context, 'guild');
}
Object.assign(mediaFontUser, {choices: oneOfMediaMemeFonts.choices});
Object.assign(mediaFontServer, {choices: oneOfMediaMemeFonts.choices});

// `-font` on caption, meme and recaption: a font like `mediaFont`, or a link to a font file of their own. The link is
// checked first, the fuzzy font search would match one to some font
export const mediaFontOrUrl = Object.assign(
  async (value: string, context?: Command.Context | Interaction.InteractionContext): Promise<MediaFontArgs> => {
    const text = value.trim();
    const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, text) as {matches: Array<{text: string}>};
    if (matches.length && matches[0].text === text) {
      return {fontUrl: text};
    }
    return {font: await mediaFont(text, context)};
  },
  {choices: oneOfMediaMemeFonts.choices},
);

// a font file attached to the command's message, or to the message it replies to
export async function fontFileUrl(context: Command.Context): Promise<string | undefined> {
  // the reply is only fetched when the message itself has no font (it used to be fetched every time)
  for (const getMessage of [async () => context.message, () => fetchReplyMessage(context)]) {
    const message = await getMessage();
    if (!message) {
      continue;
    }
    for (const extension of FONT_FILE_EXTENSIONS) {
      const url = findFileUrlInMessage(message, extension);
      if (url) {
        return url;
      }
    }
  }
  return undefined;
}

// like the api's mediascript `find_tts_voice`: a voice's name in any case (spaces as `_`), or with `partial` the end of
// exactly one voice's name compared on whole `_` parts (`sam` is Microsoft Sam, `elf` is SAM_ELF). the fuzzy search
// alone ranked a rare prefix (`samc`) above a whole word that six SAM voices share
function findTextToSpeechVoice(value: string, partial: boolean = false): TTSVoices | null {
  const name = value.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!name || name === TTSVoices.CLONED) {
    return null;
  }
  if ((TTS_VOICES as Array<string>).includes(name)) {
    return name as TTSVoices;
  }
  if (!partial) {
    return null;
  }
  const parts = name.split('_');
  const matches = TTS_VOICES.filter((voice) => {
    return voice !== TTSVoices.CLONED && voice.split('_').slice(-parts.length).join('_') === name;
  });
  return (matches.length === 1) ? matches[0] : null;
}

export async function textToSpeechVoice(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<{voice: TTSVoices, voiceId?: string}> {
  {
    const voice = findTextToSpeechVoice(value);
    if (voice) {
      return {voice};
    }
  }

  // check if user is premium, then fetch their voices
  const user = await UserStore.getOrFetch(context, context.userId);
  const { voices } = (user) ? await fetchUserVoices(context, user.id) : {voices: []};
  {
    // their cloned voice's exact name or id comes before the end of a voice's name, like in mediascript
    const lower = value.trim().toLowerCase();
    const cloned = voices.find((x) => x.id === lower) || voices.find((x) => x.name.toLowerCase() === lower);
    if (cloned) {
      return {voice: TTSVoices.CLONED, voiceId: cloned.id};
    }
  }
  {
    const voice = findTextToSpeechVoice(value, true);
    if (voice) {
      return {voice};
    }
  }

  if (voices.length) {
    const search = new MiniSearch({
      fields: ['id', 'name'],
      storeFields: ['key', 'id', 'name'],
      searchOptions: {
        boost: {name: 2},
        fuzzy: true,
        prefix: true,
        weights: {fuzzy: 0.2, prefix: 1},
      },
    });
    search.addAll(voices.map((x) => ({key: TTSVoices.CLONED, id: x.id, name: x.name})));
    search.addAll(Object.entries(TTSVoicesToText).filter((x) => {
      return x[0] !== TTSVoices.CLONED;
    }).map(([key, name]) => {
      return {key, id: key, name};
    }));

    const [ result ] = search.search(value);
    if (result) {
      if (result.key === TTSVoices.CLONED) {
        return {voice: TTSVoices.CLONED, voiceId: result.id!};
      }
      return {voice: result.key};
    }
  }

  const voice = oneOfTextToSpeechVoices(value);
  if (!voice) {
    throw new UserError(getCachedTranslator(context).translate('params.must_be_one_of', {choices: `(${TTS_VOICES.map((x) => Markup.codestring(x)).join(', ')})`}));
  }
  return {voice};
}

// the built-in voices for `.help` and the commands page (see `getArgChoices`), cloned ones are per user
Object.assign(textToSpeechVoice, {
  choices: oneOfTextToSpeechVoices.choices.filter((choice) => choice.value !== TTSVoices.CLONED),
});


/* Discord Values */

export interface ChannelOptions {
  inGuild?: boolean,
  types?: Array<ChannelTypes>,
}

export function channel(options: ChannelOptions = {}) {
  options = Object.assign({inGuild: true}, options);
  return (
    value: string,
    context: Command.Context | Interaction.InteractionContext,
  ): Structures.Channel | null => {
    value = value.trim();
    if (value) {
      {
        const { matches } = discordRegex(DiscordRegexNames.MENTION_CHANNEL, value) as {matches: Array<{id: string}>};
        if (matches.length) {
          const { id: channelId } = matches[0];
          const channel = context.channels.get(channelId);
          if (channel && (!options.types || options.types.includes(channel.type))) {
            if (!options.inGuild || channel.guildId === context.guildId) {
              return channel;
            }
            return null;
          }
        }
      }
      if (isSnowflake(value)) {
        const channel = context.channels.get(value);
        if (channel && (!options.types || options.types.includes(channel.type))) {
          if (!options.inGuild || channel.guildId === context.guildId) {
            return channel;
          }
          return null;
        }
      }
      const { guild } = context;
      if (guild) {
        // channel names were lowercased but the input wasn't, so "General" never matched
        const insensitive = value.toLowerCase().replace(/^#/, '');
        let channels: Array<Structures.Channel>;

        const { types: channelTypes } = options;
        if (channelTypes) {
          channels = guild.channels.filter((channel) => channelTypes.includes(channel.type));
        } else {
          channels = guild.channels.toArray();
        }
        channels = channels.sort((x, y) => (x.position || 0) - (y.position || 0));
        for (let channel of channels) {
          if (channel.name.toLowerCase().startsWith(insensitive)) {
            return channel;
          }
        }
        for (let channel of channels) {
          if (channel.name.toLowerCase().includes(insensitive)) {
            return channel;
          }
        }
      }
    }
    return null;
  };
}


export function channels(options: ChannelOptions = {}) {
  const findChannel = channel(options);
  return (
    value: string,
    context: Command.Context | Interaction.InteractionContext,
  ): Array<Structures.Channel> => {
    if (value) {
      const channels: Array<Structures.Channel> = [];
      for (let arg of stringArguments(value)) {
        const found = findChannel(arg, context);
        if (found) {
          channels.push(found);
        }
      }
      return channels;
    }
    return [];
  }
}


export async function guild(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<Structures.Guild | null | undefined> {
  if (value) {
    if (isSnowflake(value)) {
      if (context.guilds.has(value)) {
        return context.guilds.get(value)!;
      } else {
        try {
          return await context.rest.fetchGuild(value);
        } catch(error) {
          return null;
        }
      }
    }
    return null;
  }
  return undefined;
}


export interface MemberOrUserOptions {
  allowBots?: boolean,
  allowMe?: boolean,
  clientCanEdit?: boolean,
  hasNick?: boolean,
  memberOnly?: boolean,
  permissions?: Array<number>,
  userCanEdit?: boolean,
}

export function memberOrUser(
  options: MemberOrUserOptions = {},
) {
  return async (
    value: string,
    context: Command.Context | Interaction.InteractionContext,
  ): Promise<Structures.Member | Structures.User | null> => {
    value = value.trim();
    if (value) {
      return Promise.resolve((async () => {
        try {
          {
            const { matches } = discordRegex(DiscordRegexNames.MENTION_USER, value) as {matches: Array<{id: string}>};
            if (matches.length) {
              const { id: userId } = matches[0];
              if (isSnowflake(userId)) {
                value = userId;
              }
            }
          }

          if (isSnowflake(value)) {
            const found = await fetchMemberOrUserById(context, value, options.memberOnly);
            if (found) {
              return found;
            }
          }

          const found = await findMemberByChunkText(context, value);
          if (found) {
            return found;
          }
        } catch(error) {}

        return null;
      })()).then((memberOrUser) => {
        if (memberOrUser) {
          if (memberOrUser.bot && (!options.allowBots && options.allowBots !== undefined)) {
            return null;
          }
          if (memberOrUser.isMe && (!options.allowMe && options.allowMe !== undefined)) {
            return null;
          }
          if (memberOrUser instanceof Structures.Member) {
            if (options.hasNick && !memberOrUser.nick) {
              return null;
            }
            if (options.clientCanEdit && !(context.me && context.me.canEdit(memberOrUser))) {
              return null;
            }
            if (options.userCanEdit && !(context.member && context.member.canEdit(memberOrUser))) {
              return null;
            }
            if (options.permissions && !memberOrUser.can(options.permissions)) {
              return null;
            }
          } else {
            if (options.memberOnly) {
              return null;
            }
          }
        }
        return memberOrUser;
      });
    }
    return null;
  }
}


export interface MembersOrUsersOptions extends MemberOrUserOptions {
  max?: number,
}

export function membersOrUsers(
  options: MembersOrUsersOptions = {},
) {
  options = Object.assign({max: 5}, options);
  const findMemberOrUser = memberOrUser(options);
  return async (
    value: string,
    context: Command.Context | Interaction.InteractionContext,
  ): Promise<Array<Structures.Member | Structures.User> | null> => {
    value = value.trim();
    if (value) {
      const args = new Set<string>(stringArguments(value));
      if ((options.max as number) < args.size) {
        throw new UserError(getCachedTranslator(context).translate('params.too_many_users', {max: options.max as number}));
      }

      const membersOrUsers: Array<Structures.Member | Structures.User> = [];
      for (let arg of args) {
        const found = await findMemberOrUser(arg, context);
        if (found) {
          membersOrUsers.push(found);
        }
      }
      return membersOrUsers;
    }
    return null;
  }
}


export function membersOrUsersSearch(
  options: MemberOrUserOptions = {},
) {
  return async (
    value: string,
    context: Command.Context | Interaction.InteractionContext,
  ): Promise<Array<Structures.Member | Structures.User> | null> => {
    value = value.trim();
    if (value) {
      return Promise.resolve((async () => {
        try {
          {
            const { matches } = discordRegex(DiscordRegexNames.MENTION_USER, value) as {matches: Array<{id: string}>};
            if (matches.length) {
              const { id: userId } = matches[0];
              if (isSnowflake(userId)) {
                value = userId;
              }
            }
          }

          if (isSnowflake(value)) {
            const memberOrUser = await fetchMemberOrUserById(context, value, options.memberOnly);
            if (memberOrUser) {
              return [memberOrUser];
            }
            return null;
          }

          const found = await findMembersByChunkText(context, value);
          if (found) {
            return found;
          }
        } catch(error) {}

        return null;
      })()).then((membersOrUsers) => {
        if (membersOrUsers) {
          if (!options.allowBots && options.allowBots !== undefined) {
            membersOrUsers = membersOrUsers.filter((memberOrUser) => !memberOrUser.bot);
          }
          if (!options.allowMe && options.allowMe !== undefined) {
            membersOrUsers = membersOrUsers.filter((memberOrUser) => !memberOrUser.isMe);
          }
          if (options.memberOnly || options.clientCanEdit || options.userCanEdit || options.permissions || options.hasNick) {
            membersOrUsers = membersOrUsers.filter((memberOrUser) => {
              if (memberOrUser instanceof Structures.Member) {
                if (options.hasNick && !memberOrUser.nick) {
                  return false;
                }
                if (options.clientCanEdit && !(context.me && context.me.canEdit(memberOrUser))) {
                  return false;
                }
                if (options.userCanEdit && !(context.member && context.member.canEdit(memberOrUser))) {
                  return false;
                }
                if (options.permissions && !memberOrUser.can(options.permissions)) {
                  return false;
                }
                return true;
              }
              return false;
            });
          }
        }
        return membersOrUsers;
      });
    }
    return null;
  }
}


export function role(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Structures.Role | null {
  if (value) {
    const { guild } = context;
    if (guild) {
      {
        const { matches } = discordRegex(DiscordRegexNames.MENTION_ROLE, value) as {matches: Array<{id: string}>};
        if (matches.length) {
          const { id: roleId } = matches[0];
          const role = guild.roles.get(roleId);
          if (role) {
            return role;
          }
        }
      }
      if (isSnowflake(value)) {
        const role = guild.roles.get(value);
        if (role) {
          return role;
        }
      }
      value = value.toLowerCase();
      for (let [roleId, role] of guild.roles) {
        if (role.name.toLowerCase().startsWith(value)) {
          return role;
        }
      }
      for (let [roleId, role] of guild.roles) {
        if (role.name.toLowerCase().includes(value)) {
          return role;
        }
      }
    }
  }
  return null;
}

export function roles(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Array<Structures.Role> {
  if (value) {
    const roles: Array<Structures.Role> = [];
    for (let arg of stringArguments(value)) {
      const found = role(arg, context);
      if (found) {
        roles.push(found);
      }
    }
    return roles;
  }
  return [];
}


/* Custom Values */


// maybe don't accept emojis/stickers/user
export function mediaUrl(
  mediaSearchOptions: FindMediaUrlOptions & {onlyContent?: boolean} = {},
): (x: string, context: Command.Context | Interaction.InteractionContext) => Promise<string | null | undefined> {
  const customLastMediaUrl = DefaultParameters.lastMediaUrl(mediaSearchOptions);

  const findAudio = (!mediaSearchOptions || mediaSearchOptions.audio || mediaSearchOptions.audio === undefined);
  const findVideo = (!mediaSearchOptions || mediaSearchOptions.video || mediaSearchOptions.video === undefined);
  const onlyContent = (!!mediaSearchOptions && mediaSearchOptions.onlyContent);
  return async (value: string, context: Command.Context | Interaction.InteractionContext) => {
    if (context.metadata && context.metadata.shouldSkipMediaCheck) {
      return 'https://notsobot.com';
    }

    // `^` is the last media, `^2` the one before it, with the message's attachments and the reply counted as the newest
    const position = (value) ? DefaultParameters.lastMediaPosition(value) : null;

    try {
      // so `^2` can't stop at the attachment/reply checks below, `^` still goes through them like before
      if (position && 1 < position) {
        return await customLastMediaUrl(context, position) || undefined;
      }

      if (!onlyContent) {
        if (context instanceof Command.Context) {
          // check the message's attachments/stickers first, ignoring embed
          {
            const url = findMediaUrlInMessage(context.message, value, mediaSearchOptions, true);
            if (url) {
              return url;
            }
          }

          // check for reply and if it has a url
          {
            const message = await fetchReplyMessage(context);
            if (message) {
              const url = findUrlInMessages([message], mediaSearchOptions);
              if (url) {
                return await getOrFetchRealUrl(context, url, mediaSearchOptions);
              }
            }
          }
        }
      }

      if (value) {
        // get last image then
        if (position) {
          return await customLastMediaUrl(context, position) || undefined;
        }

        // if it's a url
        {
          const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, value) as {matches: Array<{text: string}>};
          if (matches.length) {
            let [ { text } ] = matches;

            // a message link is that message's media (the url in its text without any). the user has to be able to
            // read it, a `DiscordLinkError` says why not
            if (parseDiscordMessageLink(text)) {
              return await getOrFetchRealUrl(context, text, mediaSearchOptions);
            }
            if (isDiscordNonMediaLink(text)) {
              throw await createDiscordLinkError(context, 'params.media_discord_link');
            }
            text = await getOrRefreshAttachmentUrl(context, text);

            if (context instanceof Command.Context && (!findAudio && !findVideo)) {
              if (!context.message.embeds.length) {
                await Timers.sleep(1000);
              }
              const url = findMediaUrlInMessages([context.message], mediaSearchOptions);
              return url || text;
            } else {
              return text;
            }
          }
        }

        // it's in the form of username#discriminator
        if ((value.includes('#') && !value.startsWith('#')) || value.startsWith('@')) {
          if (value.startsWith('@')) {
            value = value.slice(1);
          }
          const found = await findMemberByChunkText(context, value);
          if (found) {
            return found.avatarUrlFormat(null, {size: 1024});
          }
          return null;
        }

        // it's in the form of <@123>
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
          if (context instanceof Command.Context && context.message.mentions.has(userId)) {
            user = context.message.mentions.get(userId) as Structures.Member | Structures.User;
          } else if (context.guild && context.guild.members.has(userId)) {
            user = context.guild.members.get(userId)!;
          } else if (context.users.has(userId)) {
            user = context.users.get(userId)!;
          } else {
            try {
              user = await context.rest.fetchUser(userId);
            } catch(error) {
              
            }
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
              const codepoint = toCodePointForTwemoji(emoji);
              return CUSTOM.TWEMOJI_SVG(codepoint);
            }
          }
        }

        // try user search (without the discriminator)
        {
          const found = await findMemberByChunkText(context, value);
          if (found) {
            return found.avatarUrlFormat(null, {size: 1024});
          }
        }

        const user = await UserStore.getOrFetch(context, context.userId);
        const settings = await UserSettingsStore.getOrFetchByDiscordId(context, context.userId);
        if (user && settings) {
          let shouldFallback = false;
          if (user.premiumType || user.hasFlag(UserFlags.OWNER)) {
            shouldFallback = true;
          } else {
            // someone in here gave it one of their premium server slots (or owns it, for a group dm)
            const users = await getServerPremiumUsers(context);
            shouldFallback = !!users.length;
          }

          if (shouldFallback) {
            switch (settings.fallbacks_media_image) {
              case UserSettingsFallbacksMediaImageTypes.SEARCH_GOOGLE_IMAGES: {
                const results = await searchGoogleImages(context, {
                  query: value,
                  safe: DefaultParameters.safe(context),
                });
                if (results.length) {
                  const result = results[Math.floor(Math.random() * results.length)];
                  return result.imageUrl;
                }
              }; break;
              case UserSettingsFallbacksMediaImageTypes.IMAGINE: {
                const job = await utilitiesMLImagine(context, {
                  query: value,
                  upload: true,
                }).then((x) => jobWaitForResult(context, x));
                if (job.result.error) {
                  throw new Error(`**Imagine Error**: ${job.result.error}`);
                }
                if (!job.result.response) {
                  throw new Error('Imagine did not return a response (Should not happen, report this)');
                }
                const { storage } = job.result.response.items[0];
                if (storage) {
                  return storage.urls.cdn;
                }
              }; break;
              case UserSettingsFallbacksMediaImageTypes.SEARCH_DUCK_DUCK_GO_IMAGES: {
                const { results } = await searchDuckDuckGoImages(context, {
                  query: value,
                  safe: DefaultParameters.safe(context),
                });
                if (results.length) {
                  // `image` is an object, the proxied url is the actual string (same as mediaUrls and the ddg command)
                  const result = results[Math.floor(Math.random() * results.length)];
                  return result.proxy_url;
                }
              }; break;
            }
          }
        }
      }
    } catch(error) {
      if (error instanceof DiscordLinkError || error instanceof SelectedMediaKindError) {
        throw error;
      }
      return null;
    }
    return null;
  };
}


// `-also <url> <@user> <emoji>`: each word is its own media, found from the text alone (`mediaUrl`'s `onlyContent`,
// the message's attachments are the command's main media). Ones that aren't found are left out
export function mediaUrlsFromContent(
  maxAmount: number,
  mediaSearchOptions: FindMediaUrlOptions = {},
): (x: string, context: Command.Context | Interaction.InteractionContext) => Promise<Array<string>> {
  const customMediaUrl = mediaUrl({...mediaSearchOptions, onlyContent: true});

  return async (value: string, context: Command.Context | Interaction.InteractionContext) => {
    const urls: Array<string> = [];
    for (let part of stringArguments(value || '', true)) {
      if (maxAmount <= urls.length) {
        break;
      }
      const url = await customMediaUrl(part, context);
      if (url) {
        urls.push(url);
      }
    }
    return urls;
  };
}


export interface FindMediaUrlsOptions extends FindMediaUrlOptions {
  maxAmount?: number,
  minAmount?: number,
  positional?: boolean,
}


export function mediaUrls(
  mediaSearchOptions: FindMediaUrlsOptions = {},
): (x: string, context: Command.Context | Interaction.InteractionContext) => Promise<Array<string> | [true, Array<string>]> {
  const maxAmount = mediaSearchOptions.maxAmount || 2;
  const minAmount = mediaSearchOptions.minAmount || 0;

  const customLastMediaUrl = DefaultParameters.lastMediaUrl(mediaSearchOptions);

  const findAudio = (!mediaSearchOptions || mediaSearchOptions.audio || mediaSearchOptions.audio === undefined);
  const findImage = (!mediaSearchOptions || mediaSearchOptions.image || mediaSearchOptions.image === undefined);
  const findVideo = (!mediaSearchOptions || mediaSearchOptions.video || mediaSearchOptions.video === undefined);
  return async (value: string, context: Command.Context | Interaction.InteractionContext) => {
    const urls: Array<string> = [];
    // the reply and the cached history are searched before the fetched history, which overlaps with them. a message
    // used to be counted again there, so one image filled both of `minAmount: 2` (merging an image with itself)
    const checkedMessageIds = new Set<string>();
    if (context.metadata && context.metadata.shouldSkipMediaCheck) {
      urls.push('https://notsobot.com');
    } else {
      if (context instanceof Interaction.InteractionContext) {
        if (context.data.resolved && context.data.resolved.attachments && context.data.resolved.attachments) {
          for (let [attachmentId, attachment] of context.data.resolved.attachments) {
            urls.push(attachment.url);
          }
        }
      } else if (context instanceof Command.Context) {
        // check the message's attachments/stickers first, ignoring embed
        for (let url of findMediaUrlsInMessage(context.message, mediaSearchOptions, true)) {
          urls.push(url);
        }

        // check for reply and if it has an attachments/embed/stickers
        if (urls.length < maxAmount) {
          const message = await fetchReplyMessage(context);
          if (message) {
            checkedMessageIds.add(message.id);
            for (let url of findMediaUrlsInMessage(message, mediaSearchOptions)) {
              urls.push(url);
            }
          }
        }
      }
    }

    let foundFromText: boolean = false;
    // by `^N` position, so `^ ^` only searches once
    const lastUrls = new Map<number, string | null | undefined>();
    if (urls.length < maxAmount && value) {
      // split the string then parse the parts
      for (let part of stringArguments(value, true)) {
        if (maxAmount <= urls.length) {
          break;
        }

        try {
          // get last image then (`^2` for the one before it)
          const position = DefaultParameters.lastMediaPosition(part);
          if (position) {
            if (!lastUrls.has(position)) {
              lastUrls.set(position, await customLastMediaUrl(context, position));
            }
            const lastUrl = lastUrls.get(position);
            if (lastUrl) {
              foundFromText = true;
              urls.push(String(lastUrl));
            }
            continue;
          }

          // if it's a url
          {
            const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, part) as {matches: Array<{text: string}>};
            if (matches.length) {
              const [ { text } ] = matches;

              // a message link is that message's media (the url in its text without any). the user has to be able to
              // read it, a `DiscordLinkError` says why not
              const messageLink = parseDiscordMessageLink(text);
              if (messageLink) {
                const message = await fetchMessageLinkForMedia(context, messageLink);
                const found = findMediaUrlsInMessage(message, mediaSearchOptions);
                if (!found.length) {
                  // the url in its text only when it has no media
                  const textUrl = findLinkedMessageTextUrl(message, mediaSearchOptions);
                  if (!textUrl) {
                    throw await createDiscordLinkError(context, 'params.message_link_no_media');
                  }
                  found.push(textUrl);
                }
                foundFromText = true;
                urls.push(...found);
                continue;
              }
              if (isDiscordNonMediaLink(text)) {
                throw await createDiscordLinkError(context, 'params.media_discord_link');
              }

              if (context instanceof Command.Context && (!findAudio && !findVideo)) {
                if (!context.message.embeds.length) {
                  await Timers.sleep(1000);
                }
                const url = findMediaUrlInMessages([context.message], mediaSearchOptions);
                urls.push(url || text);
              } else {
                urls.push(text);
              }
              foundFromText = true;
              continue;
            }
          }

          // it's in the form of username#discriminator
          if ((part.includes('#') && !part.startsWith('#')) || part.startsWith('@')) {
            if (part.startsWith('@')) {
              part = part.slice(1);
            }
            const found = await findMemberByChunkText(context, part);
            if (found) {
              foundFromText = true;
              urls.push(found.avatarUrlFormat(null, {size: 1024}));
            }
            continue;
          }

          // it's in the form of <@123>
          {
            const { matches } = discordRegex(DiscordRegexNames.MENTION_USER, part) as {matches: Array<{id: string}>};
            if (matches.length) {
              const [ { id: userId } ] = matches;
    
              // pass it onto the next statement
              if (isSnowflake(userId)) {
                part = userId;
              }
            }
          }

          // it's just the snowflake of a user
          if (isSnowflake(part)) {
            const userId = part;

            let user: Structures.Member | Structures.User | null = null;
            if (context instanceof Command.Context && context.message.mentions.has(userId)) {
              user = context.message.mentions.get(userId) as Structures.Member | Structures.User;
            } else if (context.guild && context.guild.members.has(userId)) {
              user = context.guild.members.get(userId)!;
            } else if (context.users.has(userId)) {
              user = context.users.get(userId)!;
            } else {
              try {
                user = await context.rest.fetchUser(userId);
              } catch(error) {
                
              }
            }
            if (user) {
              foundFromText = true;
              urls.push(user.avatarUrlFormat(null, {size: 1024}));
              continue;
            }
          }

          // it's <a:emoji:id>
          {
            const { matches } = discordRegex(DiscordRegexNames.EMOJI, part) as {matches: Array<{animated: boolean, id: string}>};
            if (matches.length) {
              foundFromText = true;
              const [ { animated, id } ] = matches;
              const format = (animated) ? 'gif' : 'png';
              urls.push(DiscordEndpoints.CDN.URL + DiscordEndpoints.CDN.EMOJI(id, format));
              continue;
            }
          }

          // it's an unicode emoji
          {
            const emojis = onlyEmoji(part);
            if (emojis && emojis.length) {
              foundFromText = true;
              for (let emoji of emojis) {
                if (maxAmount <= urls.length) {
                  break;
                }
                const codepoint = toCodePointForTwemoji(emoji);
                urls.push(CUSTOM.TWEMOJI_SVG(codepoint));
              }
              // the `continue` used to be inside the emoji loop, so it fell through to the user search below
              continue;
            }
          }

          // try user search (without the discriminator)
          if (!mediaSearchOptions.positional) {
            const found = await findMemberByChunkText(context, part);
            if (found) {
              urls.push(found.avatarUrlFormat(null, {size: 1024}));
              continue;
            }
          }
        } catch(error) {
          if (error instanceof DiscordLinkError || error instanceof SelectedMediaKindError) {
            throw error;
          }
        }
      }

      if (minAmount === 1 && urls.length < minAmount && !mediaSearchOptions.positional) {
        const user = await UserStore.getOrFetch(context, context.userId);
        const settings = await UserSettingsStore.getOrFetchByDiscordId(context, context.userId);
        if (user && settings) {
          let shouldFallback = false;
          if (user.premiumType || user.hasFlag(UserFlags.OWNER)) {
            shouldFallback = true;
          } else {
            // someone in here gave it one of their premium server slots (or owns it, for a group dm)
            const users = await getServerPremiumUsers(context);
            shouldFallback = !!users.length;
          }

          if (shouldFallback) {
            switch (settings.fallbacks_media_image) {
              case UserSettingsFallbacksMediaImageTypes.SEARCH_GOOGLE_IMAGES: {
                // a failed search or no results just means no fallback, it'll keep looking in the channel's messages
                try {
                  const results = await searchGoogleImages(context, {
                    query: value,
                    safe: DefaultParameters.safe(context),
                  });
                  if (results.length) {
                    const result = results[Math.floor(Math.random() * results.length)];
                    urls.push(result.imageUrl);
                  }
                } catch(error) {

                }
              }; break;
              case UserSettingsFallbacksMediaImageTypes.IMAGINE: {
                const job = await utilitiesMLImagine(context, {
                  query: value,
                  upload: true,
                }).then((x) => jobWaitForResult(context, x));
                if (job.result.error) {
                  throw new Error(`**Imagine Error**: ${job.result.error}`);
                }
                if (!job.result.response) {
                  throw new Error('Imagine did not return a response (Should not happen, report this)');
                }
                const { storage } = job.result.response.items[0];
                if (storage) {
                  urls.push(storage.urls.cdn);
                }
              }; break;
              case UserSettingsFallbacksMediaImageTypes.SEARCH_DUCK_DUCK_GO_IMAGES: {
                try {
                  const { results } = await searchDuckDuckGoImages(context, {
                    query: value,
                    safe: DefaultParameters.safe(context),
                  });
                  if (results.length) {
                    const result = results[Math.floor(Math.random() * results.length)];
                    urls.push(result.proxy_url);
                  }
                } catch(error) {

                }
              }; break;
            }
          }
        }
      }
    }

    if (urls.length < minAmount && urls.length < maxAmount) {
      // the user's Select Media before the history, what's still missing after it comes from the history
      const selected = await findSelectedMediaUrls(context, mediaSearchOptions);
      if (selected) {
        let used = false;
        for (let url of selected.urls) {
          if (maxAmount <= urls.length) {
            break;
          }
          if (!urls.includes(url)) {
            urls.push(url);
            used = true;
          }
        }
        if (used) {
          markSelectedMediaUsed(context, selected.selection);
        }
      }
    }

    if (urls.length < minAmount && urls.length < maxAmount) {
      // minAmount amount, fetch messages then go through each one and do `findMediaUrlInMessage` until minAmount are filled up
      const before = (context instanceof Command.Context) ? context.messageId : undefined;
      {
        const beforeId = (before) ? BigInt(before) : null;
        const messages = getRecentCachedChannelMessages(context).filter((message) => {
          if (message.interaction && message.hasFlagEphemeral && message.interaction.user.id !== context.userId) {
            return false;
          }
          if (beforeId) {
            return BigInt(message.id) < beforeId;
          }
          return true;
        }).slice(0, MEDIA_HISTORY_LIMIT);
        for (let message of messages) {
          if ((minAmount && minAmount <= urls.length) || maxAmount <= urls.length) {
            break;
          }
          if (checkedMessageIds.has(message.id)) {
            continue;
          }
          checkedMessageIds.add(message.id);
          for (let url of findMediaUrlsInMessage(message, mediaSearchOptions)) {
            urls.push(url);
          }
        }
      }

      if (
        (urls.length < minAmount && urls.length < maxAmount) &&
        ((context.inDm && context.isBotPresent) || (context.channel && context.channel.canReadHistory))
      ) {
        const messages = await context.rest.fetchMessages(context.channelId!, {before, limit: MEDIA_HISTORY_LIMIT});
        for (let [messageId, message] of messages) {
          if ((minAmount && minAmount <= urls.length) || maxAmount <= urls.length) {
            break;
          }
          if (checkedMessageIds.has(messageId)) {
            continue;
          }
          for (let url of findMediaUrlsInMessage(message, mediaSearchOptions)) {
            urls.push(url);
          }
        }
      }
    }

    if (minAmount && urls.length < minAmount) {
      throw new UserError(getCachedTranslator(context).translate('params.not_enough_media', {amount: minAmount}));
    }

    // each different url once, at the same time (message links are fetched), in their order
    const slicedUrls = urls.slice(0, maxAmount);
    const uniqueUrls = Array.from(new Set(slicedUrls));
    const resolvedUrls = await Promise.all(uniqueUrls.map((url) => getOrFetchRealUrl(context, url, mediaSearchOptions)));
    const filteredUrls = new Map<string, string | null>(uniqueUrls.map((url, index) => [url, resolvedUrls[index]]));
    const parsedUrls: Array<string> = [];
    for (let url of slicedUrls) {
      const filtered = filteredUrls.get(url);
      if (filtered) {
        parsedUrls.push(filtered);
      }
    }

    // some urls can fail to resolve, check what's actually left
    if (minAmount && parsedUrls.length < minAmount) {
      throw new UserError(getCachedTranslator(context).translate('params.not_enough_media', {amount: minAmount}));
    }

    if (mediaSearchOptions.positional && !foundFromText) {
      return [true, parsedUrls]; // tell parser to skip text
    }
    return parsedUrls;
  }
}


// if a single argument points to media (a url, user, emoji or `^`)
// users by name or id are looked up, so an unknown `@someone` stays in the text instead of being dropped
async function isMediaArgument(
  value: string,
  context: Command.Context | Interaction.InteractionContext,
): Promise<boolean> {
  const parts = stringArguments(value);
  if (!parts.length) {
    return false;
  }
  for (let part of parts) {
    if (DefaultParameters.lastMediaPosition(part)) {
      continue;
    }
    if ((part.includes('#') && !part.startsWith('#')) || part.startsWith('@')) {
      const found = await findMemberByChunkText(context, (part.startsWith('@')) ? part.slice(1) : part).catch(() => null);
      if (found) {
        continue;
      }
      return false;
    }
    if (isSnowflake(part)) {
      const found = await fetchMemberOrUserById(context, part).catch(() => null);
      if (found) {
        continue;
      }
      return false;
    }
    let matched = false;
    for (let name of [DiscordRegexNames.TEXT_URL, DiscordRegexNames.MENTION_USER, DiscordRegexNames.EMOJI]) {
      const { matches } = discordRegex(name, part) as {matches: Array<any>};
      if (matches.length) {
        matched = true;
        break;
      }
    }
    if (matched) {
      continue;
    }
    const emojis = onlyEmoji(part);
    if (!emojis || !emojis.length || emojis.join('') !== part) {
      return false;
    }
  }
  return true;
}


// `mediaUrlsLeading` and `textAfterLeadingMedia` both split the same content, so share the user lookups
const leadingMediaCache = new WeakMap<object, Map<string, Promise<{media: Array<string>, text: string}>>>();

// splits off up to `maxAmount` leading media arguments, so `@cake @notsobot make them kiss` gives the two users and `make them kiss`
export function splitLeadingMediaArguments(
  value: string,
  maxAmount: number,
  context: Command.Context | Interaction.InteractionContext,
): Promise<{media: Array<string>, text: string}> {
  let cache = leadingMediaCache.get(context);
  if (!cache) {
    cache = new Map();
    leadingMediaCache.set(context, cache);
  }
  const key = `${maxAmount}:${value}`;
  let promise = cache.get(key);
  if (!promise) {
    promise = (async () => {
      const media: Array<string> = [];
      let text = value.trim();
      while (text && media.length < maxAmount) {
        const [ part, rest ] = getFirstArgument(text);
        if (!(await isMediaArgument(part, context))) {
          break;
        }
        media.push(part);
        text = rest.trim();
      }
      return {media, text};
    })();
    cache.set(key, promise);
  }
  return promise;
}


// use with `consume: true` before a `textAfterLeadingMedia` argument, it never consumes the content itself
export function mediaUrlsLeading(
  mediaSearchOptions: FindMediaUrlsOptions = {},
): (x: string, context: Command.Context | Interaction.InteractionContext) => Promise<[true, Array<string>]> {
  const maxAmount = mediaSearchOptions.maxAmount || 2;
  const parse = mediaUrls({...mediaSearchOptions, positional: true});
  return async (value: string, context: Command.Context | Interaction.InteractionContext) => {
    const { media } = await splitLeadingMediaArguments(value, maxAmount, context);
    const result = await parse(media.join(' '), context);
    const urls = (result[0] === true) ? result[1] as Array<string> : result as Array<string>;
    return [true, urls];
  };
}


// the text left after `mediaUrlsLeading` takes its media arguments, with mentions parsed
export function textAfterLeadingMedia(
  maxAmount: number,
): (x: string, context: Command.Context | Interaction.InteractionContext) => Promise<string> {
  return async (value: string, context: Command.Context | Interaction.InteractionContext) => {
    const { text } = await splitLeadingMediaArguments(value, maxAmount, context);
    return targetTextWithParsedMentions(text, context);
  };
}


export function mediaUrlPositional(
  mediaSearchOptions: FindMediaUrlOptions = {},
): (x: string, context: Command.Context | Interaction.InteractionContext) => Promise<string | null | undefined | [true, null | string | undefined]> {
  const customLastMediaUrl = DefaultParameters.lastMediaUrl(mediaSearchOptions);

  const findAudio = (!mediaSearchOptions || mediaSearchOptions.audio || mediaSearchOptions.audio === undefined);
  const findVideo = (!mediaSearchOptions || mediaSearchOptions.video || mediaSearchOptions.video === undefined);
  return async (value: string, context: Command.Context | Interaction.InteractionContext) => {
    if (context.metadata && context.metadata.shouldSkipMediaCheck) {
      return [true, 'https://notsobot.com'];
    }

    // `^` is the last media, `^2` the one before it, with the message's attachments and the reply counted as the newest
    const position = (value) ? DefaultParameters.lastMediaPosition(value) : null;

    try {
      // so `^2` can't stop at the attachment/reply checks below, `^` still goes through them like before
      if (position && 1 < position) {
        return await customLastMediaUrl(context, position) || undefined;
      }

      if (context instanceof Command.Context) {
        // check the message's attachments/stickers first
        {
          const url = findMediaUrlInMessage(context.message, value, mediaSearchOptions, true);
          if (url) {
            // if the url matches the one in text or is in embed, e.g. a proxy url then use tell the parser that the first value in string is the url
            if (url === value) {
              return url;
            }

            const inEmbed = context.message.embeds.some((embed) => {
              return url === findMediaUrlInEmbed(embed, false, mediaSearchOptions);
            });
            if (inEmbed) {
              return url;
            }

            return [true, url];
          }
        }

        // check for reply and if it has an media
        {
          const message = await fetchReplyMessage(context);
          if (message) {
            const url = findUrlInMessages([message], mediaSearchOptions);
            if (url) {
              const realUrl = await getOrFetchRealUrl(context, url, mediaSearchOptions);
              return [true, realUrl];
            }
          }
        }
      }

      if (value) {
        // get last image then
        if (position) {
          return await customLastMediaUrl(context, position) || undefined;
        }

        // if it's a url
        {
          const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, value) as {matches: Array<{text: string}>};
          if (matches.length) {
            let [ { text } ] = matches;

            // a message link is that message's media (the url in its text without any). the user has to be able to
            // read it, a `DiscordLinkError` says why not
            if (parseDiscordMessageLink(text)) {
              return await getOrFetchRealUrl(context, text, mediaSearchOptions);
            }
            if (isDiscordNonMediaLink(text)) {
              throw await createDiscordLinkError(context, 'params.media_discord_link');
            }
            text = await getOrRefreshAttachmentUrl(context, text);

            if (context instanceof Command.Context && (!findAudio && !findVideo)) {
              if (!context.message.embeds.length) {
                await Timers.sleep(1000);
              }
              const url = findMediaUrlInMessages([context.message], mediaSearchOptions);
              return url || text;
            } else {
              return text;
            }
          }
        }

        // it's in the form of username#discriminator
        if ((value.includes('#') && !value.startsWith('#')) || value.startsWith('@')) {
          if (value.startsWith('@')) {
            value = value.slice(1);
          }
          const found = await findMemberByChunkText(context, value);
          if (found) {
            return found.avatarUrlFormat(null, {size: 1024});
          }
          return null;
        }

        // it's in the form of <@123>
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
          if (context instanceof Command.Context && context.message.mentions.has(userId)) {
            user = context.message.mentions.get(userId) as Structures.Member | Structures.User;
          } else if (context.guild && context.guild.members.has(userId)) {
            user = context.guild.members.get(userId)!;
          } else if (context.users.has(userId)) {
            user = context.users.get(userId)!;
          } else {
            try {
              user = await context.rest.fetchUser(userId);
            } catch(error) {
              
            }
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
              const codepoint = toCodePointForTwemoji(emoji);
              return CUSTOM.TWEMOJI_SVG(codepoint);
            }
          }
        }

        // return the last image and skip parse
        return [true, await customLastMediaUrl(context) || undefined];
      }
    } catch(error) {
      if (error instanceof DiscordLinkError || error instanceof SelectedMediaKindError) {
        throw error;
      }
      return null;
    }
    return await customLastMediaUrl(context) || undefined;
  };
}


// returns undefined if it couldn't find any messages in the past
// returns null if a value was provided
export function lastMediaUrl(
  mediaSearchOptions: FindMediaUrlOptions = {},
): (x: string, context: Command.Context | Interaction.InteractionContext) => Promise<string | null | undefined> {
  const customMediaUrl = mediaUrl(mediaSearchOptions);
  const customLastMediaUrl = DefaultParameters.lastMediaUrl(mediaSearchOptions);

  return async (value: string, context: Command.Context | Interaction.InteractionContext) => {
    // a pipe step's media is the pipe's, like `mediaUrl`. a step without one typed used to search the channel's history
    // (fetching it when the cache had no media) for a url the pipe then replaced
    if (context.metadata && context.metadata.shouldSkipMediaCheck) {
      return 'https://notsobot.com';
    }

    // `^2` counts the slash attachments itself
    const position = (value) ? DefaultParameters.lastMediaPosition(value) : null;
    if (context instanceof Interaction.InteractionContext && !(position && 1 < position)) {
      if (context.data.resolved && context.data.resolved.attachments && context.data.resolved.attachments) {
        const attachment = context.data.resolved.attachments.find((x) => !isFileAttachment(x, mediaSearchOptions.skipFiles));
        if (attachment) {
          return attachment.url;
        }
      }
    }

    if (value) {
      return customMediaUrl(value, context);
    }
    return await customLastMediaUrl(context) || undefined;
  };
}


export interface FilePayload {
  // the non media file's url (the `.veg`, `.cube`)
  file?: null | string,
  // with `names`, a leading argument that isn't a url or media, naming a built-in file instead (`xyt rose <media>`)
  name?: null | string,
  url?: null | string,
}

// a VivaVideo template id (`0x060000000000000A`), checked before `isMediaArgument` since all digit ones look like snowflakes
const FILE_PAYLOAD_ID_REGEX = /^(0x)?[0-9a-f]{16}$/i;

export interface FilePayloadOptions {
  names?: boolean,
}

// `veg <veg url> <media>`, an attachment with one of `extensions` (on the message or the one it replies to) takes the
// leading url's place
export function filePayload(
  extensions: string | Array<string>,
  mediaSearchOptions: FindMediaUrlOptions = {},
  payloadOptions: FilePayloadOptions = {},
): (x: string, context: Command.Context) => Promise<FilePayload> {
  if (!Array.isArray(extensions)) {
    extensions = [extensions];
  }
  const skipFiles = extensions;
  const customLastMediaUrl = lastMediaUrl({...mediaSearchOptions, skipFiles});

  return async (value: string, context: Command.Context) => {
    let file = findFileUrlInMessage(context.message, skipFiles);
    if (!file) {
      const message = await fetchReplyMessage(context);
      if (message) {
        file = findFileUrlInMessage(message, skipFiles);
      }
    }

    if (!file && value) {
      const [ first, ...rest ] = value.trim().split(/\s+/);
      const { matches } = discordRegex(DiscordRegexNames.TEXT_URL, first) as {matches: Array<{text: string}>};
      if (matches.length) {
        file = matches[0].text;
        value = rest.join(' ');
      }
    }

    // `xyt 0x060000000000000A <media>`, `xyt "pink rose" <media>`: quoted for names with spaces
    let name: null | string = null;
    if (!file && value && payloadOptions.names) {
      const [ first, rest ] = getFirstArgument(value.trim());
      if (first && (FILE_PAYLOAD_ID_REGEX.test(first) || !(await isMediaArgument(first, context)))) {
        name = first;
        value = rest;
      }
    }

    const url = await customLastMediaUrl(value, context);
    return {file, name, url};
  };
}


export async function prefixedCommand(
  value: string,
  context: Command.Context | Interaction.InteractionContext
): Promise<Command.Command | null> {
  let command: Command.Command | null = null;
  if (!value) {
    return command;
  }

  if (context.commandClient) {
    for (let cmd of context.commandClient.commands) {
      if (cmd.metadata && cmd.metadata.id === value) {
        command = cmd;
        break;
      }
    }
    if (command === null) {
      command = await context.commandClient.getCommand({content: value, prefix: ''});
      if (command && !command.name) {
        command = null;
      }
    }
  }

  return command;
}


export function codeblock(
  value: string,
): {language?: string, text: string} {
  const { matches } = discordRegex(DiscordRegexNames.TEXT_CODEBLOCK, value) as {matches: Array<{language?: string, text: string}>};
  if (matches.length) {
    return matches[0];
  }
  return {text: value};
}


export interface SizeOrScale {
  scale?: number,
  size?: string,
}

export function sizeOrScale(value: string, context?: Command.Context | Interaction.InteractionContext): SizeOrScale {
  const response: SizeOrScale = {};
  if (!value) {
    return response;
  }
  if (isNaN(value as any)) {
    value = value.replace(/\(|\)/g, '').replace(/x/g, ',');
    if (value.includes(',')) {
      const parts = value.split(',');
      if (2 <= parts.length) {
        const width = parseInt(parts.shift()!) || -1;
        const height = parseInt(parts.shift()!) || -1;
        response.size = `${width}x${height}`;
      } else {
        response.size = String(parts.shift()!);
      }
    } else {
      throw new UserError(getCachedTranslator(context).translate('params.size_format'));
    }
  } else {
    if (value.includes('.')) {
      response.scale = parseFloat(value);
    } else {
      const x = parseInt(value);
      if (x < 8) {
        // if its under 8, assume its a scale
        response.scale = x;
      } else {
        response.size = String(x);
      }
    }
  }
  return response;
}


const QuotesAll = {
  '"': '"',
  '\'': '\'',
  '’': '’',
  '‚': '‛',
  '“': '”',
  '„': '‟',
  '「': '」',
  '『': '』',
  '〝': '〞',
  '﹁': '﹂',
  '﹃': '﹄',
  '＂': '＂',
  '｢': '｣',
  '«': '»',
  '《': '》',
  '〈': '〉',
};

const Quotes = {
  END: Object.values(QuotesAll),
  START: Object.keys(QuotesAll),
};

// `anyWhitespace`: newlines/tabs split too (media urls pasted one per line), tags keep splitting on spaces only, their
// `{args}` would change otherwise
export function stringArguments(value: string, anyWhitespace: boolean = false): Array<string> {
  const results: Array<string> = [];
  while (value.length) {
    let result = value.slice(0, 1);
    value = value.slice(1);

    // check to see if this word starts with any of the quote starts
    // if yes, then continue onto the next word
    if (Quotes.START.includes(result)) {
      let index = value.indexOf((QuotesAll as any)[result], 1);
      if (index !== -1) {
        result = value.slice(0, index);
        value = value.slice(index + 1).trim();
        results.push(result);
        continue;
      }
    }
    // check for the next space, if not then we consume the whole thing
    let index = (anyWhitespace) ? value.search(/\s/) : value.indexOf(' ');
    if (index === -1) {
      result += value.slice(0, value.length);
      value = '';
    } else {
      result += value.slice(0, index);
      value = value.slice(index).trim();
    }
    results.push(result);
  }
  return results;
}
