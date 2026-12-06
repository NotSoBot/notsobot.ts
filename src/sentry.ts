import * as Sentry from '@sentry/node';
import { AsyncLocalStorage } from 'async_hooks';
import * as fs from 'fs';
import * as path from 'path';

import { Command, CommandClient, Interaction, InteractionCommandClient, ShardClient, Structures } from 'detritus-client';
import { EventSubscription } from 'detritus-utils';
import { ClientEvents } from 'detritus-client/lib/constants';
import { getResponseInteractionId } from 'detritus-client/lib/gateway/handlercomponent';

import { JobError, isDiscordEdgeRatelimitError, isDiscordTokenRefusedError } from './api/errors';
import { CommandRunCancelledError, InteractionExpiredError, UserError } from './utils/errors';
import { isTagError } from './utils/tags/exceptions';


// everything sentry goes through here, so events get the same context, grouping and filtering everywhere
//   network errors (dns, connect timeouts, resets) are grouped by code + host and throttled, an outage is one issue
//   http errors are reported where the response is seen (`captureRestResponse`), grouped by route instead of url
//   command errors get the command, user, guild and shard attached, and skip what the reply already explains
// the privacy policy says we don't keep the text of command messages, and sentry only gets "the IDs and command details
// involved in the error", so no message content, option values, prompts or query strings go to it

export type SentryProcess = 'cluster' | 'manager';

export type SentryCommandContext = Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext;

export interface CaptureOptions {
  context?: SentryCommandContext,
  extra?: Record<string, unknown>,
  fingerprint?: Array<string>,
  level?: Sentry.SeverityLevel,
  tags?: Record<string, boolean | number | string | null | undefined>,
  // drop the event if one with the same fingerprint was sent from this process less than this long ago
  throttle?: number,
}


// 160 cluster processes report on their own, so during an outage each sends a network error this often at most
const NETWORK_ERROR_THROTTLE = 5 * 60 * 1000;
// an api deploy recreates its container: nginx answers 502 while the old one drains (up to its 90s graceful timeout)
// and the new one boots, and every cluster sees it at once (~150 events a deploy). its 5xx are only reported once it's
// been unreachable longer than that
const API_RESTART_GRACE = 3 * 60 * 1000;
const RESPONSE_BODY_MAX_LENGTH = 2000;
// our own breadcrumbs, sentry's console/http ones are shared by every command running in the process, so they'd attach
// other users' urls and search terms to an unrelated error
const BREADCRUMB_CATEGORIES: ReadonlyArray<string> = ['gateway'];

// connection level failures, nothing reached the server (or the response never came back)
const NETWORK_ERROR_CODES: ReadonlySet<string> = new Set([
  'EAI_AGAIN',
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EPIPE',
  'ETIMEDOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_CLOSED',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_SOCKET',
]);
// errors without a code that are still just the network
const NETWORK_ERROR_MESSAGES: ReadonlyArray<[string, string]> = [
  ['Opening handshake has timed out', 'WS_HANDSHAKE_TIMEOUT'],
];

// kept on the process instead of this module (like metrics.ts' counters): an owner `.refresh` reloads this file but not
// bot.ts or apievents.ts, which keep calling the first copy. With the storage per copy, the reloaded command clients ran
// commands in the new one while bot.ts' rest response reporting read the old one, so every rest error after a refresh
// lost its command, and the throttles/api down state were split in two
interface SentryState {
  // when this process first saw the api unreachable (a failed events connection or a 502 from it), until it answers again
  apiUnreachableSince: number | null,
  // the command whose run we're in, so errors reported away from it (rest responses) can still say which command it was
  commandContextStorage: AsyncLocalStorage<SentryCommandContext>,
  // the component listener -> the command it was registered under, see `connectComponentCommandContext()`
  componentListenerContexts: WeakMap<object, SentryCommandContext>,
  // fingerprint -> when it was last sent
  lastSentAt: Map<string, number>,
}

const state: SentryState = (globalThis as any).notsobotSentryState = (globalThis as any).notsobotSentryState || {
  apiUnreachableSince: null,
  commandContextStorage: new AsyncLocalStorage<SentryCommandContext>(),
  componentListenerContexts: new WeakMap<object, SentryCommandContext>(),
  lastSentAt: new Map<string, number>(),
};
const { commandContextStorage, componentListenerContexts, lastSentAt } = state;


export function markApiUnreachable(): void {
  if (state.apiUnreachableSince === null) {
    state.apiUnreachableSince = Date.now();
  }
}

export function markApiReachable(): void {
  state.apiUnreachableSince = null;
}

// unreachable for less than a deploy takes, not worth an event yet (the bot retries on its own)
export function isApiRestarting(): boolean {
  return state.apiUnreachableSince !== null && Date.now() - state.apiUnreachableSince < API_RESTART_GRACE;
}


export function runWithCommandContext<T>(context: SentryCommandContext, callback: () => T): T {
  return commandContextStorage.run(context, callback);
}


export function getCommandContext(): SentryCommandContext | undefined {
  return commandContextStorage.getStore();
}


// a reply's buttons and select menus run from the gateway (and their timeouts from a timer started there), outside the
// command run's async context, so what they did wrong was reported without the command (a stripped `.eyes` picker,
// a pixel art button). a listener keeps the command it was registered under and its clicks run under it again, its
// timeout timer is started inside `insert` so it inherits it too, and a listener a click registers (the next result's
// picker) gets the same one
const COMPONENT_HANDLER_WRAPPED = Symbol.for('notsobot.sentry.componentHandlerWrapped');

export function connectComponentCommandContext(shard: ShardClient): void {
  const handler: any = shard.gatewayHandler._handlers.component;
  // once per handler, `.refresh` reloads this module but the shard (and its handler) stays
  if (handler[COMPONENT_HANDLER_WRAPPED]) {
    return;
  }
  handler[COMPONENT_HANDLER_WRAPPED] = true;

  const insert = handler.insert.bind(handler);
  handler.insert = (listener: any) => {
    // detritus drops what a button's `run` throws when neither it nor its listener has an `onError` (a mass nick edit
    // failing left its progress message stuck with nothing reported), those get reported like a command's error
    if (listener && typeof(listener.onError) !== 'function') {
      listener.onError = (_context: unknown, error: any) => {
        captureCommandError(componentListenerContexts.get(listener), error, 'component');
      };
    }
    const context = commandContextStorage.getStore() || componentListenerContexts.get(listener);
    if (!context) {
      return insert(listener);
    }
    componentListenerContexts.set(listener, context);
    return commandContextStorage.run(context, () => insert(listener));
  };

  const execute = handler.execute.bind(handler);
  handler.execute = (interaction: Structures.Interaction) => {
    const listener = findComponentListener(shard, interaction);
    const context = (listener) ? componentListenerContexts.get(listener) : undefined;
    return (context) ? commandContextStorage.run(context, () => execute(interaction)) : execute(interaction);
  };
}

// the listener a press on a message goes to, the same lookup detritus' `execute` does. undefined for a static button
// (the components listener answers those) and a press nothing listens for anymore
export function findComponentListener(shard: ShardClient, interaction: Structures.Interaction): any {
  const message = interaction.message;
  if (!message) {
    return undefined;
  }
  const { listeners } = shard.gatewayHandler._handlers.component;
  const interactionId = getResponseInteractionId(message);
  return (interactionId && listeners.get(interactionId)) || listeners.get(message.id);
}

// the command a component listener was registered under (`connectComponentCommandContext`)
export function getComponentListenerContext(listener: object): SentryCommandContext | undefined {
  return componentListenerContexts.get(listener);
}


// SENTRY_RELEASE, or the build's id the Dockerfile writes next to the compiled source. read when each process starts, so
// a cluster respawned onto new code (SIGUSR2) reports that code while the manager keeps reporting the one it started on
function getRelease(): string | undefined {
  if (process.env.SENTRY_RELEASE) {
    return process.env.SENTRY_RELEASE;
  }
  try {
    const { release } = JSON.parse(fs.readFileSync(path.join(__dirname, 'release.json'), 'utf8'));
    if (typeof(release) === 'string' && release) {
      return release;
    }
  } catch(error) {
    // built without the Dockerfile (`npm run build`), sentry tries detecting it on its own
  }
  return undefined;
}


export function initSentry(processType: SentryProcess): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) {
    return;
  }
  Sentry.init({
    beforeBreadcrumb: (breadcrumb) => {
      return (breadcrumb.category && BREADCRUMB_CATEGORIES.includes(breadcrumb.category)) ? breadcrumb : null;
    },
    beforeSend,
    // urls can have search terms and user given links in their query, headers have our api's user/server headers
    dataCollection: {httpBodies: [], httpHeaders: false, urlQueryParams: false},
    dsn,
    initialScope: {tags: {process: processType}},
    release: getRelease(),
    integrations: (integrations) => {
      if (processType === 'manager') {
        return integrations;
      }
      // the cluster's own process handlers capture these, sentry's would double report them (and they only exist when a
      // dsn is set)
      return integrations.filter((integration) => {
        return integration.name !== 'OnUncaughtException' && integration.name !== 'OnUnhandledRejection';
      });
    },
  });
}


export function captureError(error: unknown, options: CaptureOptions = {}): void {
  if (!Sentry.isInitialized()) {
    return;
  }
  if (options.throttle && options.fingerprint && isThrottled(options.fingerprint.join(':'), options.throttle)) {
    return;
  }
  Sentry.withScope((scope) => {
    if (options.context) {
      applyCommandContext(scope, options.context);
    }
    if (options.extra) {
      scope.setExtras(options.extra);
    }
    if (options.fingerprint) {
      scope.setFingerprint(options.fingerprint);
    }
    if (options.level) {
      scope.setLevel(options.level);
    }
    if (options.tags) {
      for (let key in options.tags) {
        const value = options.tags[key];
        if (value !== null && value !== undefined) {
          scope.setTag(key, value);
        }
      }
    }
    Sentry.captureException(error);
  });
}


export function captureUnhandledError(error: unknown, type: 'onuncaughtexception' | 'onunhandledrejection'): void {
  if (!Sentry.isInitialized()) {
    return;
  }
  Sentry.captureException(error, {mechanism: {handled: false, type}});
}


// a command's `onRunError`, http errors were already reported by `captureRestResponse` and the rest are user facing
// (cancelled runs are skipped by the caller). tag errors are the tag's own doing, like its code's `console.error`
export function captureCommandError(context: SentryCommandContext | undefined, error: any, source: string = 'command_run'): void {
  if (!error || error.response || isTagError(error)) {
    return;
  }
  // detritus' own errors for what isn't a failure, like a paginator's channel not letting us send (in or out of the run)
  if (EXPECTED_COMMAND_ERROR_MESSAGES.includes(error.message)) {
    return;
  }
  // the reply already says what's wrong (bad input, a disabled feature), or a newer run took over (also seen through
  // COMMAND_ERROR when a hook's reply is the one that gets cancelled)
  if (error instanceof UserError || error instanceof CommandRunCancelledError) {
    return;
  }
  // a first response held back for coming after discord's 3 seconds, counted in the rest metrics instead
  if (error instanceof InteractionExpiredError) {
    return;
  }
  // a failed job with an error code is a translated error, like the media being too big
  if (error instanceof JobError && error.apiError) {
    return;
  }
  // every command fails while it lasts, one grouped event a minute is enough to know
  if (isDiscordEdgeRatelimitError(error)) {
    captureError(error, {fingerprint: ['discord-edge-ratelimited'], level: 'warning', tags: {source}, throttle: 60 * 1000});
    return;
  }
  // the 401 that latched it is reported once per shard (bot.ts), the reply can't go out either
  if (isDiscordTokenRefusedError(error)) {
    captureError(error, {fingerprint: ['discord-token-refused'], level: 'warning', tags: {source}, throttle: 60 * 1000});
    return;
  }
  captureError(error, {context, tags: {source}});
}


// detritus' own COMMAND_ERRORs for things that aren't failures
const EXPECTED_COMMAND_ERROR_MESSAGES: ReadonlyArray<string> = [
  'Cannot send messages in this channel',
  'Command errored out while converting args',
  'Command with DMs disabled used in DM',
];

// what `onRunError` doesn't see: COMMAND_ERROR is a hook throwing (`onFinally`, `onRunError` itself, `onBefore`, etc..)
// and COMMAND_FAIL is everything outside the run (parsing args, `onBeforeRun`, `onSuccess`)
// its subscriptions, `CommandHooksListener` (listeners/commandhooks.ts) keeps them so `.refresh` can swap them for the reloaded ones
export function connectCommandErrorReporting(client: CommandClient | InteractionCommandClient): Array<EventSubscription> {
  return [
    client.subscribe(ClientEvents.COMMAND_ERROR, ({context, error}: {context: SentryCommandContext, error: any}) => {
      captureCommandError(context, error, 'command_error');
    }),
    client.subscribe(ClientEvents.COMMAND_FAIL, ({context, error}: {context: SentryCommandContext, error: any}) => {
      captureCommandError(context, error, 'command_fail');
    }),
  ];
}


// discord's non-ok responses, minus the expected ones (missing/deleted things, no permissions, ratelimits the lib retries)
const IGNORED_DISCORD_STATUSES: ReadonlyArray<number> = [403, 404, 429];
// discord error codes that are the user's or server's doing: the user has DMs closed (like a ban's DM), or the server's
// AutoMod blocked the message (its content or its title), opening dms too fast (a 400, reminders retry it later), or
// an interaction already acknowledged (40060: discord answered a callback with a 5xx but took it, the retry is the
// second one, the reply is already up), discord's own explicit content filter refusing an upload (20009), or a thread
// archived before the reply got there (50083). still sent so they can be tracked, but as info and one issue per code
const EXPECTED_DISCORD_ERROR_CODES: ReadonlyArray<number> = [20009, 40003, 40060, 50007, 50083, 200000, 200001];
// an activity launch (`editoractivity.ts` `launchEditor`) in a channel type discord doesn't run activities in, the
// launch's answer tells them. only on the callback, the same code anywhere else is ours to look at
const DISCORD_CHANNEL_TYPE_REFUSED = 50024;
const INTERACTION_CALLBACK_ROUTE = '/interactions/:interactionId/:token/callback';
// our api's own error responses are user facing (invalid tag, media too big, etc..), only its 5xx and responses without a
// coded body are bugs. 502 and 520-523 without a body is the api restarting or cloudflare not reaching it
const API_DOWN_STATUSES: ReadonlyArray<number> = [502, 520, 521, 522, 523];
// discord's "Invalid Form Body" (a value it won't take, the `errors` say which) and "Cannot send an empty message"
const DISCORD_INVALID_FORM_BODY = 50035;
const DISCORD_EMPTY_MESSAGE = 50006;
// the commands that send what a custom tag's script made
const TAG_RUNNING_COMMANDS: ReadonlyArray<string> = ['tag.random', 'tag.show', 'tag.show.custom.command'];

// webhook and interaction urls have their token in the path (`/webhooks/:id/:token`, `/interactions/:id/:token/callback`),
// a logger's webhook token never expires and lets anyone post in that channel. interaction followups are under webhooks
const REGEX_URL_TOKEN = /\/(webhooks|interactions)\/(\d+)\/[^/?#]+/g;

export function redactUrlTokens(url: string): string {
  return url.replace(REGEX_URL_TOKEN, '/$1/$2/:token');
}

export function captureRestResponse(options: {
  body: string,
  // the command that made the request, if any
  context?: SentryCommandContext,
  isNotSoBotApi: boolean,
  method: string,
  route: string,
  shardId: number,
  status: number,
  url: string,
}): void {
  const { body, context, isNotSoBotApi, method, route, shardId, status, url } = options;
  // the query can have search terms or user given links
  const extra = {body: body.slice(0, RESPONSE_BODY_MAX_LENGTH), url: redactUrlTokens(url.split('?')[0])};
  const tags = {'http.method': method, 'http.route': route, 'http.status': status, shard_id: shardId};

  if (!isNotSoBotApi) {
    if (IGNORED_DISCORD_STATUSES.includes(status)) {
      return;
    }
    const code = getErrorBodyCode(body);
    // a custom tag's own output that discord won't take (an embed missing its field values, a color out of range,
    // content over 2000, nothing at all), the tag's author has to fix it and the reply says why. one issue, as info
    const isTagOutputCode = code === DISCORD_INVALID_FORM_BODY || code === DISCORD_EMPTY_MESSAGE;
    if (status === 400 && isTagOutputCode && context && TAG_RUNNING_COMMANDS.includes(getContextCommandId(context) || '')) {
      captureError(new RestResponseError('Discord', status, method, route, code), {
        context,
        extra,
        fingerprint: ['discord-rest-tag-output'],
        level: 'info',
        tags: {...tags, 'discord.code': code},
      });
      return;
    }
    const isRefusedLaunch = code === DISCORD_CHANNEL_TYPE_REFUSED && route === INTERACTION_CALLBACK_ROUTE;
    if (code !== null && (EXPECTED_DISCORD_ERROR_CODES.includes(code) || isRefusedLaunch)) {
      captureError(new RestResponseError('Discord', status, method, route, code), {
        context,
        extra,
        fingerprint: ['discord-rest-expected', String(code)],
        level: 'info',
        tags: {...tags, 'discord.code': code},
      });
      return;
    }
    captureError(new RestResponseError('Discord', status, method, route), {
      context,
      extra,
      fingerprint: ['discord-rest', method, route, String(status)],
      level: (500 <= status) ? 'warning' : 'error',
      tags,
    });
    return;
  }

  const hasErrorCode = isCodedApiErrorBody(body);
  if (status < 500 && hasErrorCode) {
    return;
  }
  // a service the api switched off on purpose (its `API_ML_DISABLED`, while a gpu is down) answers 503 with
  // `disabled: true` to every request for it, the reply already says it's temporarily disabled
  if (isDisabledServiceBody(body)) {
    return;
  }
  if (API_DOWN_STATUSES.includes(status) && !hasErrorCode) {
    markApiUnreachable();
    if (isApiRestarting()) {
      return;
    }
    captureApiDown(new RestResponseError('NotSoBot Api is down,', status, method, route), {context, extra, tags});
    return;
  }
  captureError(new RestResponseError('NotSoBot Api', status, method, route), {
    context,
    extra,
    fingerprint: ['notsobot-api', method, route, String(status)],
    tags,
  });
}


// the api being unreachable is one issue however a cluster noticed it (a 502 response, the events connection's
// handshake), and the per process throttle covers both
export function captureApiDown(error: Error, options: Pick<CaptureOptions, 'context' | 'extra' | 'tags'> = {}): void {
  captureError(error, {
    ...options,
    fingerprint: ['notsobot-api-down'],
    level: 'warning',
    throttle: NETWORK_ERROR_THROTTLE,
  });
}


export class RestResponseError extends Error {
  name = 'RestResponseError';

  constructor(service: string, status: number, method: string, route: string, code?: number) {
    super(`${service} ${status} ${method} ${route}` + ((code === undefined) ? '' : ` (code ${code})`));
  }
}


function getErrorBodyCode(body: string): number | null {
  try {
    const information = JSON.parse(body);
    return (!!information && typeof(information) === 'object' && typeof(information.code) === 'number') ? information.code : null;
  } catch(error) {
    return null;
  }
}


function isCodedApiErrorBody(body: string): boolean {
  return getErrorBodyCode(body) !== null;
}


function isDisabledServiceBody(body: string): boolean {
  try {
    const information = JSON.parse(body);
    return !!information && typeof(information) === 'object' && information.disabled === true;
  } catch(error) {
    return false;
  }
}


// the command's id as it's tagged in sentry (`command`), and as the usage events name it (`usageevents.ts`)
export function getContextCommandId(context: SentryCommandContext): string | null {
  if (context instanceof Command.Context) {
    const command = context.command;
    return (command) ? command.metadata.id || command.fullName.split(' ').join('.') : null;
  }
  if (context instanceof Interaction.InteractionAutoCompleteContext) {
    return context.name.split(' ').join('.');
  }
  const invoker = context.invoker;
  const metadata = (invoker && invoker.metadata) || {};
  return metadata.id || context.name.split(' ').join('.');
}


function applyCommandContext(scope: Sentry.Scope, context: SentryCommandContext): void {
  // a user's data deletion request has to cover sentry too, this is what lets them be found (`user.id:<id>`), see
  // notsobot.api `views/me.py`
  scope.setUser({id: context.userId});
  scope.setTag('shard_id', context.shardId);
  if (context.guildId) {
    scope.setTag('guild_id', context.guildId);
  }
  if (context.channelId) {
    scope.setTag('channel_id', context.channelId);
  }

  const commandId = getContextCommandId(context);
  if (commandId) {
    scope.setTag('command', commandId);
  }
  if (context instanceof Command.Context) {
    scope.setTag('command.type', 'prefixed');
    scope.setContext('command', {message_id: context.messageId});
  } else if (context instanceof Interaction.InteractionAutoCompleteContext) {
    scope.setTag('command.type', 'autocomplete');
    scope.setContext('command', {
      interaction_id: context.interactionId,
      name: context.name,
      option: (context.option) ? context.option.name : null,
    });
  } else {
    scope.setTag('command.type', 'interaction');
    // which options were given, not what was given
    scope.setContext('command', {
      interaction_id: context.interactionId,
      name: context.name,
      options: (context.options) ? Array.from(context.options.keys()) : [],
    });
  }
}


function isThrottled(key: string, interval: number): boolean {
  const now = Date.now();
  const last = lastSentAt.get(key);
  if (last !== undefined && now - last < interval) {
    return true;
  }
  lastSentAt.set(key, now);
  return false;
}


export interface NetworkErrorInfo {
  code: string,
  host: string,
}

// undici wraps the real reason as `fetch failed` with a `cause`, and node's happy eyeballs as an AggregateError of each
// address' error, so dig until something has a known code
export function getNetworkErrorInfo(error: any, depth: number = 0): NetworkErrorInfo | null {
  if (!error || typeof(error) !== 'object' || 5 < depth) {
    return null;
  }

  let code: null | string = null;
  if (typeof(error.code) === 'string' && NETWORK_ERROR_CODES.has(error.code)) {
    code = error.code;
  } else if (typeof(error.message) === 'string') {
    const match = NETWORK_ERROR_MESSAGES.find(([message]) => error.message.includes(message));
    if (match) {
      code = match[1];
    }
  }
  if (code) {
    // the cause or the aggregated errors usually know the host better
    const inner = getNetworkErrorInfo(error.cause, depth + 1) || getNetworkErrorInfo((error.errors || [])[0], depth + 1);
    return {code, host: (inner && inner.host !== 'unknown') ? inner.host : getNetworkErrorHost(error)};
  }

  const inner = getNetworkErrorInfo(error.cause, depth + 1);
  if (inner) {
    return inner;
  }
  if (Array.isArray(error.errors)) {
    for (let child of error.errors) {
      const info = getNetworkErrorInfo(child, depth + 1);
      if (info) {
        return info;
      }
    }
  }
  return null;
}

function getNetworkErrorHost(error: any): string {
  // getaddrinfo errors
  if (typeof(error.hostname) === 'string') {
    return error.hostname;
  }
  // connect errors
  if (typeof(error.address) === 'string') {
    return (error.port) ? `${error.address}:${error.port}` : error.address;
  }
  // undici's ConnectTimeoutError only has it in the message
  const match = /attempted address: ([^,)]+)/.exec(String(error.message));
  if (match) {
    return match[1];
  }
  return 'unknown';
}


function beforeSend(event: Sentry.ErrorEvent, hint: Sentry.EventHint): Sentry.ErrorEvent | null {
  const info = getNetworkErrorInfo(hint.originalException);
  if (!info) {
    return event;
  }

  const fingerprint = ['network-error', info.code, info.host];
  if (isThrottled(fingerprint.join(':'), NETWORK_ERROR_THROTTLE)) {
    return null;
  }
  event.fingerprint = fingerprint;
  event.level = 'warning';
  event.tags = {...event.tags, 'network.code': info.code, 'network.host': info.host};
  // the title is the outermost error, `fetch failed` on its own says nothing
  const values = (event.exception && event.exception.values) || [];
  const main = values[values.length - 1];
  if (main) {
    main.value = `${main.value || ''} (${info.code} ${info.host})`.trim();
  }
  return event;
}
