import { ShardClient, Structures } from 'detritus-client';

import { MessageComponentCustomIds } from './constants';
import { SentryCommandContext, findComponentListener, getComponentListenerContext, getContextCommandId } from './sentry';


// counts of what isn't a command use: buttons and select menus pressed, prefixed messages that matched no command, and
// premium links shown. no user, server or channel ids, only what was pressed or shown and how often. this cluster's
// counts go out with its metrics report (`listeners/metricsinterval.ts`, every 15 seconds), the api adds them to
// clickhouse's `bot_usage_events` by the hour, so a press never costs a request of its own
// the kinds and lengths have to match notsobot.api's `PutInfoMetricsEvent`

export enum UsageEventKinds {
  // `name` is the static button's id prefix (`auto-embed-undo`, `music-controls`), or the command a reply's own
  // buttons were made by (`stale` for a press nothing listens for anymore, `unknown` for buttons made outside a
  // command). `detail` is which button, when it has a name of its own
  COMPONENT = 'component',
  // `name` is the first word after the prefix, lowercased and cut to `UNKNOWN_COMMAND_MAX_LENGTH`
  UNKNOWN_COMMAND = 'unknown_command',
  // `name` is what the premium link was offered for (`UpsellFeatures`), `detail` the command it was shown on
  UPSELL = 'upsell',
}

// what an upsell was for, the stats page names them
export enum UpsellFeatures {
  // animated input exceeded free frame limit (`MEDIA_TOO_MANY_FRAMES`)
  ANIMATED_FRAMES = 'animated_frames',
  // a command (or an option) only a tier has, the command's own gate (`CommandGate` premium)
  COMMAND = 'command',
  CODE_TIME = 'code_time',
  CREDITS = 'credits',
  // manual `.dl` on an auto-embeddable site
  DOWNLOAD_AUTO_EMBED = 'download_auto_embed',
  // `.download` capped the quality, a higher tier gets the best one
  DOWNLOAD_QUALITY = 'download_quality',
  FILE_SIZE = 'file_size',
  // `fonts list`'s line about saved fonts
  FONTS = 'fonts',
  // the free queue's "premium has its own, faster line" while a job waits far back in it
  JOB_QUEUE = 'job_queue',
  // finished free job that waited >= 5s in `low` queue
  JOB_QUEUE_WAIT = 'job_queue_wait',
  JOB_TIME = 'job_time',
  // a premium server perk on a server without it (`musicPremiumUpsell`)
  MUSIC_PREMIUM_SERVER = 'music_premium_server',
  // the api's PREMIUM_REQUIRED for a premium server perk
  PREMIUM_SERVER = 'premium_server',
  // the api's PREMIUM_REQUIRED for a tier
  PREMIUM_REQUIRED = 'premium_required',
  // render or code allowance limit reached (`RENDER_LIMIT`)
  RENDER_LIMIT = 'render_limit',
  SERVER_AI = 'server_ai',
  // auto-embed's settings, the sites only a tier can turn on
  SETTINGS_AUTO_EMBED = 'settings_auto_embed',
  // still image shrunk to 2048px on free tier when premium keeps up to 4096px
  STILL_SIZE = 'still_size',
  // voice clones and paid voices without credits for them
  VOICE_CREDITS = 'voice_credits',
}

export interface UsageEvent {
  count: number,
  detail: string,
  kind: UsageEventKinds,
  name: string,
}

export const USAGE_EVENT_NAME_MAX_LENGTH = 64;
export const UNKNOWN_COMMAND_MAX_LENGTH = 32;
// different names a cluster keeps between reports, the rest are counted under `OVERFLOW_NAME` (a flood of made up
// words, an api outage piling reports up)
const MAX_USAGE_EVENTS = 2000;
const OVERFLOW_NAME = '(other)';

// a custom id a button was given in the code (`next`, `play-again`), not detritus' random snowflake or one with ids in it
const REGEX_NAMED_CUSTOM_ID = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;

// the static ids whose next part says which of its buttons it was (`music-controls.skip`, `guild-report.resolve`), the
// others have ids or codes there. read when pressed, not copied into a list at load (an import cycle would copy
// undefined, see the bot's other top-level constants)
function hasStaticAction(staticId: MessageComponentCustomIds): boolean {
  switch (staticId) {
    case MessageComponentCustomIds.ACTIVITY_GAME:
    case MessageComponentCustomIds.GUILD_REPORT:
    case MessageComponentCustomIds.GUILD_WARNING:
    case MessageComponentCustomIds.MUSIC_CONTROLS:
      return true;
  }
  return false;
}

// kept on the process like metrics.ts' counters, a `.refresh` reloads this module but not everything that records
const state: {events: Map<string, UsageEvent>} =
  (globalThis as any).notsobotUsageEventsState = (globalThis as any).notsobotUsageEventsState || {events: new Map()};
const { events } = state;


export function recordUsageEvent(kind: UsageEventKinds, name: string, detail: string = '', count: number = 1): void {
  name = name.slice(0, USAGE_EVENT_NAME_MAX_LENGTH);
  detail = detail.slice(0, USAGE_EVENT_NAME_MAX_LENGTH);
  let key = JSON.stringify([kind, name, detail]);
  if (!events.has(key) && MAX_USAGE_EVENTS <= events.size) {
    name = OVERFLOW_NAME;
    detail = '';
    key = JSON.stringify([kind, name, detail]);
  }
  let event = events.get(key);
  if (!event) {
    event = {count: 0, detail, kind, name};
    events.set(key, event);
  }
  event.count += count;
}

// hands over everything since the last report and starts over
export function takeUsageEvents(): Array<UsageEvent> {
  const taken = Array.from(events.values());
  events.clear();
  return taken;
}

// puts back a report that didn't make it to the api, so the next one includes it
export function restoreUsageEvents(taken: Array<UsageEvent>): void {
  for (let event of taken) {
    recordUsageEvent(event.kind, event.name, event.detail, event.count);
  }
}


// the static id a custom id starts with, null for a listener's own button
function getStaticCustomId(customId: string): MessageComponentCustomIds | null {
  for (let id of Object.values(MessageComponentCustomIds)) {
    if (customId === id || customId.startsWith(id + '.')) {
      return id;
    }
  }
  return null;
}

function getNamedCustomId(customId: string | undefined): string {
  return (customId && REGEX_NAMED_CUSTOM_ID.test(customId)) ? customId : '';
}

// a button or select menu pressed, from the components listener before anything answers it: the static ones by their
// id, a reply's own by the command that made it (the listener has to be looked up before it runs, a press that ends it
// would find nothing after). never the custom id's ids or codes, or the values picked
export function recordComponentPress(shard: ShardClient, interaction: Structures.Interaction): void {
  const data = interaction.data as Structures.InteractionDataComponent | undefined;
  const customId = (data && data.customId) || '';
  if (!customId) {
    return;
  }
  const staticId = getStaticCustomId(customId);
  if (staticId) {
    const parts = customId.split('.');
    let detail = '';
    if (staticId === MessageComponentCustomIds.AUTO_EMBED_UNDO) {
      // `auto-embed-undo.{userId}.{messageId}`: the poster undoing their own, or someone else trying (moderators can)
      detail = (parts[1] === interaction.userId) ? 'poster' : 'other';
    } else if (hasStaticAction(staticId)) {
      detail = getNamedCustomId(parts[1]);
    }
    recordUsageEvent(UsageEventKinds.COMPONENT, staticId, detail);
    return;
  }
  const listener = findComponentListener(shard, interaction);
  if (!listener) {
    recordUsageEvent(UsageEventKinds.COMPONENT, 'stale');
    return;
  }
  const context = getComponentListenerContext(listener);
  const commandId = (context) ? getContextCommandId(context) : null;
  recordUsageEvent(UsageEventKinds.COMPONENT, commandId || 'unknown', getNamedCustomId(customId));
}


// what a prefixed message that matched no command gets counted as: its first word, lowercased and cut short, nothing
// else from it. '' for one that isn't counted, words without a letter (`...`, `.-.`) are faces, not commands
export function getUnknownCommandWord(content: string): string {
  const word = content.trim().split(/\s/, 1)[0].toLowerCase();
  if (!word || !/\p{L}/u.test(word)) {
    return '';
  }
  return Array.from(word).slice(0, UNKNOWN_COMMAND_MAX_LENGTH).join('');
}

export function recordUnknownPrefixCommand(word: string): void {
  if (word) {
    recordUsageEvent(UsageEventKinds.UNKNOWN_COMMAND, word);
  }
}


// a premium link shown (an impression, the link goes straight to discord's store so its clicks can't be counted)
export function recordUpsell(context: SentryCommandContext | null | undefined, feature: UpsellFeatures): void {
  const commandId = (context) ? getContextCommandId(context) : null;
  recordUsageEvent(UsageEventKinds.UPSELL, feature, commandId || '');
}
