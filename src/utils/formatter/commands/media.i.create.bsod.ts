import { Command, Interaction } from 'detritus-client';

import { mediaICreateBsod, mediaICreateBsodStopCodes } from '../../../api';
import type { RequestContext } from '../../../api';
import type { RestResponsesRaw } from '../../../api/types';
import { DefaultParameters, mediaReply } from '../../../utils';
import { UserError } from '../../errors';
import { getTranslator } from '../../i18n';

import { parseColor } from './media.i.create.winerror';


export const COMMAND_ID = 'media.i.create.bsod';

// the api draws the screens with its own renderer, modelled on this generator's eras, wording and colours
export const CREDITS = [{name: 'Windows BSOD Generator on Perchance', url: 'https://perchance.org/bsod-generator'}];

// the api's system ids and how they're shown, oldest first
export const BsodSystems = Object.freeze({
  WIN_1: 'win1',
  WIN_3: 'win3',
  NT: 'nt',
  WIN_9X: 'win9x',
  WIN_2000: 'win2000',
  XP: 'winxp',
  WIN_7: 'win7',
  WIN_8: 'win8',
  PHONE: 'phone',
  XBOX: 'xbox',
  WIN_10: 'win10',
  WIN_11: 'win11',
  WIN_11_24H2: 'win11-24h2',
});

export const BsodSystemsToText = Object.freeze({
  [BsodSystems.WIN_1]: 'Windows 1.01',
  [BsodSystems.WIN_3]: 'Windows 3.x',
  [BsodSystems.NT]: 'Windows NT 3.x/4.0',
  [BsodSystems.WIN_9X]: 'Windows 95/98/ME',
  [BsodSystems.WIN_2000]: 'Windows 2000',
  [BsodSystems.XP]: 'Windows XP',
  [BsodSystems.WIN_7]: 'Windows Vista/7',
  [BsodSystems.WIN_8]: 'Windows 8/8.1',
  [BsodSystems.PHONE]: 'Windows Phone',
  [BsodSystems.XBOX]: 'Xbox One/Series',
  [BsodSystems.WIN_10]: 'Windows 10',
  [BsodSystems.WIN_11]: 'Windows 11',
  [BsodSystems.WIN_11_24H2]: 'Windows 11 24H2',
});

// what `-os` takes besides the ids, `windows` and spaces dropped first
const SYSTEM_ALIASES: Record<string, string> = Object.freeze({
  '1': 'win1', '1.0': 'win1', '1.01': 'win1', '2': 'win1', '2.0': 'win1',
  '3': 'win3', '3.0': 'win3', '3.1': 'win3', '31': 'win3', '3.x': 'win3',
  'nt': 'nt', 'nt3': 'nt', 'nt3.5': 'nt', 'nt4': 'nt', 'nt4.0': 'nt', 'nt3.x': 'nt',
  '95': 'win9x', '98': 'win9x', 'me': 'win9x', '9x': 'win9x', 'millennium': 'win9x',
  '2000': 'win2000', '2k': 'win2000', 'xp': 'winxp', 'vista': 'win7', '7': 'win7',
  '8': 'win8', '8.1': 'win8', '10rtm': 'win8', 'phone': 'phone', 'wp': 'phone', 'mobile': 'phone',
  'xbox': 'xbox', 'xboxone': 'xbox', 'xboxseries': 'xbox', '10': 'win10', '11': 'win11',
  '24h2': 'win11-24h2', '1124h2': 'win11-24h2', '11new': 'win11-24h2',
});

// shown when `-os` isn't one of them
const SYSTEM_NAMES = ['1', '3', 'nt', '9x', '2000', 'xp', '7', '8', 'phone', 'xbox', '10', '11', '24h2'];

export const BsodFormats = Object.freeze({
  STOP: 'stop',
  WINLOGON: 'winlogon',
  REGISTRY: 'registry',
  HALTED: 'halted',
  BOOT: 'boot',
  RECOVERY: 'recovery',
  REPAIR: 'repair',
  CLOSE: 'close',
  BUSY: 'busy',
  PROTECTION: 'protection',
  PHONE_BSOD: 'pbsod',
  PHONE_SAD: 'psad',
  PHONE_UPDATE: 'pupdate',
  GEARS: 'gears',
  OFFLINE: 'offline',
  QMR: 'qmr',
});

export const BsodFormatsToText = Object.freeze({
  [BsodFormats.STOP]: 'Stop error',
  [BsodFormats.WINLOGON]: 'Winlogon failure',
  [BsodFormats.REGISTRY]: 'Registry failure',
  [BsodFormats.HALTED]: 'System halted',
  [BsodFormats.BOOT]: 'Boot error',
  [BsodFormats.RECOVERY]: 'Recovery',
  [BsodFormats.REPAIR]: 'Automatic Repair',
  [BsodFormats.CLOSE]: 'Close program',
  [BsodFormats.BUSY]: 'System busy',
  [BsodFormats.PROTECTION]: 'Protection error',
  [BsodFormats.PHONE_BSOD]: 'Phone blue screen',
  [BsodFormats.PHONE_SAD]: 'Phone sad face',
  [BsodFormats.PHONE_UPDATE]: 'Phone update',
  [BsodFormats.GEARS]: 'Phone gears',
  [BsodFormats.OFFLINE]: 'Xbox offline',
  [BsodFormats.QMR]: 'Quick Machine Recovery',
});

const FORMAT_ALIASES: Record<string, string> = Object.freeze({
  'bsod': 'stop', 'stoperror': 'stop', 'c000021a': 'winlogon', 'automaticrepair': 'repair', 'closeprogram': 'close',
  'phone': 'pbsod', 'phonesad': 'psad', 'phoneupdate': 'pupdate', 'quickmachinerecovery': 'qmr',
});

export const BsodStyles = Object.freeze({
  AUTHENTIC: 'authentic',
  WIN_31: 'win31',
  MAC: 'mac',
  GURU: 'guru',
  SAD: 'sad',
  SYSTEMD: 'systemd',
});

export const BsodStylesToText = Object.freeze({
  [BsodStyles.AUTHENTIC]: 'Authentic',
  [BsodStyles.WIN_31]: 'Windows 3.1',
  [BsodStyles.MAC]: 'Mac kernel panic',
  [BsodStyles.GURU]: 'Amiga Guru Meditation',
  [BsodStyles.SAD]: 'Sad Mac',
  [BsodStyles.SYSTEMD]: 'systemd',
});

const STYLE_ALIASES: Record<string, string> = Object.freeze({
  '3.1': 'win31', '31': 'win31', 'panic': 'mac', 'macos': 'mac', 'kernelpanic': 'mac', 'amiga': 'guru',
  'sadmac': 'sad', 'bomb': 'sad', 'linux': 'systemd',
});

export const BsodThemes = Object.freeze({
  AUTHENTIC: 'authentic',
  BLUE: 'blue',
  CLASSIC: 'classic',
  NT_BLUE: 'ntblue',
  NAVY: 'navy',
  CERULEAN: 'cerulean',
  BLACK: 'black',
  GREEN: 'green',
  RED: 'red',
  ORANGE: 'orange',
  PURPLE: 'purple',
  YELLOW: 'yellow',
  WHITE: 'white',
  RECOVERY: 'recovery',
});

export const BsodThemesToText = Object.freeze({
  [BsodThemes.AUTHENTIC]: 'Authentic',
  [BsodThemes.BLUE]: 'Blue',
  [BsodThemes.CLASSIC]: 'Classic blue',
  [BsodThemes.NT_BLUE]: 'NT blue',
  [BsodThemes.NAVY]: 'Navy',
  [BsodThemes.CERULEAN]: 'Cerulean',
  [BsodThemes.BLACK]: 'Black',
  [BsodThemes.GREEN]: 'Green',
  [BsodThemes.RED]: 'Red',
  [BsodThemes.ORANGE]: 'Orange',
  [BsodThemes.PURPLE]: 'Purple',
  [BsodThemes.YELLOW]: 'Yellow',
  [BsodThemes.WHITE]: 'White',
  [BsodThemes.RECOVERY]: 'Recovery blue',
});

const THEME_ALIASES: Record<string, string> = Object.freeze({
  'nt': 'ntblue', 'insider': 'green', 'ysod': 'yellow', 'brightblue': 'blue',
});

export const BsodAspects = Object.freeze({
  WIDE: '16:9',
  CLASSIC: '4:3',
  PORTRAIT: '9:16',
});

export const BsodAspectsToText = Object.freeze({
  [BsodAspects.WIDE]: '16:9',
  [BsodAspects.CLASSIC]: '4:3',
  [BsodAspects.PORTRAIT]: '9:16 (portrait)',
});

const ASPECT_ALIASES: Record<string, string> = Object.freeze({
  '16x9': '16:9', '169': '16:9', 'wide': '16:9', 'widescreen': '16:9',
  '4x3': '4:3', '43': '4:3',
  '9x16': '9:16', '916': '9:16', 'portrait': '9:16', 'vertical': '9:16', 'tall': '9:16',
});

export const BsodResolutions = Object.freeze({
  HD: '720',
  FHD: '1080',
  QHD: '1440',
  UHD: '2160',
});

export const BsodResolutionsToText = Object.freeze({
  [BsodResolutions.HD]: '720p',
  [BsodResolutions.FHD]: '1080p',
  [BsodResolutions.QHD]: '1440p',
  [BsodResolutions.UHD]: '4K (2160p)',
});

const RESOLUTION_ALIASES: Record<string, string> = Object.freeze({
  'hd': '720', 'fhd': '1080', 'fullhd': '1080', 'qhd': '1440', '2k': '1440', 'uhd': '2160', '4k': '2160',
});

const SEED_MAX = 2 ** 31 - 1;


function parseOneOf(value: string, choices: Record<string, string>, aliases: Record<string, string>): string | null {
  const text = value.trim().toLowerCase();
  const values: Array<string> = Object.values(choices);
  if (values.includes(text)) {
    return text;
  }
  const key = text.replace(/[\s_-]/g, '').replace(/^(\d+)p$/, '$1');
  if (values.includes(key)) {
    return key;
  }
  return aliases[key] || null;
}

export function parseSystem(value: string): string | null {
  const text = value.trim().toLowerCase();
  const systems: Array<string> = Object.values(BsodSystems);
  if (systems.includes(text)) {
    return text;
  }
  const key = text.replace(/windows|[\s_-]/g, '').replace(/^win(?=\d)/, '');
  return SYSTEM_ALIASES[key] || null;
}

// `0x0000000A,0x2 3`: up to 4 hex numbers, split by commas or spaces
function parseParams(value: string): Array<string> | null {
  const params = value.split(/[\s,]+/).filter(Boolean);
  if (4 < params.length || params.some((x) => !/^(?:0x)?[0-9a-f]{1,16}$/i.test(x))) {
    return null;
  }
  return params;
}


export interface CommandArgs {
  aspect?: string,
  bg?: string,
  bit64?: boolean,
  code?: string,
  crt?: boolean,
  driver?: string,
  face?: string,
  fg?: string,
  format?: string,
  noface?: boolean,
  nopercent?: boolean,
  noqr?: boolean,
  os?: string,
  params?: string,
  percent?: number,
  qr?: string,
  res?: string,
  seed?: number,
  style?: string,
  text?: string,
  theme?: string,
  title?: string,
  url?: string,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { translate } = await getTranslator(context);

  let system: string | undefined;
  if (args.os) {
    system = parseSystem(args.os) || undefined;
    if (!system) {
      throw new UserError(translate('media.winerror.unknown_system', {systems: SYSTEM_NAMES.join(', ')}));
    }
  }

  const choice = (value: string | undefined, choices: Record<string, string>, aliases: Record<string, string>) => {
    if (!value) {
      return undefined;
    }
    const parsed = parseOneOf(value, choices, aliases);
    if (!parsed) {
      throw new UserError(translate('media.bsod.unknown_choice', {
        choices: Object.values(choices).join(', '),
        value: value.slice(0, 32),
      }));
    }
    return parsed;
  };
  const format = choice(args.format, BsodFormats, FORMAT_ALIASES);
  const style = choice(args.style, BsodStyles, STYLE_ALIASES);
  const theme = choice(args.theme, BsodThemes, THEME_ALIASES);
  const aspect = choice(args.aspect, BsodAspects, ASPECT_ALIASES);
  const resolution = choice(args.res, BsodResolutions, RESOLUTION_ALIASES);

  const color = (value: string | undefined) => {
    if (!value) {
      return undefined;
    }
    const parsed = parseColor(value);
    if (parsed === null) {
      throw new UserError(translate('media.winerror.bad_color', {color: value.slice(0, 32)}));
    }
    return parsed;
  };
  const backgroundColor = color(args.bg);
  const textColor = color(args.fg);

  let params: Array<string> | undefined;
  if (args.params) {
    params = parseParams(args.params) || undefined;
    if (!params) {
      throw new UserError(translate('media.bsod.bad_params'));
    }
  }

  let percent: number | undefined;
  if (args.percent !== undefined && Number.isFinite(args.percent)) {
    percent = Math.max(0, Math.min(100, Math.round(args.percent)));
  }

  let seed: number | undefined;
  if (args.seed !== undefined && Number.isFinite(args.seed)) {
    seed = Math.abs(Math.trunc(args.seed)) % (SEED_MAX + 1);
  }

  const response = await mediaICreateBsod(context, {
    aspect,
    backgroundColor,
    bit64: args.bit64 || undefined,
    crt: args.crt || undefined,
    driver: (args.driver) ? args.driver.trim().slice(0, 64) : undefined,
    face: (args.face) ? args.face.trim().slice(0, 8) : undefined,
    format,
    hideFace: args.noface || undefined,
    hidePercent: args.nopercent || undefined,
    hideQr: args.noqr || undefined,
    params,
    percent,
    qr: (args.qr) ? args.qr.trim().slice(0, 300) : undefined,
    resolution,
    safe: DefaultParameters.safe(context),
    seed,
    stopCode: (args.code) ? args.code.trim().slice(0, 64) : undefined,
    style,
    system,
    text: (args.text) ? args.text.slice(0, 1000) : undefined,
    textColor,
    theme,
    title: (args.title) ? args.title.slice(0, 100) : undefined,
    url: (args.url) ? args.url.trim().slice(0, 200) : undefined,
  });
  return mediaReply(context, response);
}


// stop codes only change when the api is deployed, so each system's list is kept for an hour
const STOP_CODES_EXPIRE = 60 * 60 * 1000;
// when the api couldn't be asked, before it's asked again
const STOP_CODES_RETRY = 60 * 1000;

interface StopCodesCache {
  codes: Array<RestResponsesRaw.MediaICreateBsodStopCode>,
  expires: number,
}

const stopCodes = new Map<string, StopCodesCache>();
const stopCodesPromises = new Map<string, Promise<Array<RestResponsesRaw.MediaICreateBsodStopCode> | null>>();

// a system's stop codes for the slash autocomplete, null when the api never answered
export async function fetchStopCodes(
  context: RequestContext,
  system: string,
): Promise<Array<RestResponsesRaw.MediaICreateBsodStopCode> | null> {
  const cached = stopCodes.get(system);
  if (cached && Date.now() < cached.expires) {
    return cached.codes;
  }
  let promise = stopCodesPromises.get(system);
  if (!promise) {
    promise = (async () => {
      try {
        const { codes } = await mediaICreateBsodStopCodes(context, {system});
        stopCodes.set(system, {codes, expires: Date.now() + STOP_CODES_EXPIRE});
        return codes;
      } catch(error) {
        // the old list is still right, and without one a code can still be typed
        if (cached) {
          cached.expires = Date.now() + STOP_CODES_RETRY;
          return cached.codes;
        }
        return null;
      } finally {
        stopCodesPromises.delete(system);
      }
    })();
    stopCodesPromises.set(system, promise);
  }
  return promise;
}

function normalizeStopCode(value: string): string {
  return value.toLowerCase().replace(/[\s_-]+/g, '');
}

function stopCodeChoiceName(code: RestResponsesRaw.MediaICreateBsodStopCode): string {
  const name = code.label || code.name;
  if (code.hex && !name.toLowerCase().includes(code.hex.toLowerCase())) {
    return `${name} • ${code.hex}`.slice(0, 100);
  }
  return name.slice(0, 100);
}

// choices for the `stop-code` option, `random` first. what's typed is still sent as it is when nothing is picked
export async function stopCodeChoices(
  context: RequestContext,
  system: string | null,
  value: string,
): Promise<Array<{name: string, value: string}>> {
  const codes = await fetchStopCodes(context, (system && parseSystem(system)) || BsodSystems.WIN_10) || [];
  const query = normalizeStopCode(value || '');

  const choices: Array<{name: string, value: string}> = [];
  if (!query || 'random'.startsWith(query)) {
    choices.push({name: 'Random', value: 'random'});
  }
  if (!query) {
    choices.push(...codes.map((code) => ({name: stopCodeChoiceName(code), value: code.name.slice(0, 100)})));
    return choices.slice(0, 25);
  }

  const number = (/^(?:0x)?[0-9a-f]+$/.test(query)) ? parseInt(query.replace(/^0x/, ''), 16) : NaN;
  const matches: Array<{rank: number, code: RestResponsesRaw.MediaICreateBsodStopCode}> = [];
  for (let code of codes) {
    const name = normalizeStopCode(code.name);
    const label = normalizeStopCode(code.label || '');
    let rank = -1;
    if (name === query || (!Number.isNaN(number) && code.hex && parseInt(code.hex.replace(/^0x/i, ''), 16) === number)) {
      rank = 0;
    } else if (name.startsWith(query) || label.startsWith(query)) {
      rank = 1;
    } else if (name.includes(query) || label.includes(query)) {
      rank = 2;
    }
    if (rank !== -1) {
      matches.push({code, rank});
    }
  }
  matches.sort((x, y) => x.rank - y.rank);
  choices.push(...matches.map(({code}) => ({name: stopCodeChoiceName(code), value: code.name.slice(0, 100)})));
  return choices.slice(0, 25);
}
