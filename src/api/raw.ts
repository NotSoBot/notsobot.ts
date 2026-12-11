import { Command, Interaction, ShardClient, Structures } from 'detritus-client';
import { MAX_ATTACHMENT_SIZE } from 'detritus-client/lib/constants';
import { RequestTypes } from 'detritus-client-rest';
import { RestEvents } from 'detritus-client-rest/lib/constants';
import { RequestFile, Response, createHeaders } from 'detritus-rest';
import { HTTPMethods } from 'detritus-rest/lib/constants';
import { Timers } from 'detritus-utils';
import { Readable } from 'stream';

import { Api, ApiHosts, Domains, apiSurface } from './endpoints';
import { IS_NOTSOBOT_API_ERROR, isConnectionDropError } from './errors';
import { recordApiRequest } from '../metrics';
import { RestOptions, RestResponsesRaw, RestResponses } from './types';

import {
  GoogleLocales,
  NotSoHeaders,
} from '../constants';
import { createColorUrl } from '../utils';
import { UserError } from '../utils/errors';



export interface RequestContext {
  channel?: Structures.Channel | null,
  channelId?: string,
  client: ShardClient,
  guild?: Structures.Guild | null,
  guildId?: string,
  isBotPresent?: boolean,
  inDm?: boolean,
  interaction?: Structures.Interaction,
  maxAttachmentSize?: number,
  metadata?: Record<string, any> | null,
  user?: Structures.User,
}

export interface RequestOptions extends RequestTypes.Options {
  file?: RequestFile,
}


async function applyAuthContextHeaders(
  context: RequestContext | Interaction.InteractionContext | Command.Context,
  options: RequestOptions,
  headers: ReturnType<typeof createHeaders>,
): Promise<void> {
  headers.set(NotSoHeaders.PLATFORM, 'discord');
  const { channelId, metadata, user } = context;
  if (channelId) {
    headers.set(NotSoHeaders.CHANNEL_ID, channelId);
  }

  if (metadata && metadata.tag) {
    const tagId = (metadata.tag.reference_tag) ? metadata.tag.reference_tag.id : metadata.tag.id;
    headers.set(NotSoHeaders.TAG_ID, tagId);
  }

  if (context instanceof Interaction.InteractionContext) {
    const invokerMetadata = context.invoker.metadata;
    const commandId = invokerMetadata.id || context.name.split(' ').join('.');
    headers.set(NotSoHeaders.COMMAND_ID, commandId);
    headers.set(NotSoHeaders.MESSAGE_TRIGGER_ID, context.interactionId);
  } else if (context instanceof Command.Context) {
    if (context.command && context.command.metadata) {
      const commandMetadata = context.command.metadata;
      const commandId = commandMetadata.id || context.command.fullName.split(' ').join('.');
      headers.set(NotSoHeaders.COMMAND_ID, commandId);
      headers.set(NotSoHeaders.MESSAGE_TRIGGER_ID, context.messageId);
    }
  }

  const routePath = (options.route && options.route.path) || '';
  if (
    routePath.startsWith('/users/platforms/') ||
    routePath.startsWith('/communities/platforms/') ||
    routePath.startsWith('/platforms/')
  ) {
    return;
  }

  const UserStore = (require('../stores/users') as typeof import('../stores/users')).default;
  const {
    default: CommunitySettingsStore,
    getDiscordCommunityTarget,
  } = require('../stores/communitysettings') as typeof import('../stores/communitysettings');

  const ctx = context as any;
  const discordUserId: string | null = (user && user.id) || ctx.userId || null;
  let notsoUser: import('./structures/user').UserFull | null = null;
  if (discordUserId && !headers.has(NotSoHeaders.USER_ID)) {
    notsoUser = await UserStore.getOrFetch(context as any, discordUserId);
    if (!notsoUser) throw new Error('Unable to resolve the Discord command user');
    headers.set(NotSoHeaders.USER_ID, notsoUser.id);
  } else if (discordUserId) {
    notsoUser = UserStore.getByDiscordId(discordUserId) || null;
  }

  const target = getDiscordCommunityTarget(ctx);
  if (target) {
    const community = await CommunitySettingsStore.getOrFetch(context as any, target.serverId, {kind: target.kind});
    if (!community) throw new Error(`Unable to resolve community for ${target.serverId}`);
    if (!headers.has(NotSoHeaders.COMMUNITY_ID)) {
      headers.set(NotSoHeaders.COMMUNITY_ID, community.id);
    }
    // only send `x-community-owner-id` for group DMs (`kind === 'context'`); guilds use premium slots
    if (target.kind === 'context' && !headers.has(NotSoHeaders.COMMUNITY_OWNER_ID) && target.ownerDiscordId) {
      let ownerUserId: string | null = null;
      if (target.ownerDiscordId === discordUserId && notsoUser) {
        ownerUserId = notsoUser.id;
      } else {
        const owner = await UserStore.getOrFetch(context as any, target.ownerDiscordId, {readOnly: true});
        ownerUserId = (owner) ? owner.id : null;
      }
      if (ownerUserId) {
        headers.set(NotSoHeaders.COMMUNITY_OWNER_ID, ownerUserId);
      }
    }
  }
}


export async function request(
  context: RequestContext | Interaction.InteractionContext | Command.Context,
  options: RequestOptions,
): Promise<any> {
  // shallow copy so the caller's options object can be reused/retried safely
  options = Object.assign({}, options);
  // the host whose api surface serves this route (`apiSurface`)
  const host = ApiHosts[apiSurface((options.route && options.route.path) || '')];
  options.url = host.URL + Api.PATH;
  const headers = createHeaders(options.headers);
  options.headers = headers;

  if (host.URL === (Domains.LOCALHOST as string)) {
    headers.set('host', new URL(host.URL_PUBLIC).host);
  }

  const token = process.env.NOTSOBOT_API_TOKEN;
  if (token) {
    headers.set(NotSoHeaders.AUTHORIZATION, `Bot ${token}`);
  }

  const { client } = context;
  await applyAuthContextHeaders(context, options, headers);

  if (options.file) {
    // copy instead of unshift so the caller's array isn't mutated (retries would upload the file twice)
    options.files = (options.files) ? [options.file, ...options.files] : [options.file];
  }

  const route = (options.route && options.route.path) || 'unknown';
  const canRetry = isRetryable(options);
  preventApiWriteRetries(client);
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    try {
      const response = await client.rest.request(options);
      recordApiRequest(route, '2xx', started);
      return response;
    } catch(error) {
      if (error && error.response) {
        error[IS_NOTSOBOT_API_ERROR] = true;
      }
      const status = (error && error.response) ? `${Math.floor(error.response.statusCode / 100)}xx` : 'error';
      recordApiRequest(route, status, started);
      if (canRetry && attempt < CONNECTION_DROP_ATTEMPTS && isConnectionDropError(error)) {
        await Timers.sleep(CONNECTION_DROP_RETRY_DELAY);
        continue;
      }
      throw error;
    }
  }
}


// a dropped connection gets one more try, the server usually finished it fine (the drop is between us and cloudflare)
const CONNECTION_DROP_ATTEMPTS = 2;
const CONNECTION_DROP_RETRY_DELAY = 500;

// only requests that are fine to run twice: reads, and media routes (they just render, nothing is stored)
// a stream can only be sent once, so those can't go again
function isRetryable(options: RequestOptions): boolean {
  const method = ((options.route && options.route.method) || options.method || '').toUpperCase();
  const path = (options.route && options.route.path) || '';
  if (!isRetryableMethodPath(method, path)) {
    return false;
  }
  const values = [options.body, ...(options.files || []).map((file) => file.value)];
  return !values.some((value) => value instanceof Readable);
}

function isRetryableMethodPath(method: string, path: string): boolean {
  return method === HTTPMethods.GET || method === HTTPMethods.HEAD || path.startsWith('/media/');
}

// detritus-client-rest sends any request that got a 502 again (up to 5 times, 2s apart), a 502 from cloudflare usually
// means our api took too long, not that it didn't run, so a reminder/tag/credit spend could happen twice. Since
// client-rest beta.39 it also resends GET/PUT/DELETE on a 500/503/504 or a dropped connection, which made a failing read
// take 10s+ (and our own connection-drop retry around it doubled that). For our api only: writes aren't resent at all,
// reads and media renders only on a 502 (beta.38's behaviour), drops are `request`'s own single retry. Neither is an
// option, both are set on the `RestRequest` its `request` event hands out before sending
const API_HOSTS = new Set(Object.values(ApiHosts).map((host) => new URL(host.URL).host));
const API_PATH_PREFIX = Api.PATH;
// the listener a shard's rest client has, on the client itself: an owner `.refresh` reloads this file, a set of the
// clients kept here started empty again and every refresh added one more listener (each holding on to its copy of this
// module). a reloaded copy swaps its own listener in instead
const API_RETRIES_LISTENER = Symbol.for('notsobot.api.retriesListener');
function preventApiWriteRetries(client: ShardClient) {
  const raw = client.rest.raw as any;
  const listener = raw[API_RETRIES_LISTENER];
  if (listener === limitApiRetries) {
    return;
  }
  if (listener) {
    raw.removeListener(RestEvents.REQUEST, listener);
  }
  raw[API_RETRIES_LISTENER] = limitApiRetries;
  raw.on(RestEvents.REQUEST, limitApiRetries);
}

function limitApiRetries({ request, restRequest }: {request: any, restRequest: any}): void {
  const url: URL = request.parsedUrl;
  if (!API_HOSTS.has(url.host)) {
    return;
  }
  const path = (url.pathname.startsWith(API_PATH_PREFIX)) ? url.pathname.slice(API_PATH_PREFIX.length) : url.pathname;
  if (!isRetryableMethodPath(String(request.method).toUpperCase(), path)) {
    restRequest.maxRetries = 0;
  }
  // beta.39's `shouldRetryStatus` still allows a 502 for anything, the other statuses and drops need `isIdempotent`
  Object.defineProperty(restRequest, 'isIdempotent', {configurable: true, value: false});
}


function getDefaultMaxFileSize(
  context: RequestContext,
  options?: {maxFileSize?: number} | Record<string, any>,
): number {
  if (options && options.maxFileSize !== undefined) {
    return options.maxFileSize;
  }
  if (context.maxAttachmentSize) {
    return context.maxAttachmentSize;
  }
  if (context.guild) {
    return context.guild.maxAttachmentSize;
  }
  return MAX_ATTACHMENT_SIZE;
}


export async function addCommunityFeature(
  context: RequestContext,
  communityId: string,
  feature: string,
): Promise<RestResponsesRaw.AddGuildFeature> {
  const body = {
    feature,
  };
  const params = {communityId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_FEATURES,
      params,
    },
  });
}


export async function createCommunityLogger(
  context: RequestContext,
  communityId: string,
  options: RestOptions.CreateGuildLogger,
): Promise<RestResponsesRaw.CreateGuildLogger> {
  const body = {
    channel_id: options.channelId,
    type: options.type,
    webhook_id: options.webhookId,
    webhook_token: options.webhookToken,
  };
  const params = {communityId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_LOGGERS,
      params,
    },
  });
}


export async function createCommunityPrefix(
  context: RequestContext,
  communityId: string,
  prefix: string,
): Promise<RestResponsesRaw.CreateGuildPrefix> {
  const body = {prefix};
  const params = {communityId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_PREFIXES,
      params,
    },
  });
}


export async function createReminder(
  context: RequestContext,
  options: RestOptions.CreateReminder,
): Promise<RestResponsesRaw.CreateReminder> {
  const body = {
    channel_id: options.channelId,
    community_id: options.communityId,
    content: options.content,
    is_all_day: options.isAllDay,
    message_id: options.messageId,
    platform: 'discord',
    timestamp_end: options.timestampEnd,
    timestamp_start: options.timestampStart,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.REMINDERS,
    },
  });
}


export async function createCommunityLLMKnowledge(
  context: RequestContext,
  communityId: string,
  options: RestOptions.CreateGuildLLMKnowledge,
): Promise<RestResponsesRaw.CreateGuildLLMKnowledge> {
  const body = {
    content: options.content,
  };
  const params = {communityId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_LLM_KNOWLEDGE,
      params,
    },
  });
}


export async function createUserLLMMemory(
  context: RequestContext,
  userId: string,
  options: RestOptions.CreateUserLLMMemory,
): Promise<RestResponsesRaw.CreateUserLLMMemory> {
  const body = {
    content: options.content,
    server: options.server,
  };
  const params = {userId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.USER_LLM_MEMORIES,
      params,
    },
  });
}


export async function createReport(
  context: RequestContext,
  options: RestOptions.CreateReport,
): Promise<RestResponsesRaw.CreateReport> {
  const body = {
    channel_id: options.channelId,
    community_id: options.communityId,
    content: options.content,
    message_id: options.messageId,
    platform: options.platform ?? 'discord',
    platform_community_id: options.platformCommunityId,
    platform_user_id: options.platformUserId,
    tag_id: options.tagId,
    target_id: options.targetId,
    type: options.type,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.REPORTS,
    },
  });
}


export async function createReportMessage(
  context: RequestContext,
  reportId: string,
  options: RestOptions.CreateReportMessage,
): Promise<RestResponsesRaw.CreateReportMessage> {
  const body = {
    content: options.content,
  };
  const params = {reportId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.REPORT_MESSAGES,
      params,
    },
  });
}


export async function createTagUse(
  context: RequestContext,
  tagId: string,
  options: RestOptions.CreateTagUse,
): Promise<RestResponsesRaw.CreateTagUse> {
  const body = {
    community_id: options.communityId,
    timestamp: options.timestamp,
    user_id: options.userId,
  };
  const params = {tagId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.TAG_USE,
      params,
    },
  });
}


// asks for the directory listing to be verified, locks the tag until staff review it
export async function createTagsDirectoryTagVerification(
  context: RequestContext,
  tagId: string,
): Promise<RestResponsesRaw.CreateTagsDirectoryTagVerification> {
  const params = {tagId};
  return request(context, {
    route: {
      method: HTTPMethods.POST,
      path: Api.TAGS_DIRECTORY_TAG_VERIFY,
      params,
    },
  });
}


export async function createUserCommand(
  context: RequestContext,
  userId: string,
  command: string,
  options: RestOptions.CreateUserCommand,
): Promise<RestResponsesRaw.CreateUserCommand> {
  const body = {
    channel_id: options.channelId,
    command_type: options.commandType,
    community_id: options.communityId,
    context: options.contextType || undefined,
    duration: options.duration,
    edited: options.edited || undefined,
    extra_response_ids: (options.extraResponseIds && options.extraResponseIds.length) ? options.extraResponseIds : undefined,
    install: options.install || undefined,
    llm_response_id: options.llmResponseId,
    locale: options.locale || undefined,
    message_response_id: options.messageResponseId,
    message_trigger_id: options.messageTriggerId,
    reason: options.reason || undefined,
    result: options.result,
    tip: options.tip || undefined,
    trigger: options.trigger || undefined,
  };
  const params = {userId, command};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.USER_USAGE_COMMAND,
      params,
    },
  });
}


export async function createVoiceClone(
  context: RequestContext,
  options: RestOptions.CreateVoiceClone,
): Promise<RestResponsesRaw.CreateVoiceClone> {
  const body = {
    name: options.name,
    server: options.server || undefined,
    type: options.type,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.VOICE_CLONE,
    },
  });
}


export async function fetchServerVoices(
  context: RequestContext,
): Promise<RestResponsesRaw.FetchServerVoices> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.VOICES_SERVER,
    },
  });
}


export async function createSavedFont(
  context: RequestContext,
  options: RestOptions.CreateSavedFont,
): Promise<RestResponsesRaw.CreateSavedFont> {
  const body = {
    community_id: options.communityId,
    name: options.name,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.FONTS,
    },
  });
}


export async function deleteSavedFont(
  context: RequestContext,
  fontName: string,
  options: RestOptions.DeleteSavedFont = {},
): Promise<RestResponsesRaw.DeleteSavedFont> {
  const query = {
    community_id: options.communityId,
  };
  const params = {fontName};
  return request(context, {
    query,
    route: {
      method: HTTPMethods.DELETE,
      path: Api.FONT,
      params,
    },
  });
}


export async function editSavedFont(
  context: RequestContext,
  fontName: string,
  options: RestOptions.EditSavedFont,
): Promise<RestResponsesRaw.EditSavedFont> {
  const body = {
    community_id: options.communityId,
    name: options.name,
  };
  const params = {fontName};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.FONT,
      params,
    },
  });
}


export async function fetchSavedFonts(
  context: RequestContext,
  options: RestOptions.FetchSavedFonts = {},
): Promise<RestResponsesRaw.FetchSavedFonts> {
  const query = {
    community_id: options.communityId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.FONTS,
    },
  });
}


export async function sweepGuild(
  context: RequestContext,
  guildId: string,
  options: RestOptions.SweepGuild,
): Promise<RestResponsesRaw.SweepGuild> {
  return request(context, {
    body: {
      channel_ids: options.channelIds,
      role_ids: options.roleIds,
    },
    route: {
      method: HTTPMethods.POST,
      path: Api.GUILD_SWEEP,
      params: {guildId},
    },
  });
}


export async function createCommandResponseExtra(
  context: RequestContext,
  triggerId: string,
  options: RestOptions.CreateCommandResponseExtra,
): Promise<RestResponsesRaw.CreateCommandResponseExtra> {
  const body = {
    channel_id: options.channelId,
    response_ids: options.responseIds,
  };
  const params = {triggerId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMANDS_RESPONSE_EXTRA,
      params,
    },
  });
}


export async function deleteCommandsResponses(
  context: RequestContext,
  options: RestOptions.DeleteCommandsResponses,
): Promise<RestResponsesRaw.DeleteCommandsResponses> {
  const query = {
    channel_id: options.channelId,
    trigger_ids: JSON.stringify(options.triggerIds),
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.DELETE,
      path: Api.COMMANDS_RESPONSES,
    },
  });
}


export async function deleteFile(
  context: RequestContext,
  fileId: string,
): Promise<RestResponsesRaw.FileResponseStorage> {
  const params = {fileId};
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.FILE,
      params,
    },
  });
}


export async function deleteCommunityLogger(
  context: RequestContext,
  communityId: string,
  options: RestOptions.DeleteGuildLogger,
): Promise<RestResponsesRaw.DeleteGuildLogger> {
  const body = {
    channel_id: options.channelId,
    type: options.type,
  };
  const params = {communityId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_LOGGERS_DELETE,
      params,
    },
  });
}


export async function deleteCommunityPrefix(
  context: RequestContext,
  communityId: string,
  prefix: string,
): Promise<RestResponsesRaw.DeleteGuildPrefix> {
  const body = {prefix};
  const params = {communityId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_PREFIXES_DELETE,
      params,
    },
  });
}


export async function clearCommunityRules(
  context: RequestContext,
  communityId: string,
): Promise<RestResponsesRaw.DeleteGuildRules> {
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.COMMUNITY_DISCORD_RULES,
      params: {communityId},
    },
  });
}


export async function deleteCommunityRules(
  context: RequestContext,
  communityId: string,
  ruleIds: Array<string>,
): Promise<RestResponsesRaw.DeleteGuildRules> {
  const body = {ids: ruleIds};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_RULES_DELETE,
      params: {communityId},
    },
  });
}


export async function editCommunityLogger(
  context: RequestContext,
  communityId: string,
  options: RestOptions.EditGuildLogger,
): Promise<RestResponsesRaw.EditGuildLogger> {
  const body = {
    channel_id: options.channelId,
    ignored_ids: options.ignoredIds,
    type: options.type,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_DISCORD_LOGGERS,
      params: {communityId},
    },
  });
}


export async function editCommunityRule(
  context: RequestContext,
  communityId: string,
  ruleId: string,
  options: RestOptions.EditGuildRule,
): Promise<RestResponsesRaw.EditGuildRule> {
  const body = {
    admin_bypass: options.adminBypass,
    value: options.value,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_DISCORD_RULE,
      params: {communityId, ruleId},
    },
  });
}


export async function putCommunityRules(
  context: RequestContext,
  communityId: string,
  rules: Array<RestOptions.PutGuildRule>,
): Promise<RestResponsesRaw.PutGuildRules> {
  const body = {
    rules: rules.map((rule) => {
      return {
        action: rule.action,
        admin_bypass: rule.adminBypass,
        category: rule.category,
        command: rule.command,
        target_id: rule.targetId,
        target_type: rule.targetType,
        value: rule.value,
      };
    }),
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_RULES,
      params: {communityId},
    },
  });
}


export async function deleteReminder(
  context: RequestContext,
  reminderId: string,
  platform?: string,
): Promise<RestResponsesRaw.DeleteReminder> {
  return request(context, {
    query: {platform},
    route: {
      method: HTTPMethods.DELETE,
      path: Api.REMINDER,
      params: {reminderId},
    },
  });
}


export async function deleteReminderPositional(
  context: RequestContext,
  userId: string,
  position: number | string,
): Promise<RestResponsesRaw.DeleteReminder> {
  const params = {userId, position};
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.REMINDER_POSITIONAL,
      params,
    },
  });
}

export async function deleteUserLLMMemories(
  context: RequestContext,
  userId: string,
): Promise<RestResponsesRaw.DeleteUserLLMMemories> {
  const params = {userId};
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.USER_LLM_MEMORIES,
      params,
    },
  });
}


export async function deleteCommunityLLMKnowledge(
  context: RequestContext,
  communityId: string,
  position: number | string,
  options: RestOptions.DeleteGuildLLMKnowledge = {},
): Promise<RestResponsesRaw.DeleteGuildLLMKnowledge> {
  const query = {
    id: options.id,
  };
  const params = {communityId, position};
  return request(context, {
    query,
    route: {
      method: HTTPMethods.DELETE,
      path: Api.COMMUNITY_LLM_KNOWLEDGE_ITEM,
      params,
    },
  });
}


export async function deleteUserLLMMemory(
  context: RequestContext,
  userId: string,
  position: number | string,
  options: RestOptions.DeleteUserLLMMemory = {},
): Promise<RestResponsesRaw.DeleteUserLLMMemory> {
  const query = {
    id: options.id,
  };
  const params = {userId, position};
  return request(context, {
    query,
    route: {
      method: HTTPMethods.DELETE,
      path: Api.USER_LLM_MEMORY,
      params,
    },
  });
}

// rename
export async function deleteTag(
  context: RequestContext,
  options: RestOptions.DeleteTagSearch,
): Promise<RestResponsesRaw.DeleteTagSearch> {
  const query = {
    community_id: options.communityId,
    name: options.name,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.DELETE,
      path: Api.TAGS_SEARCH,
    },
  });
}

// cancels a pending verification request, unlocking the tag
export async function deleteTagsDirectoryTagVerification(
  context: RequestContext,
  tagId: string,
): Promise<RestResponsesRaw.DeleteTagsDirectoryTagVerification> {
  const params = {tagId};
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.TAGS_DIRECTORY_TAG_VERIFY,
      params,
    },
  });
}

export async function deleteTags(
  context: RequestContext,
  options: RestOptions.DeleteTags & {communityId?: null | string} = {},
): Promise<{count: number}> {
  const query = {
    community_id: options.communityId || undefined,
    content: options.content,
    name: options.name,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.TAGS_DELETE,
    },
  });
}


export async function deleteTagVariable(
  context: RequestContext,
  tagId: string,
  storageType: number,
  storageId: string,
  options: RestOptions.DeleteTagVariable,
): Promise<RestResponsesRaw.DeleteTagVariable> {
  const params = {tagId, storageType, storageId};
  const query = {
    name: options.name,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.DELETE,
      path: Api.TAG_VARIABLE,
      params,
    },
  });
}


export async function deleteVoice(
  context: RequestContext,
  voiceId: string,
): Promise<RestResponses.DeleteVoice> {
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.VOICE,
      params: {voiceId},
    },
  });
}


export async function fetchPlatformDiscordUser(
  context: RequestContext,
  platformUserId: string,
): Promise<RestResponsesRaw.User> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.USERS_PLATFORM,
      params: {platform: 'discord', platformUserId},
    },
  });
}


export async function putPlatformDiscordUser(
  context: RequestContext,
  platformUserId: string,
  options: RestOptions.PutPlatformDiscordUser,
): Promise<RestResponsesRaw.PutPlatformUserResponse> {
  const body: Record<string, unknown> = {};
  if (options.accentColor !== undefined) {
    body.accent_color = options.accentColor;
  }
  if (options.avatar !== undefined) {
    body.avatar = options.avatar;
  }
  if (options.blocked !== undefined) {
    body.blocked = options.blocked;
  }
  if (options.blockedReason !== undefined) {
    body.blocked_reason = options.blockedReason;
  }
  if (options.bot !== undefined) {
    body.bot = options.bot;
  }
  if (options.discriminator !== undefined) {
    body.discriminator = options.discriminator;
  }
  if (options.dmChannelId !== undefined) {
    body.dm_channel_id = options.dmChannelId;
  }
  if (options.entitlements !== undefined) {
    body.entitlements = options.entitlements;
  }
  if (options.globalName !== undefined) {
    body.global_name = options.globalName;
  }
  if (options.username !== undefined) {
    body.username = options.username;
  }
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.USERS_PLATFORM,
      params: {platform: 'discord', platformUserId},
    },
  });
}


// Commands release their wait after five seconds. A late settings response can
// still populate the cache, but a stalled connection must release the shared lookup.
const COMMUNITY_REQUEST_TIMEOUT = 30_000;

export async function fetchPlatformDiscordCommunity(
  context: RequestContext,
  platformServerId: string,
): Promise<RestResponsesRaw.CommunitySettings> {
  return request(context, {
    timeout: COMMUNITY_REQUEST_TIMEOUT,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITIES_PLATFORM,
      params: {platform: 'discord', platformServerId},
    },
  });
}


export async function putPlatformDiscordCommunity(
  context: RequestContext,
  platformServerId: string,
  options: RestOptions.PutPlatformDiscordCommunity,
): Promise<RestResponsesRaw.CommunitySettings> {
  const body: Record<string, unknown> = {};
  if (options.features !== undefined) {
    body.features = options.features;
  }
  if (options.icon !== undefined) {
    body.icon = options.icon;
  }
  if (options.kind !== undefined) {
    body.kind = options.kind;
  }
  if (options.memberCount !== undefined) {
    body.member_count = options.memberCount;
  }
  if (options.name !== undefined) {
    body.name = options.name;
  }
  if (options.ownerId !== undefined) {
    body.owner_id = options.ownerId;
  }
  return request(context, {
    body,
    timeout: COMMUNITY_REQUEST_TIMEOUT,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITIES_PLATFORM,
      params: {platform: 'discord', platformServerId},
    },
  });
}


export async function fetchCommunity(
  context: RequestContext,
  communityId: string,
): Promise<RestResponsesRaw.CommunitySettings> {
  return request(context, {
    timeout: COMMUNITY_REQUEST_TIMEOUT,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY,
      params: {communityId},
    },
  });
}


export async function patchCommunity(
  context: RequestContext,
  communityId: string,
  options: Record<string, unknown> = {},
): Promise<RestResponsesRaw.CommunitySettings> {
  return request(context, {
    body: options,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY,
      params: {communityId},
    },
  });
}


export async function patchCommunityDiscord(
  context: RequestContext,
  communityId: string,
  options: Record<string, unknown> = {},
): Promise<RestResponsesRaw.DiscordGuildSettings> {
  return request(context, {
    body: options,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_DISCORD,
      params: {communityId},
    },
  });
}


// only for `reminder delete server`, the api only lets this through for reminders in the same server
export async function moveReminderToDms(
  context: RequestContext,
  reminderId: string,
): Promise<RestResponsesRaw.EditReminder> {
  const params = {reminderId};
  return request(context, {
    route: {
      method: HTTPMethods.POST,
      path: Api.REMINDER_MOVE_TO_DMS,
      params,
    },
  });
}


// the scheduler is about to deliver it (`sent_at`), before the message goes out: `claimed` false means it already was
export async function postReminderSent(
  context: RequestContext,
  reminderId: string,
): Promise<RestResponsesRaw.PostReminderSent> {
  const params = {reminderId};
  return request(context, {
    query: {platform: 'discord'},
    route: {
      method: HTTPMethods.POST,
      path: Api.REMINDER_SENT,
      params,
    },
  });
}


export async function editReminder(
  context: RequestContext,
  reminderId: string,
  options: RestOptions.EditReminder,
): Promise<RestResponsesRaw.EditReminder> {
  // undefined fields are left out of the json, null clears them
  const body = {
    channel_id: options.channelId,
    community_id: options.communityId,
    content: options.content,
    message_id: options.messageId,
    timestamp_end: options.timestampEnd,
    timestamp_start: options.timestampStart,
  };
  const params = {reminderId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.REMINDER,
      params,
    },
  });
}


export async function editTag(
  context: RequestContext,
  tagId: string,
  options: RestOptions.EditTag,
): Promise<RestResponsesRaw.EditTag> {
  const body = {
    content: options.content,
    is_command: options.isCommand,
    is_url_refresh: options.isUrlRefresh,
    name: options.name,
    reference_tag_id: options.referenceTagId,
  };
  const params = {tagId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.TAG,
      params,
    },
  });
}


export async function editTagsDirectoryTag(
  context: RequestContext,
  tagId: string,
  options: RestOptions.EditTagsDirectoryTag,
): Promise<RestResponsesRaw.EditTagsDirectoryTag> {
  const body = {
    category: options.category,
    content_public: options.contentPublic,
    description: options.description,
    title: options.title,
  };
  const params = {tagId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.TAGS_DIRECTORY_TAG,
      params,
    },
  });
}


export async function editUser(
  context: RequestContext,
  userId: string,
  options: RestOptions.EditUser,
): Promise<RestResponsesRaw.EditUser> {
  const body = {
    blocked: options.blocked,
    blocked_reason: options.blockedReason,
    blocked_until: options.blockedUntil,
    channel_id: options.channelId,
  };
  const params = {userId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.USER,
      params,
    },
  });
}


export async function createUserWarning(
  context: RequestContext,
  userId: string,
  options: RestOptions.CreateUserWarning,
): Promise<RestResponsesRaw.CreateUserWarning> {
  const body = {
    reason: options.reason,
  };
  const params = {userId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.USER_WARNINGS,
      params,
    },
  });
}


export async function acknowledgeUserWarnings(
  context: RequestContext,
  userId: string,
  options: RestOptions.AcknowledgeUserWarnings = {},
): Promise<RestResponsesRaw.AcknowledgeUserWarnings> {
  const body = {
    warning_ids: options.warningIds,
  };
  const params = {userId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.USER_WARNINGS_ACKNOWLEDGE,
      params,
    },
  });
}


export async function storeEditorActivityLaunch(
  context: RequestContext,
  instanceId: string,
  options: RestOptions.StoreEditorActivityLaunch,
): Promise<void> {
  const body = {
    channel_id: options.channelId || undefined,
    guild_id: options.guildId || undefined,
    flag_game: (options.flagGame) ? {code: options.flagGame.code || undefined, difficulty: options.flagGame.difficulty} : undefined,
    game: options.game || undefined,
    invite_code: options.inviteCode || undefined,
    joined_user_id: options.joinedUserId || undefined,
    locale: options.locale || undefined,
    media_url: options.mediaUrl || undefined,
    surface: options.surface,
    template_code: options.templateCode || undefined,
    user_id: options.userId,
  };
  const params = {instanceId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.EDITOR_ACTIVITY_LAUNCH,
      params,
    },
  });
}


export async function deleteEditorBannedUserRooms(
  context: RequestContext,
  guildId: string,
  userId: string,
): Promise<{deleted: number}> {
  const params = {guildId, userId};
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.EDITOR_GUILD_USER_ROOMS,
      params,
    },
  });
}


export async function editCommunityLLMKnowledge(
  context: RequestContext,
  communityId: string,
  position: number | string,
  options: RestOptions.EditGuildLLMKnowledge,
): Promise<RestResponsesRaw.EditGuildLLMKnowledge> {
  const body = {
    content: options.content,
    id: options.id,
  };
  const params = {communityId, position};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_LLM_KNOWLEDGE_ITEM,
      params,
    },
  });
}


export async function editUserLLMMemory(
  context: RequestContext,
  userId: string,
  position: number | string,
  options: RestOptions.EditUserLLMMemory,
): Promise<RestResponsesRaw.EditUserLLMMemory> {
  const body = {
    content: options.content,
    id: options.id,
  };
  const params = {userId, position};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.USER_LLM_MEMORY,
      params,
    },
  });
}


export async function editUserSettings(
  context: RequestContext,
  userId: string,
  options: RestOptions.EditUserSettings,
): Promise<RestResponsesRaw.EditUserSettings> {
  const body = {
    application_command_response_type: options.applicationCommandResponseType,
    auto_embed: options.autoEmbed,
    auto_embed_screenshot: options.autoEmbedScreenshot,
    auto_embed_text: options.autoEmbedText,
    download_quality: options.downloadQuality,
    fallbacks_media_image: options.fallbacksMediaImage,
    file_upload_threshold: options.fileUploadThreshold,
    file_upload_type: options.fileUploadType,
    locale: options.locale,
    media_font: options.mediaFont,
    ml_audio_elevenlabs: options.mlAudioElevenlabs,
    ml_diffusion_model: options.mlDiffusionModel,
    ml_llm_memory_disabled: options.mlLLMMemoryDisabled,
    ml_llm_model: options.mlLLMModel,
    ml_llm_personality: options.mlLLMPersonality,
    post_gallery: options.postGallery,
    response_display: options.responseDisplay,
    search_provider_images: options.searchProviderImages,
    search_provider_web: options.searchProviderWeb,
    timezone: options.timezone,
    tts_voice: options.ttsVoice,
    units: options.units,
    vanity: options.vanity,
  };
  const params = {userId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.USER_SETTINGS,
      params,
    },
  });
}


export async function fetchCommandsResponses(
  context: RequestContext,
  options: RestOptions.FetchCommandsResponses = {},
): Promise<RestResponsesRaw.FetchCommandsResponses> {
  const query = {
    after: options.after,
    before: options.before,
    channel_id: options.channelId,
    limit: options.limit,
    response_ids: options.responseIds && JSON.stringify(options.responseIds),
    trigger_ids: options.triggerIds && JSON.stringify(options.triggerIds),
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMANDS_RESPONSES,
    },
  });
}


export async function fetchCommandsUsage(
  context: RequestContext,
  options: RestOptions.FetchCommandsUsage = {},
): Promise<RestResponsesRaw.FetchCommandsUsage> {
  const query = {
    after: options.after,
    before: options.before,
    channel_id: options.channelId,
    command_id: options.commandId,
    command_type: options.commandType,
    community_id: options.communityId,
    limit: options.limit,
    since: options.since,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMANDS_USAGE,
    },
  });
}


export async function fetchFile(
  context: RequestContext,
  fileId: string,
): Promise<RestResponsesRaw.FileResponseStorage> {
  const params = {fileId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.FILE,
      params,
    },
  });
}


export async function fetchFileVanity(
  context: RequestContext,
  vanity: string,
): Promise<RestResponsesRaw.FileResponseStorage> {
  const params = {vanity};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.FILE_VANITY,
      params,
    },
  });
}


export async function fetchCommunityTagsCommands(
  context: RequestContext,
  communityId: string,
): Promise<RestResponsesRaw.FetchGuildTagsCommands> {
  const params = {communityId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY_TAGS_COMMANDS,
      params,
    },
  });
}


export async function deleteJob(
  context: RequestContext,
  jobId: string,
): Promise<null> {
  const params = {jobId};
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.JOB,
      params,
    },
  });
}


export async function fetchJob(
  context: RequestContext,
  jobId: string,
  signal?: AbortSignal,
): Promise<RestResponsesRaw.JobResponse> {
  const params = {jobId};
  return request(context, {
    signal,
    route: {
      method: HTTPMethods.GET,
      path: Api.JOB,
      params,
    },
  });
}


export async function fetchReminders(
  context: RequestContext,
  options: RestOptions.FetchReminders = {},
): Promise<RestResponsesRaw.FetchReminders> {
  const query = {
    after: options.after,
    before: options.before,
    community_id: options.communityId,
    limit: options.limit,
    platform: options.platform,
    timestamp_max: options.timestampMax,
    timestamp_min: options.timestampMin,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.REMINDERS,
    },
  });
}


// what the api takes for a decoy's fields, only the ones given
function createGuildDecoyBody(options: RestOptions.GuildDecoyFields): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const fields: Array<[keyof RestOptions.GuildDecoyFields, string]> = [
    ['baitEnabled', 'bait_enabled'],
    ['baitInterval', 'bait_interval'],
    ['cleanSeconds', 'clean_seconds'],
    ['nameGenerated', 'name_generated'],
    ['noticeContent', 'notice_content'],
    ['noticeMessageId', 'notice_message_id'],
    ['noticePendingUserId', 'notice_pending_user_id'],
    ['noticeUserId', 'notice_user_id'],
    ['webhookId', 'webhook_id'],
    ['webhookToken', 'webhook_token'],
  ];
  for (let [key, name] of fields) {
    if (options[key] !== undefined) {
      body[name] = options[key];
    }
  }
  return body;
}


export async function fetchGuildDecoy(
  context: RequestContext,
  guildId: string,
): Promise<RestResponsesRaw.FetchGuildDecoy> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.GUILD_DECOY,
      params: {guildId},
    },
  });
}


export async function putGuildDecoy(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PutGuildDecoy,
): Promise<RestResponsesRaw.PutGuildDecoy> {
  const body = {
    ...createGuildDecoyBody(options),
    channel_id: options.channelId,
    user_id: options.userId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.GUILD_DECOY,
      params: {guildId},
    },
  });
}


export async function editGuildDecoy(
  context: RequestContext,
  guildId: string,
  options: RestOptions.GuildDecoyFields,
): Promise<RestResponsesRaw.EditGuildDecoy> {
  return request(context, {
    body: createGuildDecoyBody(options),
    route: {
      method: HTTPMethods.PATCH,
      path: Api.GUILD_DECOY,
      params: {guildId},
    },
  });
}


export async function deleteGuildDecoy(
  context: RequestContext,
  guildId: string,
  options: RestOptions.DeleteGuildDecoy = {},
): Promise<RestResponsesRaw.DeleteGuildDecoy> {
  const body = {
    channel_id: options.channelId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.GUILD_DECOY_DELETE,
      params: {guildId},
    },
  });
}


export async function adoptGuildDecoyNotice(
  context: RequestContext,
  guildId: string,
  userId: string,
  messageId: string,
): Promise<RestResponsesRaw.AdoptGuildDecoyNotice> {
  return request(context, {
    body: {message_id: messageId, user_id: userId},
    route: {
      method: HTTPMethods.POST,
      path: Api.GUILD_DECOY_NOTICE_ADOPT,
      params: {guildId},
    },
  });
}


export async function putGuildDecoyTrigger(
  context: RequestContext,
  guildId: string,
  channelId: string,
): Promise<null> {
  return request(context, {
    body: {channel_id: channelId},
    route: {
      method: HTTPMethods.POST,
      path: Api.GUILD_DECOY_TRIGGER,
      params: {guildId},
    },
  });
}


export async function fetchDecoys(
  context: RequestContext,
  options: RestOptions.FetchDecoys = {},
): Promise<RestResponsesRaw.FetchDecoys> {
  const query = {
    after: options.after,
    limit: options.limit,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.DECOYS,
    },
  });
}


export async function fetchSelectedMedia(
  context: RequestContext,
): Promise<RestResponsesRaw.FetchSelectedMedia> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.SELECTED_MEDIA,
    },
  });
}


export async function putSelectedMedia(
  context: RequestContext,
  userId: string,
  options: RestOptions.PutSelectedMedia,
): Promise<RestResponsesRaw.PutSelectedMedia> {
  const body = {
    channel_id: options.channelId,
    guild_id: options.guildId,
    items: options.items,
    message: options.message,
    message_id: options.messageId,
    text: options.text,
    url: options.url,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.USER_SELECTED_MEDIA,
      params: {userId},
    },
  });
}


export async function deleteSelectedMedia(
  context: RequestContext,
  userId: string,
  options: RestOptions.DeleteSelectedMedia = {},
): Promise<RestResponsesRaw.DeleteSelectedMedia> {
  const body = {
    message_id: options.messageId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.USER_SELECTED_MEDIA_DELETE,
      params: {userId},
    },
  });
}


export async function putGuildTimedBans(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PutGuildTimedBans,
): Promise<RestResponsesRaw.PutGuildTimedBans> {
  const body = {
    moderator_id: options.moderatorId,
    timestamp_end: options.timestampEnd,
    user_ids: options.userIds,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.GUILD_TIMED_BANS,
      params: {guildId},
    },
  });
}


export async function fetchMusicNodes(
  context: RequestContext,
): Promise<RestResponsesRaw.FetchMusicNodes> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.MUSIC_NODES,
    },
  });
}


export async function searchMusic(
  context: RequestContext,
  query: string,
): Promise<RestResponsesRaw.SearchMusic> {
  return request(context, {
    query: {query},
    route: {
      method: HTTPMethods.GET,
      path: Api.MUSIC_SEARCH,
    },
  });
}


export async function fetchCommunityMusic(
  context: RequestContext,
  communityId: string,
): Promise<RestResponsesRaw.FetchGuildMusic> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE,
      params: {communityId},
    },
  });
}


export async function editCommunityMusic(
  context: RequestContext,
  communityId: string,
  options: RestOptions.EditGuildMusic,
): Promise<RestResponsesRaw.EditGuildMusic> {
  const body = {
    crossfade: options.crossfade,
    dj_only: options.djOnly,
    dj_role_id: options.djRoleId,
    fair_queue: options.fairQueue,
    loop: options.loop,
    max_duration: options.maxDuration,
    no_duplicates: options.noDuplicates,
    pause_alone: options.pauseAlone,
    pause_timeout: options.pauseTimeout,
    stay: options.stay,
    vote_pause: options.votePause,
    vote_resume: options.voteResume,
    vote_skip: options.voteSkip,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE,
      params: {communityId},
    },
  });
}


export async function fetchCommunityMusicHistory(
  context: RequestContext,
  communityId: string,
  options: RestOptions.FetchGuildMusicHistory = {},
): Promise<RestResponsesRaw.FetchGuildMusicHistory> {
  const query = {
    before: options.before,
    limit: options.limit,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE_HISTORY,
      params: {communityId},
    },
  });
}


export async function fetchCommunityMusicStats(
  context: RequestContext,
  communityId: string,
  options: RestOptions.FetchGuildMusicStats = {},
): Promise<RestResponsesRaw.FetchGuildMusicStats> {
  const query = {
    limit: options.limit,
    period: options.period,
    sort: options.sort,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE_STATS,
      params: {communityId},
    },
  });
}


export async function deleteCommunityMusic(
  context: RequestContext,
  communityId: string,
): Promise<RestResponsesRaw.DeleteGuildMusic> {
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE,
      params: {communityId},
    },
  });
}


export async function fetchMusicSessions(
  context: RequestContext,
  options: RestOptions.FetchMusicSessions,
): Promise<RestResponsesRaw.FetchMusicSessions> {
  const query = {
    shard_count: options.shardCount,
    // a json list, the api reads lists in queries either way
    shard_ids: JSON.stringify(options.shardIds),
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.MUSIC_SESSIONS,
    },
  });
}


export async function putGuildMusicSession(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PutGuildMusicSession,
): Promise<RestResponsesRaw.MusicSession> {
  const body = {
    channel_id: options.channelId,
    effects: options.effects,
    held: options.held,
    listeners: options.listeners,
    node_id: options.nodeId,
    paused: options.paused,
    position: (options.position === undefined) ? undefined : Math.max(0, Math.round(options.position)),
    speed: options.speed,
    tempo: options.tempo,
    volume: options.volume,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.MUSIC_QUEUE_SESSION,
      params: {guildId},
    },
  });
}


export async function editGuildMusicSession(
  context: RequestContext,
  guildId: string,
  options: RestOptions.EditGuildMusicSession,
): Promise<RestResponsesRaw.MusicSession> {
  const body = {
    channel_id: options.channelId,
    effects: options.effects,
    listeners: options.listeners,
    mode: options.mode,
    node_id: options.nodeId,
    paused: options.paused,
    paused_alone: options.pausedAlone,
    position: (options.position === undefined) ? undefined : Math.max(0, Math.round(options.position)),
    speed: options.speed,
    tempo: options.tempo,
    volume: options.volume,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.MUSIC_QUEUE_SESSION,
      params: {guildId},
    },
  });
}


export async function editCommunityMusicSound(
  context: RequestContext,
  communityId: string,
  options: RestOptions.EditGuildMusicSound,
): Promise<void> {
  const body = {
    effects: options.effects,
    tempo: options.tempo,
    volume: options.volume,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_DISCORD_MUSIC_SOUND,
      params: {communityId},
    },
  });
}


export async function postGuildMusicNext(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PostGuildMusicNext,
): Promise<RestResponsesRaw.PostGuildMusicNext> {
  const body = {
    finished_id: options.finishedId,
    finished_reason: options.finishedReason,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MUSIC_QUEUE_NEXT,
      params: {guildId},
    },
  });
}


export async function deleteGuildMusicSession(
  context: RequestContext,
  guildId: string,
): Promise<null> {
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.MUSIC_QUEUE_SESSION,
      params: {guildId},
    },
  });
}


export async function fetchCommunityTabletopBoard(
  context: RequestContext,
  communityId: string,
): Promise<RestResponsesRaw.FetchGuildTabletopBoard> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY_DISCORD_TABLETOP,
      params: {communityId},
    },
  });
}


export async function postCommunityTabletopSfx(
  context: RequestContext,
  communityId: string,
  options: RestOptions.PostGuildTabletopSfx,
): Promise<RestResponsesRaw.PostGuildTabletopSfx> {
  return request(context, {
    body: {
      action: options.action ?? 'trigger',
      asset_id: options.assetId,
      can_manage_music: Boolean(options.canManageMusic),
      channel_id: options.channelId,
      source: options.source,
      user_id: options.userId,
    },
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_TABLETOP_SFX,
      params: {communityId},
    },
  });
}


export async function postCommunityTabletopMusicNext(
  context: RequestContext,
  communityId: string,
  options: RestOptions.PostGuildTabletopMusicNext,
): Promise<RestResponsesRaw.PostGuildTabletopMusicNext> {
  return request(context, {
    body: {
      can_manage_music: Boolean(options.canManageMusic),
      channel_id: options.channelId,
      user_id: options.userId,
    },
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_TABLETOP_MUSIC_NEXT,
      params: {communityId},
    },
  });
}


export async function postCommunityTabletopMusicIntensity(
  context: RequestContext,
  communityId: string,
  options: RestOptions.PostGuildTabletopMusicIntensity,
): Promise<RestResponsesRaw.PostGuildTabletopMusicIntensity> {
  return request(context, {
    body: {
      can_manage_music: Boolean(options.canManageMusic),
      channel_id: options.channelId,
      intensity: options.intensity,
      user_id: options.userId,
    },
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_TABLETOP_MUSIC_INTENSITY,
      params: {communityId},
    },
  });
}


export async function postCommunityTabletopScene(
  context: RequestContext,
  communityId: string,
  options: RestOptions.PostGuildTabletopScene,
): Promise<RestResponsesRaw.FetchGuildTabletopBoard> {
  return request(context, {
    body: {
      can_manage_music: Boolean(options.canManageMusic),
      channel_id: options.channelId,
      scene_id: options.sceneId,
      source: options.source,
      user_id: options.userId,
    },
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_TABLETOP_SCENE,
      params: {communityId},
    },
  });
}


export async function patchCommunityTabletopTrack(
  context: RequestContext,
  communityId: string,
  options: RestOptions.PatchGuildTabletopTrack,
): Promise<{ok: boolean}> {
  return request(context, {
    body: {
      id: options.id,
      source: options.source,
      title: options.title,
      track_index: options.trackIndex,
      url: options.url,
    },
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_DISCORD_TABLETOP_TRACK,
      params: {communityId},
    },
  });
}


export async function putCommunityMusicQueue(
  context: RequestContext,
  communityId: string,
  options: RestOptions.PutGuildMusicQueue,
): Promise<RestResponsesRaw.PutGuildMusicQueue> {
  const body = {
    position: options.position,
    track: options.track,
    url: options.url,
    user_id: options.userId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE,
      params: {communityId},
    },
  });
}


export async function putCommunityMusicQueueBatch(
  context: RequestContext,
  communityId: string,
  options: RestOptions.PutGuildMusicQueueBatch,
): Promise<RestResponsesRaw.PutGuildMusicQueueBatch> {
  const body = {
    name: options.name,
    tracks: options.tracks,
    user_id: options.userId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE_BATCH,
      params: {communityId},
    },
  });
}


export async function editCommunityMusicQueueItem(
  context: RequestContext,
  communityId: string,
  itemId: string,
  options: RestOptions.EditGuildMusicQueueItem,
): Promise<RestResponsesRaw.EditGuildMusicQueueItem> {
  const body = {
    position: options.position,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE_POSITION,
      params: {communityId, itemId},
    },
  });
}


export async function deleteCommunityMusicQueueItem(
  context: RequestContext,
  communityId: string,
  itemId: string,
): Promise<RestResponsesRaw.DeleteGuildMusicQueueItem> {
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE_POSITION,
      params: {communityId, itemId},
    },
  });
}


export async function deleteCommunityMusicQueue(
  context: RequestContext,
  communityId: string,
  options: RestOptions.DeleteGuildMusicQueue = {},
): Promise<RestResponsesRaw.DeleteGuildMusicQueue> {
  const body = {
    batch_id: options.batchId,
    item_ids: options.itemIds,
    user_id: options.userId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.DELETE,
      path: Api.COMMUNITY_DISCORD_MUSIC_QUEUE_POSITIONS,
      params: {communityId},
    },
  });
}


export async function deleteGuildTimedBan(
  context: RequestContext,
  guildId: string,
  userId: string,
  options: RestOptions.DeleteGuildTimedBan = {},
): Promise<RestResponsesRaw.DeleteGuildTimedBan> {
  const query = {
    timed_ban_id: options.timedBanId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.DELETE,
      path: Api.GUILD_TIMED_BAN,
      params: {guildId, userId},
    },
  });
}


export async function postGuildTimedBanLifted(
  context: RequestContext,
  guildId: string,
  userId: string,
  options: RestOptions.PostGuildTimedBanLifted,
): Promise<RestResponsesRaw.PostGuildTimedBanLifted> {
  const body = {
    timed_ban_id: options.timedBanId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.GUILD_TIMED_BAN_LIFTED,
      params: {guildId, userId},
    },
  });
}


export async function deleteGuildTimedBans(
  context: RequestContext,
  guildId: string,
  options: RestOptions.DeleteGuildTimedBans,
): Promise<RestResponsesRaw.DeleteGuildTimedBans> {
  const body = {
    user_ids: options.userIds,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.GUILD_TIMED_BANS_DELETE,
      params: {guildId},
    },
  });
}


export async function fetchGuildTimedBans(
  context: RequestContext,
  guildId: string,
): Promise<RestResponsesRaw.FetchGuildTimedBans> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.GUILD_TIMED_BANS,
      params: {guildId},
    },
  });
}


export async function putCommunityWarnings(
  context: RequestContext,
  communityId: string,
  options: RestOptions.PutGuildWarnings,
): Promise<RestResponsesRaw.PutGuildWarnings> {
  const body = {
    moderator_id: options.moderatorId,
    reason: options.reason,
    source: options.source,
    user_ids: options.userIds,
    weight: options.weight,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_WARNINGS,
      params: {communityId},
    },
  });
}


export async function fetchCommunityWarnings(
  context: RequestContext,
  communityId: string,
  options: RestOptions.FetchGuildWarnings = {},
): Promise<RestResponsesRaw.FetchGuildWarnings> {
  const query = {
    before: options.before,
    limit: options.limit,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY_DISCORD_WARNINGS,
      params: {communityId},
    },
  });
}


export async function deleteCommunityWarning(
  context: RequestContext,
  communityId: string,
  warningId: string,
): Promise<RestResponsesRaw.DeleteGuildWarning> {
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.COMMUNITY_DISCORD_WARNING,
      params: {communityId, warningId},
    },
  });
}


export async function deleteCommunityWarnings(
  context: RequestContext,
  communityId: string,
  options: RestOptions.DeleteGuildWarnings,
): Promise<RestResponsesRaw.DeleteGuildWarnings> {
  const body = {
    user_ids: options.userIds,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_WARNINGS_DELETE,
      params: {communityId},
    },
  });
}


export async function createCommunityReport(
  context: RequestContext,
  communityId: string,
  options: RestOptions.CreateGuildReport,
): Promise<RestResponsesRaw.GuildReport> {
  const body = {
    channel_id: options.channelId,
    message_content: options.messageContent,
    message_id: options.messageId,
    reason: options.reason,
    target_id: options.targetId,
    type: options.type,
    user_id: options.userId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_REPORTS,
      params: {communityId},
    },
  });
}


// a message report's message drawn like `quote`, kept for the dashboard. when the api's scan flags it, it's kept drawn
// without its images
export async function putCommunityReportQuote(
  context: RequestContext,
  communityId: string,
  reportId: string,
  options: RestOptions.MediaICreateQuote,
): Promise<RestResponsesRaw.PutGuildReportQuote> {
  return request(context, {
    body: quoteBody(options),
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_REPORT_QUOTE,
      params: {communityId, reportId},
    },
  });
}


// the reporter turning the bot's DMs about their report off (the Stop DMs button), only on their own report
export async function putCommunityReportReporterMuted(
  context: RequestContext,
  communityId: string,
  reportId: string,
  options: {muted: boolean, userId: string},
): Promise<RestResponsesRaw.GuildReport> {
  return request(context, {
    body: {muted: options.muted, user_id: options.userId},
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_REPORT_REPORTER_MUTED,
      params: {communityId, reportId},
    },
  });
}


// a flag's png by its iso code (`tr`, `gb-sct`), at its real proportions, `width` scales it down
export async function fetchGameFlag(
  context: RequestContext,
  code: string,
  options: {width?: number} = {},
): Promise<Buffer> {
  const response = await request(context, {
    dataOnly: false,
    query: {width: options.width},
    route: {
      method: HTTPMethods.GET,
      path: Api.GAMES_FLAG,
      params: {code},
    },
  });
  return response.buffer();
}


// adds a game's points to the user's global total, the api cuts it down to what the daily cap leaves
export async function awardGamePoints(
  context: RequestContext,
  options: RestOptions.AwardGamePoints,
): Promise<RestResponsesRaw.AwardGamePoints> {
  const body = {
    community_id: options.communityId || undefined,
    game: options.game,
    points: options.points,
    source: options.source,
    user_id: options.userId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.GAMES_POINTS,
    },
  });
}


export async function fetchGamePointsLeaderboard(
  context: RequestContext,
  options: RestOptions.FetchGamePointsLeaderboard,
): Promise<RestResponsesRaw.FetchGamePointsLeaderboard> {
  const query = {
    community_id: options.communityId || undefined,
    game: options.game,
    limit: options.limit,
    period: options.period,
    scope: options.scope,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.GAMES_POINTS_LEADERBOARD,
    },
  });
}


export async function fetchGamePointsUser(
  context: RequestContext,
  userId: string,
  options: RestOptions.FetchGamePointsUser = {},
): Promise<RestResponsesRaw.FetchGamePointsUser> {
  const query = {
    community_id: options.communityId || undefined,
  };
  const params = {userId};
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.GAMES_POINTS_USER,
      params,
    },
  });
}


export async function fetchGamePondUser(
  context: RequestContext,
  userId: string,
  options: RestOptions.FetchGamePondUser = {},
): Promise<RestResponsesRaw.FetchGamePondUser> {
  const query = {
    community_id: options.communityId || undefined,
  };
  const params = {userId};
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.GAMES_POND_USER,
      params,
    },
  });
}


export async function postSrdRoll(
  context: RequestContext,
  options: RestOptions.PostSrdRoll,
): Promise<RestResponsesRaw.SrdDiceRollResult> {
  return request(context, {
    body: {
      expression: options.expression,
      mode: options.mode || 'normal',
      crit: Boolean(options.crit),
      label: options.label || undefined,
    },
    route: {
      method: HTTPMethods.POST,
      path: Api.SRD5E_ROLL,
    },
  });
}


export async function fetchBotUserCharacters(
  context: RequestContext,
  userId: string,
): Promise<RestResponsesRaw.FetchBotUserCharacters> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.GAMES_CHARACTERS_USER,
      params: {userId},
    },
  });
}


export async function postBotUserCharacterRoll(
  context: RequestContext,
  userId: string,
  characterId: string,
  options: RestOptions.PostBotCharacterRoll,
): Promise<RestResponsesRaw.PostBotCharacterRoll> {
  return request(context, {
    body: {
      action_type: options.action_type,
      target_id: options.target_id || undefined,
      mode: options.mode || 'normal',
      slot_level: options.slot_level || undefined,
      crit: Boolean(options.crit),
    },
    route: {
      method: HTTPMethods.POST,
      path: Api.GAMES_CHARACTER_USER_ROLL,
      params: {characterId, userId},
    },
  });
}


// the saved quote's png, `UNKNOWN_GUILD_REPORT` when the report has none
export async function fetchCommunityReportQuote(
  context: RequestContext,
  communityId: string,
  reportId: string,
): Promise<Buffer> {
  const response = await request(context, {
    dataOnly: false,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY_DISCORD_REPORT_QUOTE,
      params: {communityId, reportId},
    },
  });
  return response.buffer();
}


// the reported member drawn as they look (both kinds of report), kept for the dashboard like the message's image
export async function putCommunityReportMember(
  context: RequestContext,
  communityId: string,
  reportId: string,
  options: RestOptions.MediaICreateQuoteMember,
): Promise<RestResponsesRaw.PutGuildReportQuote> {
  return request(context, {
    body: {
      author: quoteAuthorBody(options.author),
      light: options.light,
      username: options.username,
    },
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_REPORT_MEMBER,
      params: {communityId, reportId},
    },
  });
}


export async function createCommunityReportMessage(
  context: RequestContext,
  communityId: string,
  reportId: string,
  options: RestOptions.CreateGuildReportMessage,
): Promise<RestResponsesRaw.GuildReportMessage> {
  const body = {
    author_id: options.authorId,
    content: options.content,
    moderator: options.moderator,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_REPORT_MESSAGES,
      params: {communityId, reportId},
    },
  });
}


export async function postCommunityReportMessageDelivered(
  context: RequestContext,
  communityId: string,
  reportId: string,
  messageId: string,
): Promise<RestResponsesRaw.PostGuildReportMessageDelivered> {
  return request(context, {
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_DISCORD_REPORT_MESSAGE_DELIVERED,
      params: {communityId, messageId, reportId},
    },
  });
}


export async function fetchGuildReportMessagesUndelivered(
  context: RequestContext,
): Promise<RestResponsesRaw.FetchGuildReportMessagesUndelivered> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.GUILD_REPORT_MESSAGES_UNDELIVERED,
    },
  });
}


export async function fetchCommunityReports(
  context: RequestContext,
  communityId: string,
  options: RestOptions.FetchGuildReports = {},
): Promise<RestResponsesRaw.FetchGuildReports> {
  const query = {
    before: options.before,
    limit: options.limit,
    status: options.status,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.COMMUNITY_DISCORD_REPORTS,
      params: {communityId},
    },
  });
}


export async function editCommunityReport(
  context: RequestContext,
  communityId: string,
  reportId: string,
  options: RestOptions.EditGuildReport,
): Promise<RestResponsesRaw.EditGuildReport> {
  const body = {
    moderator_id: options.moderatorId,
    status: options.status,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.COMMUNITY_DISCORD_REPORT,
      params: {communityId, reportId},
    },
  });
}


export async function editCommunityReportLogMessages(
  context: RequestContext,
  communityId: string,
  reportId: string,
  options: RestOptions.EditGuildReportLogMessages,
): Promise<null> {
  const body = {
    messages: options.messages,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMUNITY_DISCORD_REPORT_LOG_MESSAGES,
      params: {communityId, reportId},
    },
  });
}


export async function fetchTimedBans(
  context: RequestContext,
  options: RestOptions.FetchTimedBans = {},
): Promise<RestResponsesRaw.FetchTimedBans> {
  const query = {
    after: options.after,
    before: options.before,
    limit: options.limit,
    timestamp_max: options.timestampMax,
    timestamp_min: options.timestampMin,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TIMED_BANS,
    },
  });
}


export async function fetchReminderPositional(
  context: RequestContext,
  userId: string,
  position: number | string,
): Promise<RestResponsesRaw.FetchReminderPositional> {
  const params = {userId, position};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.REMINDER_POSITIONAL,
      params,
    },
  });
}


export async function fetchReports(
  context: RequestContext,
  options: RestOptions.FetchReports = {},
): Promise<RestResponsesRaw.FetchReports> {
  const query = {
    limit: options.limit,
    status: options.status,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.REPORTS,
    },
  });
}


export async function deleteCommunityReminderPositional(
  context: RequestContext,
  communityId: string,
  userId: string,
  position: number | string,
): Promise<RestResponsesRaw.DeleteReminder> {
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.COMMUNITY_REMINDER_POSITIONAL,
      params: {communityId, position, userId},
    },
  });
}


// rename
export async function fetchTag(
  context: RequestContext,
  options: RestOptions.FetchTagSearch,
): Promise<RestResponsesRaw.FetchTagSearch> {
  const query = {
    community_id: options.communityId,
    name: options.name,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAGS_SEARCH,
    },
  });
}


export interface TagSpaceContext {
  user_name: string,
  user_handle: string,
  user_url: string,
  community_name: string,
  community_url: string,
}

export async function fetchTagSpaceContext(context: RequestContext): Promise<TagSpaceContext> {
  return request(context, {route: {method: HTTPMethods.GET, path: Api.TAGS_SPACE_CONTEXT}});
}


export async function fetchTagId(
  context: RequestContext,
  tagId: string,
): Promise<RestResponsesRaw.FetchTagId> {
  const params = {tagId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.TAG,
      params,
    },
  });
}


// rename
export async function fetchTagRandom(
  context: RequestContext,
  options: RestOptions.FetchTagSearchRandom = {},
): Promise<RestResponsesRaw.FetchTagSearchRandom> {
  const query = {
    community_id: options.communityId,
    content: options.content,
    name: options.name,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAGS_SEARCH_RANDOM,
    },
  });
}


// the public tag directory listing
export async function fetchTagsDirectory(
  context: RequestContext,
  options: RestOptions.FetchTagsDirectory = {},
): Promise<RestResponsesRaw.FetchTagsDirectory> {
  const query = {
    limit: options.limit,
    nsfw: options.nsfw,
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAGS_DIRECTORY,
    },
  });
}


export async function fetchTags(
  context: RequestContext,
  options: RestOptions.FetchTags = {},
): Promise<RestResponsesRaw.FetchTags> {
  const query = {
    after: options.after,
    before: options.before,
    community_id: options.communityId,
    content: options.content,
    limit: options.limit,
    name: options.name,
    sort_by: options.sortBy,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAGS,
    },
  });
}


export async function postTagsImport(
  context: RequestContext,
  options: RestOptions.PostTagsImport,
): Promise<RestResponsesRaw.PostTagsImport> {
  const body = {
    can_manage: options.canManage,
    community_id: options.communityId || undefined,
    overwrite: options.overwrite,
    url: options.url,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.TAGS_IMPORT,
    },
  });
}


export async function fetchTagsExport(
  context: RequestContext,
  options: RestOptions.FetchTagsExport & {communityId?: null | string} = {},
): Promise<RestResponsesRaw.FetchTagsExport> {
  const query = {
    community_id: options.communityId || undefined,
    content: options.content,
    name: options.name,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAGS_EXPORT,
    },
  });
}


export async function fetchTagBlobs(
  context: RequestContext,
  tagId: string,
  options: RestOptions.FetchTagBlobs,
): Promise<RestResponsesRaw.FetchTagBlobs> {
  const params = {tagId};
  const query = {
    channel_id: options.channelId,
    community_id: options.communityId,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAG_BLOBS,
      params,
    },
  });
}


export async function fetchTagStorage(
  context: RequestContext,
  tagId: string,
  options: RestOptions.FetchTagStorage = {},
): Promise<RestResponsesRaw.FetchTagStorage> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const params = {tagId};
  const query = {
    community_id: options.communityId || undefined,
    max_file_size: maxFileSize,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAG_STORAGE,
      params,
    },
  });
}


export async function fetchTagVariable(
  context: RequestContext,
  tagId: string,
  storageType: number,
  storageId: string,
  options: RestOptions.FetchTagVariable,
): Promise<RestResponsesRaw.FetchTagVariable> {
  const params = {tagId, storageType, storageId};
  const query = {
    name: options.name,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAG_VARIABLE,
      params,
    },
  });
}


export async function fetchTagVariables(
  context: RequestContext,
  tagId: string,
  options: RestOptions.FetchTagVariables,
): Promise<RestResponsesRaw.FetchTagVariables> {
  const params = {tagId};
  const query = {
    channel_id: options.channelId,
    community_id: options.communityId,
    user_id: options.userId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.TAG_VARIABLES,
      params,
    },
  });
}


export async function fetchUser(
  context: RequestContext,
  userId: string,
): Promise<RestResponsesRaw.FetchUser> {
  const params = {userId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.USER,
      params,
    },
  });
}


export async function fetchUserReminders(
  context: RequestContext,
  userId: string,
  options: RestOptions.FetchUserReminders = {},
): Promise<RestResponsesRaw.FetchReminders> {
  const params = {userId};
  const query = {
    after: options.after,
    before: options.before,
    community_id: options.communityId,
    limit: options.limit,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.USER_REMINDERS,
      params,
    },
  });
}


export async function fetchUserLLMMemories(
  context: RequestContext,
  userId: string,
): Promise<RestResponsesRaw.FetchUserLLMMemories> {
  const params = {userId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.USER_LLM_MEMORIES,
      params,
    },
  });
}


export async function fetchUserPremiumCommunities(
  context: RequestContext,
  userId: string,
): Promise<RestResponsesRaw.FetchUserPremiumServers> {
  const params = {userId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.USER_PREMIUM_COMMUNITIES,
      params,
    },
  });
}


export async function putUserPremiumCommunity(
  context: RequestContext,
  userId: string,
  communityId: string,
): Promise<RestResponsesRaw.PutUserPremiumServer> {
  const params = {communityId, userId};
  return request(context, {
    route: {
      method: HTTPMethods.PUT,
      path: Api.USER_PREMIUM_COMMUNITY,
      params,
    },
  });
}


export async function deleteUserPremiumCommunity(
  context: RequestContext,
  userId: string,
  communityId: string,
): Promise<RestResponsesRaw.DeleteUserPremiumServer> {
  const params = {communityId, userId};
  return request(context, {
    route: {
      method: HTTPMethods.DELETE,
      path: Api.USER_PREMIUM_COMMUNITY,
      params,
    },
  });
}


export async function fetchPremiumCredits(
  context: RequestContext,
): Promise<RestResponsesRaw.FetchPremiumCredits> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.PREMIUM_CREDITS,
    },
  });
}


export async function fetchPremiumLimits(
  context: RequestContext,
): Promise<RestResponsesRaw.FetchPremiumLimits> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.PREMIUM_LIMITS,
    },
  });
}


export async function postPremiumCreditsGive(
  context: RequestContext,
  amount: number,
): Promise<RestResponsesRaw.PostPremiumCreditsGive> {
  return request(context, {
    body: {amount},
    route: {
      method: HTTPMethods.POST,
      path: Api.PREMIUM_CREDITS_GIVE,
    },
  });
}


export async function fetchDiscordPremiumSponsors(context: RequestContext, guildId: string): Promise<{user_ids: string[]}> {
  return request(context, {
    route: {method: HTTPMethods.GET, path: Api.DISCORD_PREMIUM_SPONSORS, params: {guildId}},
  });
}


export async function fetchDiscordPremium(
  context: RequestContext,
): Promise<RestResponsesRaw.FetchDiscordPremium> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.DISCORD_PREMIUM,
    },
  });
}


export async function fetchUserSettings(
  context: RequestContext,
  userId: string,
): Promise<RestResponsesRaw.FetchUserSettings> {
  const params = {userId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.USER_SETTINGS,
      params,
    },
  });
}


export async function fetchUserTags(
  context: RequestContext,
  userId: string,
  options: RestOptions.FetchUserTags = {},
): Promise<RestResponsesRaw.FetchUserTags> {
  const params = {userId};
  const query = {
    after: options.after,
    before: options.before,
    content: options.content,
    limit: options.limit,
    name: options.name,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.USER_TAGS,
      params,
    },
  });
}


export async function fetchUserTagsCommands(
  context: RequestContext,
  userId: string,
): Promise<RestResponsesRaw.FetchUserTagsCommands> {
  const params = {userId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.USER_TAGS_COMMANDS,
      params,
    },
  });
}


export async function fetchUserVoices(
  context: RequestContext,
  userId: string,
): Promise<RestResponsesRaw.FetchUserVoices> {
  const params = {userId};
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.USER_VOICES,
      params,
    },
  });
}


export async function funAsciiArtFromImage(
  context: RequestContext,
  options: RestOptions.FunAsciiArtFromImage,
): Promise<RestResponsesRaw.FunAsciiArtFromImage> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    size: options.size,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.FUN_ASCII_ART_FROM_IMAGE,
    },
  });
}


export async function funAsciiArtFromText(
  context: RequestContext,
  options: RestOptions.FunAsciiArtFromText,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.FUN_ASCII_ART_FROM_TEXT,
    },
  });
}


export async function funTextToSpeech(
  context: RequestContext,
  options: RestOptions.FunTextToSpeech,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  // a body instead of a query, long text url encoded can be over nginx's uri limit (414)
  const body = {
    max_file_size: maxFileSize,
    text: options.text,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    voice: options.voice,
    voice_clip: options.voiceClip || undefined,
    voice_id: options.voiceId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.FUN_TEXT_TO_SPEECH,
    },
  });
}


export async function generateTag(
  context: RequestContext,
  options: RestOptions.GenerateTag,
): Promise<RestResponsesRaw.GenerateTag> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    credits_alert: options.creditsAlert || undefined,
    from_ai: options.fromAI,
    max_file_size: maxFileSize,
    memory: options.memory,
    model: options.model,
    parent_id: options.parentId,
    personality: options.personality,
    personality_preference: options.personalityPreference,
    prompt: options.prompt,
    situation: options.situation,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.TAGS_GENERATE,
    },
    signal: options.signal,
  });
}


// how long a voice generation's stream can take in all (its spoken sentences, the reply and its checks)
const GENERATE_TAG_VOICE_TIMEOUT = 3 * 60 * 1000;

// NotSoAI asked by voice (`.ai listen`): the api answers with newline delimited json, each spoken sentence (with its
// speech) goes to `onVoice` as soon as it's written, then the usual result. An error after it started streaming comes as
// a line too, thrown here like the api's other errors (`message` is the api's)
export async function generateTagVoice(
  context: RequestContext,
  options: RestOptions.GenerateTag,
  onVoice: (line: RestResponsesRaw.GenerateTagVoiceLine) => void,
): Promise<RestResponsesRaw.GenerateTag> {
  const body = {
    credits_alert: options.creditsAlert || undefined,
    memory: options.memory,
    model: options.model,
    parent_id: options.parentId,
    personality: options.personality,
    personality_preference: options.personalityPreference,
    prompt: options.prompt,
    situation: options.situation,
    voice: true,
  };
  const response: Response = await request(context, {
    body,
    dataOnly: false,
    route: {
      method: HTTPMethods.POST,
      path: Api.TAGS_GENERATE,
    },
    // also stops reading the stream, its later sentences aren't said
    signal: options.signal,
    timeout: GENERATE_TAG_VOICE_TIMEOUT,
  });
  const stream = response.body;
  if (!stream) {
    throw new Error('NotSoAI\'s voice reply was empty');
  }
  const decoder = new TextDecoder();
  let buffered = '';
  let result: null | RestResponsesRaw.GenerateTag = null;
  const handle = (line: string) => {
    if (!line.trim()) {
      return;
    }
    const data = JSON.parse(line);
    if (data.type === 'voice') {
      onVoice({audio: (typeof(data.audio) === 'string') ? data.audio : null, text: String(data.text || '')});
    } else if (data.type === 'result') {
      const { type, ...rest } = data;
      result = rest;
    } else if (data.type === 'error') {
      throw new UserError(String(data.message || 'NotSoAI couldn\'t answer, try again'));
    }
  };
  for await (const chunk of stream as AsyncIterable<Uint8Array>) {
    // a voice line's audio comes in many chunks, only the new text is searched for its end
    let start = 0, from = buffered.length;
    buffered += decoder.decode(chunk, {stream: true});
    for (let newline = buffered.indexOf('\n', from); newline !== -1; newline = buffered.indexOf('\n', start)) {
      handle(buffered.slice(start, newline));
      start = newline + 1;
    }
    buffered = buffered.slice(start);
  }
  handle(buffered + decoder.decode());
  if (!result) {
    throw new Error('NotSoAI\'s voice reply ended early, try again');
  }
  return result;
}


export async function googleContentVisionLabels(
  context: RequestContext,
  options: RestOptions.GoogleContentVisionBase,
): Promise<RestResponsesRaw.GoogleContentVisionLabels> {
  const query = {
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.GOOGLE_CONTENT_VISION_LABELS,
    },
  });
}


export async function googleContentVisionOCR(
  context: RequestContext,
  options: RestOptions.GoogleContentVisionBase,
): Promise<RestResponsesRaw.GoogleContentVisionOCR> {
  const query = {
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.GOOGLE_CONTENT_VISION_OCR,
    },
  });
}


export async function googleContentVisionSafeSearch(
  context: RequestContext,
  options: RestOptions.GoogleContentVisionBase,
): Promise<RestResponsesRaw.GoogleContentVisionSafeSearch> {
  const query = {
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.GOOGLE_CONTENT_VISION_SAFE_SEARCH,
    },
  });
}


export async function googleContentVisionWebDetection(
  context: RequestContext,
  options: RestOptions.GoogleContentVisionBase,
): Promise<RestResponsesRaw.GoogleContentVisionWebDetection> {
  const query = {
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.GOOGLE_CONTENT_VISION_WEB_DETECTION,
    },
  });
}


export async function googleTranslate(
  context: RequestContext,
  options: RestOptions.GoogleTranslate,
): Promise<RestResponsesRaw.GoogleTranslate> {
  // a body instead of a query, ocr'd text url encoded can be over nginx's uri limit (414)
  const body = {
    from_language: options.from,
    text: options.text,
    to_language: options.to,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.GOOGLE_TRANSLATE,
    },
  });
}


export async function mediaACreateFSK(
  context: RequestContext,
  options: RestOptions.MediaACreateFSK,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    mode: options.mode,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_A_CREATE_FSK,
    },
  });
}


export async function mediaACreateSong(
  context: RequestContext,
  options: RestOptions.MediaACreateSong,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    bars: options.bars,
    bpm: options.bpm,
    chords: options.chords,
    drums: options.drums,
    max_file_size: maxFileSize,
    safe: options.safe,
    sound: options.sound,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_A_CREATE_SONG,
    },
  });
}


export async function mediaACreateSFX(
  context: RequestContext,
  options: RestOptions.MediaACreateSFX,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    duration: options.duration,
    loop: options.loop,
    max_file_size: maxFileSize,
    platform: options.platform,
    prompt: options.prompt,
    prompt_influence: options.promptInfluence,
    safe: options.safe,
    seed: options.seed,
    steps: options.steps,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_A_CREATE_SFX,
    },
  });
}


export async function mediaACreateMusic(
  context: RequestContext,
  options: RestOptions.MediaACreateMusic,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    duration: options.duration,
    instrumental: options.instrumental,
    max_file_size: maxFileSize,
    platform: options.platform,
    prompt: options.prompt,
    safe: options.safe,
    seed: options.seed,
    steps: options.steps,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_A_CREATE_MUSIC,
    },
  });
}


export async function mediaAIVManipulationADHD(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationADHD,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    horizontal: options.horizontal,
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_ADHD,
    },
  });
}


export async function mediaAIVManipulationAndroid(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAndroid,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_ANDROID,
    },
  });
}


export async function mediaAIVManipulationAudioPutConcat(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAudioPutBase,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    longest: options.longest,
    loop: !options.noloop,
    max_file_size: maxFileSize,
    safe: options.safe,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_AUDIO_PUT_CONCAT,
    },
  });
}


export async function mediaAIVManipulationAudioPutMix(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAudioPutBase,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    longest: options.longest,
    loop: !options.noloop,
    max_file_size: maxFileSize,
    safe: options.safe,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_AUDIO_PUT_MIX,
    },
  });
}


export async function mediaAIVManipulationAudioPutReplace(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAudioPutBase,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    longest: options.longest,
    loop: !options.noloop,
    max_file_size: maxFileSize,
    safe: options.safe,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_AUDIO_PUT_REPLACE,
    },
  });
}


export async function mediaAIVManipulationConcat(
  context: RequestContext,
  options: RestOptions.MediaBaseOptionsMultiple,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_CONCAT,
    },
  });
}


export async function mediaAIVManipulationConvert(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationConvert,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    remove_audio: options.removeAudio,
    safe: options.safe,
    size: options.size,
    to: options.to,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_CONVERT,
    },
  });
}


export async function mediaAIVManipulationFadeIn(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationFadeIn,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    color: options.color,
    duration: options.duration,
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_FADE_IN,
    },
  });
}


export async function mediaAIVManipulationFadeOut(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationFadeOut,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    color: options.color,
    duration: options.duration,
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_FADE_OUT,
    },
  });
}


export async function mediaAIVManipulationExtractMedia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_EXTRACT_MEDIA,
    },
  });
}


export async function mediaAIVManipulationInterpolate(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationInterpolate,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    loop: !options.noloop,
    max_file_size: maxFileSize,
    safe: options.safe,
    segment: options.segment,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_INTERPOLATE,
    },
  });
}


export async function mediaAIVManipulationJoin(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationJoin,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    loop: !options.noloop,
    max_file_size: maxFileSize,
    no_resize: options.noresize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    urls: options.urls,
    vertical: options.vertical,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_JOIN,
    },
  });
}


export async function mediaAIVManipulationKine(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationKine,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    kine_url: options.kineUrl,
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    // the api tells the .kine upload apart from the media by its key
    files: (options.kineFile) ? [{...options.kineFile, key: 'kine_file'}] : undefined,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_KINE,
    },
  });
}


export async function mediaAIVManipulationOverlay(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationOverlay,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    blend: options.blend,
    color: options.color,
    fade: options.fade,
    fade_duration: options.fadeDuration,
    fade_start: options.fadeStart,
    loop: !options.noloop,
    max_file_size: maxFileSize,
    opacity: options.opacity,
    resize: options.resize,
    safe: options.safe,
    similarity: options.similarity,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    urls: options.urls,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_OVERLAY,
    },
  });
}


export async function mediaAIVManipulationReverse(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationReverse,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    audio: !options.noaudio,
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_REVERSE,
    },
  });
}


export async function mediaAIVManipulationSeeSaw(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_SEE_SAW,
    },
  });
}


export async function mediaAIVManipulationShuffle(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationShuffle,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    segment: options.segment,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_SHUFFLE,
    },
  });
}


export async function mediaAIVManipulationSnip(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationSnip,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    audio_only: options.audioOnly,
    end: options.end,
    max_file_size: maxFileSize,
    safe: options.safe,
    start: options.start,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_SNIP,
    },
  });
}


export async function mediaAIVManipulationSpeed(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationSpeed,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    pitch: options.pitch,
    safe: options.safe,
    speed: options.speed,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_SPEED,
    },
  });
}


export async function mediaAIVManipulationVeg(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationVeg,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    cutoff: options.cutoff,
    extra_urls: (options.extraUrls && options.extraUrls.length) ? options.extraUrls : undefined,
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
    veg_url: options.vegUrl,
  };
  return request(context, {
    file: options.file,
    // the api tells the .veg upload apart from the media by its key
    files: (options.vegFile) ? [{...options.vegFile, key: 'veg_file'}] : undefined,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_VEG,
    },
  });
}


export async function mediaAIVManipulationVep(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationVep,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
    vep_url: options.vepUrl,
  };
  return request(context, {
    file: options.file,
    // the api tells the .vep upload apart from the media by its key
    files: (options.vepFile) ? [{...options.vepFile, key: 'vep_file'}] : undefined,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_VEP,
    },
  });
}


export async function mediaAIVManipulationWlmp(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationWlmp,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
    wlmp_url: options.wlmpUrl,
  };
  return request(context, {
    file: options.file,
    // the api tells the .wlmp upload apart from the media by its key
    files: (options.wlmpFile) ? [{...options.wlmpFile, key: 'wlmp_file'}] : undefined,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_WLMP,
    },
  });
}


export async function mediaAIVToolsAnalyze(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.MediaAIVToolsAnalyze> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_TOOLS_ANALYZE,
    },
  });
}


export async function mediaAIVToolsExif(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.MediaAIVToolsExif> {
  const query = {
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_TOOLS_EXIF,
    },
  });
}


export async function mediaAVManipulationAudioAutotune(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioAutotune,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    key: options.key,
    max_file_size: maxFileSize,
    safe: options.safe,
    strength: options.strength,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_AUTOTUNE,
    },
  });
}


export async function mediaAVManipulationAudioBitcrush(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioBitcrush,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    bits: options.bits,
    max_file_size: maxFileSize,
    mix: options.mix,
    mode: options.mode,
    safe: options.safe,
    samples: options.samples,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_BITCRUSH,
    },
  });
}


export async function mediaAVManipulationAudioBoostBass(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_BOOST_BASS,
    },
  });
}


export async function mediaAVManipulationAudioChannelsCombine(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_CHANNELS_COMBINE,
    },
  });
}


export async function mediaAVManipulationAudioChannelsInvert(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_CHANNELS_INVERT,
    },
  });
}


export async function mediaAVManipulationAudioChorus(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioChorus,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    delay: options.delay,
    depth: options.depth,
    max_file_size: maxFileSize,
    mix: options.mix,
    rate: options.rate,
    safe: options.safe,
    url: options.url,
    voices: options.voices,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_CHORUS,
    },
  });
}


export async function mediaAVManipulationAudioCompress(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioCompress,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    no_revert: options.norevert,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_COMPRESS,
    },
  });
}


export async function mediaAVManipulationAudioDelay(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioDelay,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    delay: options.delay,
    max_file_size: maxFileSize,
    safe: options.safe,
    snip: options.snip,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_DELAY,
    },
  });
}


export async function mediaAVManipulationAudioDestroy(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_DESTROY,
    },
  });
}


export async function mediaAVManipulationAudioDistortion(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioDistortion,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    drive: options.drive,
    low_pass: options.lowPass,
    max_file_size: maxFileSize,
    mix: options.mix,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_DISTORTION,
    },
  });
}


export async function mediaAVManipulationAudioEqualizer(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioEqualizer,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    air: options.air,
    bass: options.bass,
    high_mids: options.highMids,
    low_mids: options.lowMids,
    max_file_size: maxFileSize,
    mids: options.mids,
    safe: options.safe,
    sub_bass: options.subBass,
    treble: options.treble,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_EQUALIZER,
    },
  });
}


export async function mediaAVManipulationAudioFlanger(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioFlanger,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    delay: options.delay,
    depth: options.depth,
    max_file_size: maxFileSize,
    phase: options.phase,
    regen: options.regen,
    safe: options.safe,
    speed: options.speed,
    url: options.url,
    width: options.width,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_FLANGER,
    },
  });
}


export async function mediaAVManipulationAudioGapper(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioGapper,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    frequency: options.frequency,
    length: options.length,
    max_file_size: maxFileSize,
    safe: options.safe,
    snip: options.snip,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_GAPPER,
    },
  });
}


export async function mediaAVManipulationAudioVocoder(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioVocoder,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    bands: options.bands,
    chord: options.chord,
    max_file_size: maxFileSize,
    safe: options.safe,
    synth: options.synth,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_VOCODER,
    },
  });
}


export async function mediaAVManipulationAudioVocoderMelody(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioVocoderMelody,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    bands: options.bands,
    bpm: options.bpm,
    max_file_size: maxFileSize,
    melody: options.melody,
    midi_url: options.midiUrl,
    safe: options.safe,
    synth: options.synth,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_VOCODER_MELODY,
    },
  });
}


export async function mediaAVManipulationAudioMultiPitch(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioMultiPitch,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    engine: options.engine,
    formants: options.formants,
    max_file_size: maxFileSize,
    normalize: options.normalize,
    safe: options.safe,
    semitones: options.semitones,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_MULTIPITCH,
    },
  });
}


export async function mediaAVManipulationAudioNormalize(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioNormalize,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    strength: options.strength,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_NORMALIZE,
    },
  });
}


export async function mediaAVManipulationAudioPaulstretch(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioPaulstretch,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    resolution: options.resolution,
    safe: options.safe,
    stretch: options.stretch,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_PAULSTRETCH,
    },
  });
}


export async function mediaAVManipulationAudioPingPong(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioPingPong,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    keep_length: options.keepLength,
    length: options.length,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_PING_PONG,
    },
  });
}


export async function mediaAVManipulationAudioPitch(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioPitch,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_PITCH,
    },
  });
}


export async function mediaAVManipulationAudioReverb(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioReverb,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    decay: options.decay,
    delay: options.delay,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    volume: options.volume,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_REVERB,
    },
  });
}


export async function mediaAVManipulationAudioReverse(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_REVERSE,
    },
  });
}


export async function mediaAVManipulationAudioSentenceMix(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioSentenceMix,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    bpm: options.bpm,
    gap: options.gap,
    max_file_size: maxFileSize,
    safe: options.safe,
    sentence: options.sentence,
    skip_missing: options.skipMissing,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_SENTENCE_MIX,
    },
  });
}


export async function mediaAVManipulationAudioTremolo(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioTremolo,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    depth: options.depth,
    frequency: options.frequency,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_TREMOLO,
    },
  });
}


export async function mediaAVManipulationAudioVibrato(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioVibrato,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    blend: options.blend,
    depth: options.depth,
    frequency: options.frequency,
    max_file_size: maxFileSize,
    points: options.points,
    safe: options.safe,
    semitones: options.semitones,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_VIBRATO,
    },
  });
}


export async function mediaAVManipulationAudioVolume(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioVolume,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    volume: options.volume,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_VOLUME,
    },
  });
}


export async function mediaAVManipulationAudioWahWah(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioWahWah,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    depth: options.depth,
    max_file_size: maxFileSize,
    rate: options.rate,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_AUDIO_WAH_WAH,
    },
  });
}


export async function mediaAVManipulationSetBitRate(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationSetBitRate,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    audio: options.audio,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    video: options.video,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_SET_BITRATE,
    },
  });
}


export async function mediaAVManipulationStammer(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationStammer,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    color_mode: options.colorMode,
    matcher_mode: options.matcherMode,
    max_file_size: maxFileSize,
    safe: options.safe,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_STAMMER,
    },
  });
}


export async function mediaAVManipulationWaveform(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationWaveform,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    color: options.color,
    max_file_size: maxFileSize,
    safe: options.safe,
    split: options.split,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_MANIPULATION_WAVEFORM,
    },
  });
}


export async function mediaAVToolsAudioToImage(
  context: RequestContext,
  options: RestOptions.MediaAVToolsAudioToImage,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    high: options.high,
    invert: options.invert,
    low: options.low,
    max_file_size: maxFileSize,
    mode: options.mode,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_TOOLS_AUDIO_TO_IMAGE,
    },
  });
}


export async function mediaAVToolsAutoSubtitle(
  context: RequestContext,
  options: RestOptions.MediaAVToolsAutoSubtitle,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    font: options.font,
    font_url: options.fontUrl,
    highlight: options.highlight,
    max_file_size: maxFileSize,
    safe: options.safe,
    translate: options.translate,
    url: options.url,
    yellow: options.yellow,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_TOOLS_AUTO_SUBTITLE,
    },
  });
}


export async function mediaAVToolsExtractAudio(
  context: RequestContext,
  options: RestOptions.MediaAVToolsExtractAudio,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    allowed_mimetypes: options.allowedMimetypes,
    max_file_size: maxFileSize,
    mimetype: options.mimetype,
    safe: options.safe,
    url: options.url,
    waveform: options.waveform,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_TOOLS_EXTRACT_AUDIO,
    },
  });
}


export async function mediaAVToolsFSKDecode(
  context: RequestContext,
  options: RestOptions.MediaAVToolsFSKDecode,
): Promise<RestResponsesRaw.MediaAVToolsFSKDecode> {
  const query = {
    mode: options.mode,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_TOOLS_FSK_DECODE,
    },
  });
}


export async function mediaAVToolsIdentify(
  context: RequestContext,
  options: RestOptions.MediaAVToolsIdentify,
): Promise<RestResponsesRaw.MediaAVToolsIdentify> {
  const query = {
    start: options.start,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_TOOLS_IDENTIFY,
    },
  });
}


export async function mediaAVToolsTranscribe(
  context: RequestContext,
  options: RestOptions.MediaAVToolsTranscribe,
): Promise<RestResponsesRaw.MediaAVToolsTranscribe> {
  const query = {
    file: options.fileFormat,
    highlight: options.highlight,
    speakers: options.speakers,
    url: options.url,
    vad: options.vad || undefined,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AV_TOOLS_TRANSCRIBE,
    },
  });
}


export async function mediaICreateBsod(
  context: RequestContext,
  options: RestOptions.MediaICreateBsod,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    aspect: options.aspect,
    background_color: options.backgroundColor,
    bit64: options.bit64,
    crt: options.crt,
    driver: options.driver,
    face: options.face,
    format: options.format,
    hide_face: options.hideFace,
    hide_percent: options.hidePercent,
    hide_qr: options.hideQr,
    max_file_size: maxFileSize,
    params: options.params,
    percent: options.percent,
    qr: options.qr,
    resolution: options.resolution,
    safe: options.safe,
    seed: options.seed,
    stop_code: options.stopCode,
    style: options.style,
    system: options.system,
    text: options.text,
    text_color: options.textColor,
    theme: options.theme,
    title: options.title,
    url: options.url,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_BSOD,
    },
  });
}


export async function mediaICreateBsodStopCodes(
  context: RequestContext,
  options: RestOptions.MediaICreateBsodStopCodes,
): Promise<RestResponsesRaw.MediaICreateBsodStopCodes> {
  const query = {
    system: options.system,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.MEDIA_I_CREATE_BSOD_STOP_CODES,
    },
  });
}


export async function mediaICreateHacker(
  context: RequestContext,
  options: RestOptions.MediaICreateHacker,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    template: options.template,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_HACKER,
    },
  });
}


export async function mediaICreateWinError(
  context: RequestContext,
  options: RestOptions.MediaICreateWinError,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    buttons: options.buttons,
    close_disabled: options.closeDisabled,
    frame_color: options.frameColor,
    gradient_colors: options.gradientColors,
    icon: options.icon,
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    system: options.system,
    text: options.text,
    title: options.title,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_WINERROR,
    },
  });
}


export async function mediaICreateWinErrorIcons(
  context: RequestContext,
  options: RestOptions.MediaICreateWinErrorIcons,
): Promise<RestResponsesRaw.FileResponse> {
  const query = {
    system: options.system,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.MEDIA_I_CREATE_WINERROR_ICONS,
    },
  });
}


export async function mediaICreatePresidential(
  context: RequestContext,
  options: RestOptions.MediaICreatePresidential,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    date: options.date,
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    time: options.time,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_PRESIDENTIAL,
    },
  });
}


export async function mediaICreateRealfact(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_REALFACT,
    },
  });
}


export async function mediaICreateRetrowave(
  context: RequestContext,
  options: RestOptions.MediaICreateRetrowave,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    background: options.background,
    line_1: options.line1,
    line_2: options.line2,
    line_3: options.line3,
    max_file_size: maxFileSize,
    safe: options.safe,
    text_style: options.textStyle,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_RETROWAVE,
    },
  });
}


export async function mediaICreateEinstein(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_EINSTEIN,
    },
  });
}


export async function mediaICreateYacht(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_YACHT,
    },
  });
}


export async function mediaICreateFoggyWindow(
  context: RequestContext,
  options: RestOptions.MediaICreateFoggyWindow,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    background: options.background,
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_FOGGY_WINDOW,
    },
  });
}


export async function mediaICreateNeon(
  context: RequestContext,
  options: RestOptions.MediaICreateTextLines,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    text_2: options.text2,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_NEON,
    },
  });
}


export async function mediaICreateSnowWriting(
  context: RequestContext,
  options: RestOptions.MediaICreateTextLines,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    text_2: options.text2,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_SNOW_WRITING,
    },
  });
}


export async function mediaICreateSoup(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_SOUP,
    },
  });
}


export async function mediaICreateTreeCarving(
  context: RequestContext,
  options: RestOptions.MediaICreateTextLines,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    text_2: options.text2,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_TREE_CARVING,
    },
  });
}


export async function mediaICreateWoodenSign(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_WOODEN_SIGN,
    },
  });
}


export async function mediaICreateLucia(
  context: RequestContext,
  options: RestOptions.MediaICreateLucia,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    name: options.name,
    safe: options.safe,
    text: options.text,
    title: options.title,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_LUCIA,
    },
  });
}


export async function mediaICreateLuciaPortrait(
  context: RequestContext,
  options: RestOptions.MediaICreateLuciaPortrait,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    name: options.name,
    safe: options.safe,
    text: options.text,
    title: options.title,
    url: options.url,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_LUCIA_PORTRAIT,
    },
  });
}


export async function mediaICreateSonic(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_SONIC,
    },
  });
}


export async function mediaICreateThonkify(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_THONKIFY,
    },
  });
}


function quoteAuthorBody(value: RestOptions.MediaICreateQuoteAuthor) {
  const styles = value.displayNameStyles;
  return {
    avatar_url: value.avatarUrl,
    bot: value.bot,
    color: value.color,
    decoration_url: value.decorationUrl,
    display_name_styles: (styles) ? {colors: styles.colors, effect_id: styles.effectId, font_id: styles.fontId} : undefined,
    guild_tag: value.guildTag,
    guild_tag_badge_url: value.guildTagBadgeUrl,
    name: value.name,
    new_member: value.newMember,
    role_icon_emoji: value.roleIconEmoji,
    role_icon_url: value.roleIconUrl,
    verified: value.verified,
  };
}

// what the api draws, shared by `quote` and a server report's image of the reported message
function quoteBody(options: RestOptions.MediaICreateQuote) {
  const embed = options.embed;
  const author = quoteAuthorBody;
  const reply = options.reply;
  return {
    attachments: options.attachments,
    author: author(options.author),
    compact: options.compact,
    components: options.components,
    content: options.content,
    edited: options.edited,
    embed: (embed) ? {
      author: embed.author,
      color: embed.color,
      description: embed.description,
      fields: embed.fields,
      footer: embed.footer,
      image_url: embed.imageUrl,
      thumbnail_url: embed.thumbnailUrl,
      title: embed.title,
    } : undefined,
    image_url: options.imageUrl || undefined,
    light: options.light,
    mentions: options.mentions,
    name_color: options.nameColor || undefined,
    portrait_url: options.portraitUrl || undefined,
    reactions: options.reactions,
    reply: (reply) ? {
      attachment: reply.attachment,
      author: (reply.author) ? author(reply.author) : undefined,
      content: reply.content,
      deleted: reply.deleted,
    } : undefined,
    timestamp: options.timestamp,
  };
}

export async function mediaICreateQuote(
  context: RequestContext,
  options: RestOptions.MediaICreateQuote,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...quoteBody(options),
    max_file_size: getDefaultMaxFileSize(context, options),
    safe: options.safe,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_QUOTE,
    },
  });
}


function postAuthorBody(value: RestOptions.MediaICreatePostAuthor) {
  return {
    avatar_url: value.avatarUrl || undefined,
    handle: value.handle || undefined,
    name: value.name || undefined,
    verified: value.verified || undefined,
  };
}

// what `tweet` and `truth` share. a count that wasn't set stays out of the body (the api makes it up), 0 is a count
function postBody(options: RestOptions.MediaICreatePost) {
  const quote = options.quote;
  return {
    account: options.account || undefined,
    author: (options.author) ? postAuthorBody(options.author) : undefined,
    content: options.content,
    image_url: options.imageUrl || undefined,
    likes: options.likes ?? undefined,
    portrait_url: options.portraitUrl || undefined,
    quote: (quote) ? {
      author: postAuthorBody(quote.author),
      content: quote.content,
      image_url: quote.imageUrl || undefined,
      timestamp: quote.timestamp,
    } : undefined,
    quote_url: options.quoteUrl || undefined,
    reply_to: options.replyTo || undefined,
    reposts: options.reposts ?? undefined,
    timestamp: options.timestamp,
    timezone: options.timezone || undefined,
  };
}

export async function mediaICreatePostUrl(
  context: RequestContext,
  options: RestOptions.MediaICreatePostUrl,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    layout: options.layout || undefined,
    max_file_size: getDefaultMaxFileSize(context, options),
    post: options.post || undefined,
    safe: options.safe,
    theme: options.theme || undefined,
    timezone: options.timezone || undefined,
    url: options.url,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_POST_URL,
    },
  });
}

export async function mediaICreateBluesky(
  context: RequestContext,
  options: RestOptions.MediaICreateBluesky,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    bookmarks: options.bookmarks ?? undefined,
    max_file_size: getDefaultMaxFileSize(context, options),
    replies: options.replies ?? undefined,
    safe: options.safe,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_BLUESKY,
    },
  });
}


export async function mediaICreateInstagram(
  context: RequestContext,
  options: RestOptions.MediaICreateInstagram,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    comments: options.comments ?? undefined,
    max_file_size: getDefaultMaxFileSize(context, options),
    safe: options.safe,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_INSTAGRAM,
    },
  });
}

export async function mediaICreateLinkedin(
  context: RequestContext,
  options: RestOptions.MediaICreateLinkedin,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    comments: options.comments ?? undefined,
    degree: options.degree,
    headline: options.headline || undefined,
    layout: options.layout,
    max_file_size: getDefaultMaxFileSize(context, options),
    quote_headline: options.quoteHeadline || undefined,
    safe: options.safe,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_LINKEDIN,
    },
  });
}

function greentextPostBody(value: RestOptions.MediaICreateGreentextPost) {
  const file = value.file;
  return {
    content: value.content,
    file: (file) ? {
      height: file.height || undefined,
      name: file.name || undefined,
      size: file.size || undefined,
      width: file.width || undefined,
    } : undefined,
    image_url: value.imageUrl || undefined,
    name: value.name || undefined,
    subject: value.subject || undefined,
    time: value.time ?? undefined,
    timestamp: value.timestamp,
    tripcode: value.tripcode || undefined,
  };
}

export async function mediaICreateGreentext(
  context: RequestContext,
  options: RestOptions.MediaICreateGreentext,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    board: options.board || undefined,
    max_file_size: getDefaultMaxFileSize(context, options),
    number: options.number || undefined,
    op: options.op,
    parent: (options.parent) ? greentextPostBody(options.parent) : undefined,
    post: greentextPostBody(options.post),
    // 0 is a count, only one that wasn't set is made up
    replies: options.replies ?? undefined,
    safe: options.safe,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_GREENTEXT,
    },
  });
}

export async function mediaICreateTwitch(
  context: RequestContext,
  options: RestOptions.MediaICreateTwitch,
): Promise<RestResponsesRaw.FileResponse> {
  const reply = options.reply;
  const body = {
    account: options.account || undefined,
    // an empty list is no badges, left out the api picks (a partner's check)
    badges: options.badges ?? undefined,
    content: options.content,
    max_file_size: getDefaultMaxFileSize(context, options),
    name: options.name || undefined,
    name_color: options.nameColor || undefined,
    reply: (reply) ? {content: reply.content, name: reply.name} : undefined,
    safe: options.safe,
    style: options.style || undefined,
    theme: options.theme,
    timestamp: options.timestamp || undefined,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_TWITCH,
    },
  });
}

export async function mediaICreatePostAccounts(
  context: RequestContext,
  options: RestOptions.MediaICreatePostAccounts,
): Promise<RestResponsesRaw.MediaICreatePostAccounts> {
  const query = {
    query: options.query || undefined,
    site: options.site,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.MEDIA_I_CREATE_POST_ACCOUNTS,
    },
  });
}

export async function mediaICreatePostGames(
  context: RequestContext,
  options: RestOptions.MediaICreatePostGames,
): Promise<RestResponsesRaw.MediaICreatePostGames> {
  const query = {
    query: options.query || undefined,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.MEDIA_I_CREATE_POST_GAMES,
    },
  });
}

// a review has no image, quoted post or reply, those stay out of the body whatever the shared options hold
export async function mediaICreateSteamReview(
  context: RequestContext,
  options: RestOptions.MediaICreateSteamReview,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    early_access: options.earlyAccess || undefined,
    funny: options.funny ?? undefined,
    game: options.game || undefined,
    helpful: options.helpful ?? undefined,
    hours: options.hours ?? undefined,
    hours_at_review: options.hoursAtReview ?? undefined,
    image_url: undefined,
    max_file_size: getDefaultMaxFileSize(context, options),
    products: options.products ?? undefined,
    quote: undefined,
    received_free: options.receivedFree || undefined,
    recommended: options.recommended ?? undefined,
    reply_to: undefined,
    reviews: options.reviews ?? undefined,
    safe: options.safe,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_STEAM_REVIEW,
    },
  });
}

export async function mediaICreateTruth(
  context: RequestContext,
  options: RestOptions.MediaICreateTruth,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    max_file_size: getDefaultMaxFileSize(context, options),
    safe: options.safe,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_TRUTH,
    },
  });
}

export async function mediaICreateThreads(
  context: RequestContext,
  options: RestOptions.MediaICreateThreads,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    max_file_size: getDefaultMaxFileSize(context, options),
    replies: options.replies ?? undefined,
    safe: options.safe,
    shares: options.shares ?? undefined,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_THREADS,
    },
  });
}

export async function mediaICreateMastodon(
  context: RequestContext,
  options: RestOptions.MediaICreateMastodon,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    layout: options.layout,
    max_file_size: getDefaultMaxFileSize(context, options),
    quotes: options.quotes ?? undefined,
    replies: options.replies ?? undefined,
    safe: options.safe,
    theme: options.theme,
    timestamp_short: options.timestampShort || undefined,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_MASTODON,
    },
  });
}

export async function mediaICreateTweet(
  context: RequestContext,
  options: RestOptions.MediaICreateTweet,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    bookmarks: options.bookmarks ?? undefined,
    max_file_size: getDefaultMaxFileSize(context, options),
    note: options.note || undefined,
    replies: options.replies ?? undefined,
    safe: options.safe,
    theme: options.theme,
    views: options.views ?? undefined,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_TWEET,
    },
  });
}


export async function mediaICreateYoutubeComment(
  context: RequestContext,
  options: RestOptions.MediaICreateYoutubeComment,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    channel: (options.channel) ? postAuthorBody(options.channel) : undefined,
    creator: options.creator,
    edited: options.edited,
    heart: options.heart,
    max_file_size: getDefaultMaxFileSize(context, options),
    pinned: options.pinned,
    replies: options.replies ?? undefined,
    safe: options.safe,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_YOUTUBE_COMMENT,
    },
  });
}


export async function mediaICreateTikTok(
  context: RequestContext,
  options: RestOptions.MediaICreateTikTok,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    creator: options.creator || undefined,
    max_file_size: getDefaultMaxFileSize(context, options),
    replies: options.replies ?? undefined,
    safe: options.safe,
    sticker: options.sticker,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_TIKTOK,
    },
  });
}


export async function mediaICreateFacebook(
  context: RequestContext,
  options: RestOptions.MediaICreateFacebook,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    comments: options.comments ?? undefined,
    layout: options.layout,
    max_file_size: getDefaultMaxFileSize(context, options),
    // an empty list is a post with no discs, left out they're made up
    reactions: options.reactions ?? undefined,
    safe: options.safe,
    shares: options.shares ?? undefined,
    theme: options.theme,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_FACEBOOK,
    },
  });
}


export async function mediaICreateReddit(
  context: RequestContext,
  options: RestOptions.MediaICreateReddit,
): Promise<RestResponsesRaw.FileResponse> {
  const body = {
    ...postBody(options),
    comments: options.comments ?? undefined,
    flair: options.flair || undefined,
    layout: options.layout,
    max_file_size: getDefaultMaxFileSize(context, options),
    safe: options.safe,
    subreddit: options.subreddit || undefined,
    theme: options.theme,
    title: options.title || undefined,
    // 0 and a score under it are scores
    upvotes: options.upvotes ?? undefined,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_REDDIT,
    },
  });
}


export async function mediaICreateTombstone(
  context: RequestContext,
  options: RestOptions.MediaICreateTombstone,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    line_1: options.line1,
    line_2: options.line2,
    line_3: options.line3,
    line_4: options.line4,
    line_5: options.line5,
    max_file_size: maxFileSize,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_TOMBSTONE,
    },
  });
}


export async function mediaICreateWordcloud(
  context: RequestContext,
  options: RestOptions.MediaICreateWordcloud,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    background: options.background,
    exclude: options.exclude,
    height: options.height,
    max_file_size: maxFileSize,
    safe: options.safe,
    seed: options.seed,
    shape: options.shape,
    theme: options.theme,
    width: options.width,
    words: options.words,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_WORDCLOUD,
    },
  });
}


export async function mediaICreateWordcloudBackground(
  context: RequestContext,
  options: RestOptions.MediaICreateWordcloudBackground,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    background: options.background,
    exclude: options.exclude,
    height: options.height,
    max_file_size: maxFileSize,
    safe: options.safe,
    seed: options.seed,
    shape: options.shape,
    theme: options.theme,
    url: options.url,
    width: options.width,
    words: options.words,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_WORDCLOUD_BACKGROUND,
    },
  });
}


export async function mediaIVManipulationAcid(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAcid,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    levels: options.levels,
    max_file_size: maxFileSize,
    safe: options.safe,
    seed: options.seed,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_ACID,
    },
  });
}


export async function mediaIVManipulationArtistic(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_ARTISTIC,
    },
  });
}


export async function mediaIVManipulationAscii(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAscii,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    invert: options.invert,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    zoom: options.zoom,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_ASCII,
    },
  });
}


export async function mediaIVManipulationBackgroundRemove(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationBackgroundRemoveOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    model: options.model,
    safe: options.safe,
    trim: options.trim,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_BACKGROUND_REMOVE,
    },
  });
}


export async function mediaIVManipulationColorRemove(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationColorRemove,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    blend: options.blend,
    color: options.color,
    max_file_size: maxFileSize,
    safe: options.safe,
    similarity: options.similarity,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_COLOR_REMOVE,
    },
  });
}


export async function mediaIVManipulationBill(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_BILL,
    },
  });
}


export async function mediaIVManipulationBlur(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationBlur,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_BLUR,
    },
  });
}


export async function mediaIVManipulationBlurple(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_BLURPLE,
    },
  });
}


export async function mediaIVManipulationBounce(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationBounce,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    axis: options.axis,
    bounces: options.bounces,
    duration: options.duration,
    max_file_size: maxFileSize,
    minimum: options.minimum,
    safe: options.safe,
    style: options.style,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_BOUNCE,
    },
  });
}


export async function mediaIVManipulationBurn(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_BURN,
    },
  });
}


export async function mediaIVManipulationCaption(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCaption,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    bottom: options.bottom,
    font: options.font,
    font_url: options.fontUrl,
    max_file_size: maxFileSize,
    safe: options.safe,
    top: options.top,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CAPTION,
    },
  });
}


export async function mediaIVManipulationCartoon(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCartoon,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    amount: options.amount,
    brightness: options.brightness,
    levels: options.levels,
    max_file_size: maxFileSize,
    method: options.method,
    pattern: options.pattern,
    safe: options.safe,
    saturation: options.saturation,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CARTOON,
    },
  });
}


export async function mediaIVManipulationCharcoal(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCharcoal,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    radius: options.radius,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CHARCOAL,
    },
  });
}


export async function mediaIVManipulationCharcoalAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCharcoal,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    radius: options.radius,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CHARCOAL_ANIMATED,
    },
  });
}


export async function mediaIVManipulationCircle(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCircle,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CIRCLE,
    },
  });
}


export async function mediaIVManipulationCrop(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCrop,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    height: options.height,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    width: options.width,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CROP,
    },
  });
}


export async function mediaIVManipulationCropAuto(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCropAuto,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    zoom: options.zoom,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CROP_AUTO,
    },
  });
}


export async function mediaIVManipulationCropCircle(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CROP_CIRCLE,
    },
  });
}


export async function mediaIVManipulationCropFace(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCropFace,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    zoom: options.zoom,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CROP_FACE,
    },
  });
}


export async function mediaIVManipulationCropTriangle(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CROP_TRIANGLE,
    },
  });
}


export async function mediaIVManipulationCropTwitterHex(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CROP_TWITTER_HEX,
    },
  });
}


export async function mediaIVManipulationDance(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDance,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    bpm: options.bpm,
    max_file_size: maxFileSize,
    model: options.model,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DANCE,
    },
  });
}


export async function mediaIVManipulationDatamosh(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDatamosh,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    chance: options.chance,
    max_file_size: maxFileSize,
    repeat: options.repeat,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DATAMOSH,
    },
  });
}


export async function mediaIVManipulationDeepfry(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDeepfry,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    keep_transparency: options.keepTransparency,
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DEEPFRY,
    },
  });
}


export async function mediaIVManipulationDemotivate(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDemotivate,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    title: options.title,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DEMOTIVATE,
    },
  });
}


export async function mediaIVManipulationDerain(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DERAIN,
    },
  });
}


export async function mediaIVManipulationDetunnel(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTunnel,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    spiral: options.spiral,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DETUNNEL,
    },
  });
}


export async function mediaIVManipulationDice(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDice,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    grid: options.grid,
    max_file_size: maxFileSize,
    safe: options.safe,
    seed: options.seed,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DICE,
    },
  });
}


export async function mediaIVManipulationDistort(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDistort,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    arguments: options.arguments,
    max_file_size: maxFileSize,
    method: options.method,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DISTORT,
    },
  });
}


export async function mediaIVManipulationDrawFaces(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DRAW_FACES,
    },
  });
}


export async function mediaIVManipulationDrawObjects(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DRAW_OBJECTS,
    },
  });
}


export async function mediaIVManipulationEdgeDetect(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationEdgeDetect,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    invert: options.invert,
    max_file_size: maxFileSize,
    method: options.method,
    mix: options.mix,
    safe: options.safe,
    strength: options.strength,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_EDGE_DETECT,
    },
  });
}


export async function mediaIVManipulationEmboss(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationEmboss,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    azimuth: options.azimuth,
    compose: options.compose,
    elevation: options.elevation,
    depth: options.depth,
    intensity: options.intensity,
    gray: options.gray,
    max_file_size: maxFileSize,
    method: options.method,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_EMBOSS,
    },
  });
}


export async function mediaIVManipulationEmojiMosaic(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationEmojiMosaic,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    size: options.size,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_EMOJI_MOSAIC,
    },
  });
}


export async function mediaIVManipulationExo(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationExo,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    rain: options.rain,
    safe: options.safe,
    swirl: options.swirl,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_EXO,
    },
  });
}


export async function mediaIVManipulationExplode(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationExplode,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_EXPLODE,
    },
  });
}


export async function mediaIVManipulationExplodeAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationExplode,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_EXPLODE_ANIMATED,
    },
  });
}


export async function mediaIVManipulationEyes(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationEyes,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    flipped: options.flipped,
    max_file_size: maxFileSize,
    safe: options.safe,
    type: options.type,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_EYES,
    },
  });
}


export async function mediaIVManipulationFaceAbove(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceAbove,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    faces: options.faces,
    max_file_size: maxFileSize,
    safe: options.safe,
    size: options.size,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_ABOVE,
    },
  });
}


export async function mediaIVManipulationFaceAlien(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_ALIEN,
    },
  });
}


export async function mediaIVManipulationFaceAnime(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceAnime,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    eyes: options.eyes,
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_ANIME,
    },
  });
}


export async function mediaIVManipulationFaceClown(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_CLOWN,
    },
  });
}


export async function mediaIVManipulationDepth(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDepth,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    colormap: options.colormap,
    invert: options.invert,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DEPTH,
    },
  });
}


export async function mediaIVManipulationDepthBlur(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDepthBlur,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    max_file_size: maxFileSize,
    miniature: options.miniature,
    range: options.range,
    safe: options.safe,
    url: options.url,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DEPTH_BLUR,
    },
  });
}


export async function mediaIVManipulationDepthParallax(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDepthParallax,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    duration: options.duration,
    max_file_size: maxFileSize,
    motion: options.motion,
    safe: options.safe,
    url: options.url,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DEPTH_PARALLAX,
    },
  });
}


export async function mediaIVManipulationDepthStereo(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDepthStereo,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    max_file_size: maxFileSize,
    safe: options.safe,
    type: options.type,
    url: options.url,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_DEPTH_STEREO,
    },
  });
}


export async function mediaIVManipulationFaceCutout(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceCutout,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    color: options.color,
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    size: options.size,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_CUTOUT,
    },
  });
}


export async function mediaIVManipulationFaceFat(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceFat,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    size: options.size,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_FAT,
    },
  });
}


export async function mediaIVManipulationFaceForehead(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceForehead,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    size: options.size,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_FOREHEAD,
    },
  });
}


export async function mediaIVManipulationFaceFeaturesExpressionMood(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceFeaturesExpressionMood,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    level: options.level,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  const params = {
    mood: options.mood,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_FEATURES_EXPRESSION_MOOD,
      params,
    },
  });
}


export async function mediaIVManipulationFaceFeaturesSwap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceFeaturesSwap,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    mode: options.mode,
    multiplier: options.multiplier,
    regions: options.regions,
    safe: options.safe,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_FEATURES_SWAP,
    },
  });
}


export async function mediaIVManipulationFaceBigHead(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceBigHead,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    size: options.size,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_BIG_HEAD,
    },
  });
}


export async function mediaIVManipulationFaceFilter(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceFilter,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    filter: options.filter,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_FILTER,
    },
  });
}


export async function mediaIVManipulationFaceHalloweenHat(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceHalloweenHat,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    hat: options.hat,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_HALLOWEEN_HAT,
    },
  });
}


export async function mediaIVManipulationFaceJoy(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_JOY,
    },
  });
}


export async function mediaIVManipulationFaceKnight(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_KNIGHT,
    },
  });
}


export async function mediaIVManipulationFaceLenin(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_LENIN,
    },
  });
}


export async function mediaIVManipulationFaceMonaLisa(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_MONA_LISA,
    },
  });
}


export async function mediaIVManipulationFaceMountRushmore(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    face: options.face,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_MOUNT_RUSHMORE,
    },
  });
}


export async function mediaIVManipulationFaceSwap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceSwap,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_faces: options.maxFaces,
    max_file_size: maxFileSize,
    safe: options.safe,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_SWAP,
    },
  });
}


export async function mediaIVManipulationFaceSwapBuscemi(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceSwapPreset,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_faces: options.maxFaces,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_SWAP_BUSCEMI,
    },
  });
}


export async function mediaIVManipulationFaceSwapChad(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceSwapPreset,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_faces: options.maxFaces,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_SWAP_CHAD,
    },
  });
}


export async function mediaIVManipulationFaceSwapKirk(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceSwapPreset,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_faces: options.maxFaces,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_SWAP_KIRK,
    },
  });
}


export async function mediaIVManipulationFaceXmasCap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceXmasCap,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    color: options.color,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FACE_XMAS_CAP,
    },
  });
}


export async function mediaIVManipulationFisheye(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FISHEYE,
    },
  });
}


export async function mediaIVManipulationFlash(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    delay: options.delay,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FLASH,
    },
  });
}


export async function mediaIVManipulationFlip(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FLIP,
    },
  });
}


export async function mediaIVManipulationFlop(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_FLOP,
    },
  });
}


export async function mediaIVManipulationGiggles(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GIGGLES,
    },
  });
}


export async function mediaIVManipulationGlass(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GLASS,
    },
  });
}


export async function mediaIVManipulationGlitch(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGlitch,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    iterations: options.iterations,
    keep_transparency: options.keepTransparency,
    max_file_size: maxFileSize,
    safe: options.safe,
    seed: options.seed,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GLITCH,
    },
  });
}


export async function mediaIVManipulationGlitchAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGlitch,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    iterations: options.iterations,
    keep_transparency: options.keepTransparency,
    max_file_size: maxFileSize,
    safe: options.safe,
    seed: options.seed,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GLITCH_ANIMATED,
    },
  });
}


export async function mediaIVManipulationGlobe(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGlobe,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    tiled: options.tiled,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GLOBE,
    },
  });
}


export async function mediaIVManipulationGlow(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGlow,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GLOW,
    },
  });
}


export async function mediaIVManipulationGold(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GOLD,
    },
  });
}


export async function mediaIVManipulationGradientMap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGradientMap,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    stops: options.stops,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GRADIENT_MAP,
    },
  });
}


export async function mediaIVManipulationGrain(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGrain,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    flags: options.flags,
    max_file_size: maxFileSize,
    safe: options.safe,
    strength: options.strength,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GRAIN,
    },
  });
}


export async function mediaIVManipulationGrayscale(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_GRAYSCALE,
    },
  });
}


export async function mediaIVManipulationHidden(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHidden,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    share: options.share,
    size: options.size,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_HIDDEN,
    },
  });
}


export async function mediaIVManipulationHueCurveRGBA(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueCurveRGBA,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    all: options.all,
    alpha: options.alpha,
    blue: options.blue,
    green: options.green,
    max_file_size: maxFileSize,
    red: options.red,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_HUE_CURVE_RGBA,
    },
  });
}


export async function mediaIVManipulationHueShiftCCS(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftCCS,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    gain: options.gain,
    gamma: options.gamma,
    hue: options.hue,
    max_file_size: maxFileSize,
    offset: options.offset,
    safe: options.safe,
    saturation: options.saturation,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_HUE_SHIFT_CCS,
    },
  });
}


export async function mediaIVManipulationHueShiftYIQ(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftYIQ,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    hue: options.hue,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_HUE_SHIFT_YIQ,
    },
  });
}


export async function mediaIVManipulationHueShiftHSL(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftHSL,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    hue: options.hue,
    lightness: options.lightness,
    max_file_size: maxFileSize,
    safe: options.safe,
    saturation: options.saturation,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_HUE_SHIFT_HSL,
    },
  });
}


export async function mediaIVManipulationHueShiftHSV(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftHSV,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    brightness: options.brightness,
    hue: options.hue,
    max_file_size: maxFileSize,
    safe: options.safe,
    saturation: options.saturation,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_HUE_SHIFT_HSV,
    },
  });
}


export async function mediaIVManipulationHueShiftHSVFFMPEG(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftHSV,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    brightness: options.brightness,
    hue: options.hue,
    max_file_size: maxFileSize,
    safe: options.safe,
    saturation: options.saturation,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_HUE_SHIFT_HSV_FFMPEG,
    },
  });
}


export async function mediaIVManipulationHueShiftRGB(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftRGB,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    blue: options.blue,
    green: options.green,
    max_file_size: maxFileSize,
    red: options.red,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_HUE_SHIFT_RGB,
    },
  });
}


export async function mediaIVManipulationImplode(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationImplode,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_IMPLODE,
    },
  });
}


export async function mediaIVManipulationImplodeAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationImplode,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_IMPLODE_ANIMATED,
    },
  });
}


export async function mediaIVManipulationInOut(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    delay: options.delay,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_IN_OUT,
    },
  });
}


export async function mediaIVManipulationInstantCamera(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationInstantCamera,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_INSTANT_CAMERA,
    },
  });
}


export async function mediaIVManipulationInvert(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_INVERT,
    },
  });
}


export async function mediaIVManipulationInvertLAB(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationInvertLAB,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    a: options.a,
    b: options.b,
    lightness: options.lightness,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_INVERT_LAB,
    },
  });
}


export async function mediaIVManipulationInvertRGBA(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationInvertRGBA,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    alpha: options.alpha,
    blue: options.blue,
    green: options.green,
    max_file_size: maxFileSize,
    red: options.red,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_INVERT_RGBA,
    },
  });
}


export async function mediaIVManipulationJPEG(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationJPEG,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    keep_transparency: options.keepTransparency,
    max_file_size: maxFileSize,
    quality: options.quality,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_JPEG,
    },
  });
}


export async function mediaIVManipulationLabelsAnalysis(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LABELS_ANALYSIS,
    },
  });
}


export async function mediaIVManipulationLabelsExcuse(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LABELS_EXCUSE,
    },
  });
}


export async function mediaIVManipulationLabelsIFunny(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LABELS_IFUNNY,
    },
  });
}


export async function mediaIVManipulationLabelsKirby(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LABELS_KIRBY,
    },
  });
}


export async function mediaIVManipulationLabelsPerfection(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LABELS_PERFECTION,
    },
  });
}


export async function mediaIVManipulationLabelsTriggered2(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LABELS_TRIGGERED_2,
    },
  });
}


export async function mediaIVManipulationLabelsTriggered3(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LABELS_TRIGGERED_3,
    },
  });
}


export async function mediaIVManipulationLatte(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LATTE,
    },
  });
}


export async function mediaIVManipulationLayer(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LAYER,
    },
  });
}


export async function mediaIVManipulationLegofy(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationLegofy,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    dither: options.dither,
    max_file_size: maxFileSize,
    palette: options.palette,
    safe: options.safe,
    size: options.size,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LEGOFY,
    },
  });
}


export async function mediaIVManipulationLightRays(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationLightRays,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    sensitivity: options.sensitivity,
    strength: options.strength,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LIGHT_RAYS,
    },
  });
}


export async function mediaIVManipulationLUT(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationLUT,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    cube_url: options.cubeUrl,
    interpolation: options.interpolation,
    max_file_size: maxFileSize,
    safe: options.safe,
    strength: options.strength,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    // the api tells the .cube upload apart from the media by its key
    files: (options.cubeFile) ? [{...options.cubeFile, key: 'cube_file'}] : undefined,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_LUT,
    },
  });
}


export async function mediaIVManipulationMagik(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMagik,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MAGIK,
    },
  });
}


export async function mediaIVManipulationMagikAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMagikAnimated,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    boomerang: options.boomerang,
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MAGIK_ANIMATED,
    },
  });
}


export async function mediaIVManipulationMandalaScope(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMandalaScope,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    max_file_size: maxFileSize,
    rotation: options.rotation,
    safe: options.safe,
    scale: options.scale,
    translation: options.translation,
    url: options.url,
    zoom: options.zoom,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MANDALASCOPE,
    },
  });
}


export async function mediaIVManipulationMeme(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMeme,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    bottom: options.bottom,
    font: options.font,
    font_url: options.fontUrl,
    max_file_size: maxFileSize,
    safe: options.safe,
    top: options.top,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MEME,
    },
  });
}


export async function mediaIVManipulationMirrorBottom(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMirror,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    percentage: options.percentage,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MIRROR_BOTTOM,
    },
  });
}


export async function mediaIVManipulationMirrorLeft(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMirror,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    percentage: options.percentage,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MIRROR_LEFT,
    },
  });
}


export async function mediaIVManipulationMirrorRight(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMirror,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    percentage: options.percentage,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MIRROR_RIGHT,
    },
  });
}


export async function mediaIVManipulationMirrorTop(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMirror,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    percentage: options.percentage,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MIRROR_TOP,
    },
  });
}


export async function mediaIVManipulationMitosis(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMitosis,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    direction: options.direction,
    duration: options.duration,
    max_file_size: maxFileSize,
    safe: options.safe,
    style: options.style,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MITOSIS,
    },
  });
}


export async function mediaIVManipulationMotionBlur(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMotionBlur,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    strength: options.strength,
    url: options.url,
    vertical: options.vertical,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MOTION_BLUR,
    },
  });
}


export async function mediaIVManipulationMultiply(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMultiply,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    grid: options.grid,
    max_file_size: maxFileSize,
    rotate: options.rotate,
    safe: options.safe,
    seed: options.seed,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MULTIPLY,
    },
  });
}


export async function mediaIVManipulationMuseum(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_MUSEUM,
    },
  });
}


export async function mediaIVManipulationOffset(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOffset,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    background: options.background,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OFFSET,
    },
  });
}


export async function mediaIVManipulationOldTV(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOldTV,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    animated: options.animated,
    grayscale: options.grayscale,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OLD_TV,
    },
  });
}


export async function mediaIVManipulationOrb(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOrb,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    direction: options.direction,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_ORB,
    },
  });
}


export async function mediaIVManipulationOutIn(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    delay: options.delay,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OUT_IN,
    },
  });
}


export async function mediaIVManipulationOverlay9Gag(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_9GAG,
    },
  });
}


export async function mediaIVManipulationOverlayAchievement(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayAchievement,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    gamerscore: options.gamerscore,
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_ACHIEVEMENT,
    },
  });
}


export async function mediaIVManipulationOverlayAdidas(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_ADIDAS,
    },
  });
}


export async function mediaIVManipulationOverlayBandicam(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_BANDICAM,
    },
  });
}


export async function mediaIVManipulationOverlayBinoculars(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_BINOCULARS,
    },
  });
}


export async function mediaIVManipulationOverlayBlackPanther(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_BLACK_PANTHER,
    },
  });
}


export async function mediaIVManipulationOverlayBrazzers(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_BRAZZERS,
    },
  });
}


export async function mediaIVManipulationOverlayCoolGuy(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_COOL_GUY,
    },
  });
}


export async function mediaIVManipulationOverlayDork(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_DORK,
    },
  });
}


export async function mediaIVManipulationOverlayFace(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayFace,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FACE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAfghanistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_AFGHANISTAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAlbania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ALBANIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAlgeria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ALGERIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAndorra(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ANDORRA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAngola(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ANGOLA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAntigua(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ANTIGUA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagArgentina(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ARGENTINA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagArmenia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ARMENIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAsexual(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ASEXUAL,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAustralia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_AUSTRALIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAustria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_AUSTRIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagAzerbaijan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_AZERBAIJAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBahamas(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BAHAMAS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBahrain(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BAHRAIN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBangladesh(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BANGLADESH,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBarbados(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BARBADOS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBelarus(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BELARUS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBelgium(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BELGIUM,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBelize(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BELIZE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBenin(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BENIN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBhutan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BHUTAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBisexual(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BISEXUAL,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBolivia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BOLIVIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBosnia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BOSNIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBotswana(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BOTSWANA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBrazil(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BRAZIL,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBrunei(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BRUNEI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBulgaria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BULGARIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBurkinaFaso(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BURKINA_FASO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagBurundi(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_BURUNDI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCambodia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CAMBODIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCameroon(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CAMEROON,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCanada(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CANADA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCapeVerde(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CAPE_VERDE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCentralAfricanRepublic(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CENTRAL_AFRICAN_REPUBLIC,
    },
  });
}


export async function mediaIVManipulationOverlayFlagChad(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CHAD,
    },
  });
}


export async function mediaIVManipulationOverlayFlagChile(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CHILE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagChina(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CHINA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagColombia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_COLOMBIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagComoros(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_COMOROS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCongo(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CONGO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCostaRica(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_COSTA_RICA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCroatia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CROATIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCuba(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CUBA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCyprus(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CYPRUS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagCzechia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_CZECHIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagDenmark(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_DENMARK,
    },
  });
}


export async function mediaIVManipulationOverlayFlagDjibouti(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_DJIBOUTI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagDominica(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_DOMINICA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagDominicanRepublic(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_DOMINICAN_REPUBLIC,
    },
  });
}


export async function mediaIVManipulationOverlayFlagDRCongo(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_DR_CONGO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEastTimor(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_EAST_TIMOR,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEcuador(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ECUADOR,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEgypt(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_EGYPT,
    },
  });
}


export async function mediaIVManipulationOverlayFlagElSalvador(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_EL_SALVADOR,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEngland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ENGLAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEquatorialGuinea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_EQUATORIAL_GUINEA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEritrea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ERITREA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEstonia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ESTONIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEswatini(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ESWATINI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEthiopia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ETHIOPIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagEU(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_EU,
    },
  });
}


export async function mediaIVManipulationOverlayFlagFiji(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_FIJI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagFinland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_FINLAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagFrance(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_FRANCE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGabon(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GABON,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGambia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GAMBIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGeorgia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GEORGIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGermany(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GERMANY,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGhana(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GHANA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGreece(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GREECE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGrenada(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GRENADA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGuatemala(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GUATEMALA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGuinea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GUINEA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGuineaBissau(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GUINEA_BISSAU,
    },
  });
}


export async function mediaIVManipulationOverlayFlagGuyana(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_GUYANA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagHaiti(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_HAITI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagHonduras(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_HONDURAS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagHongKong(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_HONG_KONG,
    },
  });
}


export async function mediaIVManipulationOverlayFlagHungary(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_HUNGARY,
    },
  });
}


export async function mediaIVManipulationOverlayFlagIceland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ICELAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagIndia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_INDIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagIndonesia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_INDONESIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagIran(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_IRAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagIraq(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_IRAQ,
    },
  });
}


export async function mediaIVManipulationOverlayFlagIreland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_IRELAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagIsrael(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ISRAEL,
    },
  });
}


export async function mediaIVManipulationOverlayFlagItaly(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ITALY,
    },
  });
}


export async function mediaIVManipulationOverlayFlagIvoryCoast(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_IVORY_COAST,
    },
  });
}


export async function mediaIVManipulationOverlayFlagJamaica(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_JAMAICA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagJapan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_JAPAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagJordan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_JORDAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagKazakhstan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_KAZAKHSTAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagKenya(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_KENYA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagKiribati(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_KIRIBATI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagKosovo(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_KOSOVO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagKuwait(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_KUWAIT,
    },
  });
}


export async function mediaIVManipulationOverlayFlagKyrgyzstan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_KYRGYZSTAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLaos(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LAOS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLatvia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LATVIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLebanon(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LEBANON,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLesbian(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LESBIAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLesotho(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LESOTHO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLGBT(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LGBT,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLiberia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LIBERIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLibya(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LIBYA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLiechtenstein(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LIECHTENSTEIN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLithuania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LITHUANIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagLuxembourg(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_LUXEMBOURG,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMacau(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MACAU,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMadagascar(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MADAGASCAR,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMalawi(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MALAWI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMalaysia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MALAYSIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMaldives(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MALDIVES,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMali(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MALI,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMalta(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MALTA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMarshallIslands(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MARSHALL_ISLANDS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMauritania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MAURITANIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMauritius(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MAURITIUS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMexico(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MEXICO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMicronesia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MICRONESIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMLM(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MLM,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMoldova(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MOLDOVA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMonaco(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MONACO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMongolia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MONGOLIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMontenegro(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MONTENEGRO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMorocco(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MOROCCO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMozambique(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MOZAMBIQUE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagMyanmar(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_MYANMAR,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNamibia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NAMIBIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNauru(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NAURU,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNepal(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NEPAL,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNetherlands(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NETHERLANDS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNewZealand(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NEW_ZEALAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNicaragua(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NICARAGUA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNiger(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NIGER,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNigeria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NIGERIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNonBinary(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NONBINARY,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNorthKorea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NORTH_KOREA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNorthMacedonia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NORTH_MACEDONIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagNorway(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_NORWAY,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPanama(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PANAMA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPapuaNewGuinea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PAPUA_NEW_GUINEA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagParaguay(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PARAGUAY,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPeru(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PERU,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPhilippines(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PHILIPPINES,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPoland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_POLAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPortugal(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PORTUGAL,
    },
  });
}


export async function mediaIVManipulationOverlayFlagQatar(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_QATAR,
    },
  });
}


export async function mediaIVManipulationOverlayFlagRomania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ROMANIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSaintKitts(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SAINT_KITTS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSaintLucia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SAINT_LUCIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSaintVincent(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SAINT_VINCENT,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSamoa(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SAMOA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSanMarino(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SAN_MARINO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSaoTome(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SAO_TOME,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSaudiArabia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SAUDI_ARABIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagScotland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SCOTLAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSenegal(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SENEGAL,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSerbia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SERBIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSeychelles(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SEYCHELLES,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSierraLeone(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SIERRA_LEONE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSingapore(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SINGAPORE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSlovakia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SLOVAKIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSlovenia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SLOVENIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSolomonIslands(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SOLOMON_ISLANDS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSomalia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SOMALIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSouthAfrica(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SOUTH_AFRICA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSouthKorea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SOUTH_KOREA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSouthSudan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SOUTH_SUDAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSpain(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SPAIN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSriLanka(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SRI_LANKA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSudan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SUDAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSuriname(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SURINAME,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSweden(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SWEDEN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSwitzerland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SWITZERLAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagSyria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_SYRIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTaiwan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TAIWAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTajikistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TAJIKISTAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTaliban(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TALIBAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTanzania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TANZANIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagThailand(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_THAILAND,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTogo(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TOGO,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTonga(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TONGA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTrans(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TRANS,
    },
  });
}


export async function mediaIVManipulationOverlayFlagOman(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_OMAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPakistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PAKISTAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPalau(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PALAU,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPalestine(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PALESTINE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagPansexual(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_PANSEXUAL,
    },
  });
}


export async function mediaIVManipulationOverlayFlagRussia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_RUSSIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagRwanda(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_RWANDA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTrinidad(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TRINIDAD,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTunisia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TUNISIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTurkey(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TURKEY,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTurkmenistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TURKMENISTAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagTuvalu(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_TUVALU,
    },
  });
}


export async function mediaIVManipulationOverlayFlagUAE(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_UAE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagUganda(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_UGANDA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagUK(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_UK,
    },
  });
}


export async function mediaIVManipulationOverlayFlagUkraine(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_UKRAINE,
    },
  });
}


export async function mediaIVManipulationOverlayFlagUruguay(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_URUGUAY,
    },
  });
}


export async function mediaIVManipulationOverlayFlagUSA(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_USA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagUSSR(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_USSR,
    },
  });
}


export async function mediaIVManipulationOverlayFlagUzbekistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_UZBEKISTAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagVanuatu(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_VANUATU,
    },
  });
}


export async function mediaIVManipulationOverlayFlagVatican(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_VATICAN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagVenezuela(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_VENEZUELA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagVietnam(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_VIETNAM,
    },
  });
}


export async function mediaIVManipulationOverlayFlagWales(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_WALES,
    },
  });
}


export async function mediaIVManipulationOverlayFlagYemen(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_YEMEN,
    },
  });
}


export async function mediaIVManipulationOverlayFlagZambia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ZAMBIA,
    },
  });
}


export async function mediaIVManipulationOverlayFlagZimbabwe(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLAG_ZIMBABWE,
    },
  });
}


export async function mediaIVManipulationOverlayFlies(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayFlies,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    amount: options.amount,
    degrees: options.degrees,
    max_file_size: maxFileSize,
    safe: options.safe,
    speed: options.speed,
    urls: [options.url, options.flyImage].filter(Boolean),
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_FLIES,
    },
  });
}


export async function mediaIVManipulationOverlayGod(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_GOD,
    },
  });
}


export async function mediaIVManipulationOverlayGoldStar(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_GOLD_STAR,
    },
  });
}


export async function mediaIVManipulationOverlayHalfLifePistol(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_HALF_LIFE_PISTOL,
    },
  });
}


export async function mediaIVManipulationOverlayHalfLifeShotgun(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_HALF_LIFE_SHOTGUN,
    },
  });
}


export async function mediaIVManipulationOverlayHalfLifeSMG(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_HALF_LIFE_SMG,
    },
  });
}


export async function mediaIVManipulationOverlayHyperCam(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_HYPERCAM,
    },
  });
}


export async function mediaIVManipulationOverlayKeepItem(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_KEEP_ITEM,
    },
  });
}


export async function mediaIVManipulationOverlayPat(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PAT,
    },
  });
}


export async function mediaIVManipulationOverlaySpeechBubble(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlaySpeechBubble,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    direction: options.direction,
    transparent: options.transparent,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_SPEECH_BUBBLE,
    },
  });
}


export async function mediaIVManipulationOverlayMistake(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_MISTAKE,
    },
  });
}


export async function mediaIVManipulationOverlayNews(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayNews,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    label: options.label,
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    ticker: options.ticker,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_NEWS,
    },
  });
}


export async function mediaIVManipulationOverlayNotResponding(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_NOT_RESPONDING,
    },
  });
}


export async function mediaIVManipulationOverlayNotification(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayNotification,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    title: options.title,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_NOTIFICATION,
    },
  });
}


export async function mediaIVManipulationOverlayOldGuy(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_OLD_GUY,
    },
  });
}


export async function mediaIVManipulationOverlayOwO(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_OWO,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsAjitPai1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_AJIT_PAI_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsAustinEvans1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_AUSTIN_EVANS_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsBernie1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_BERNIE_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsBobRoss(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_BOB_ROSS,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsGaben1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_GABEN_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsIDubbbz1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_IDUBBBZ_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsJacksfilms1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_JACKSFILMS_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsJesus1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_JESUS_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsKeemstar1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_KEEMSTAR_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsKeemstar2(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_KEEMSTAR_2,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsLTTLinus1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_LTT_LINUS_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsMirandaCosgrove1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_MIRANDA_COSGROVE_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsStephenHawking1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_STEPHEN_HAWKING_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsTrump1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_TRUMP_1,
    },
  });
}


export async function mediaIVManipulationOverlayPersonsZuckerberg1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_PERSONS_ZUCKERBERG_1,
    },
  });
}


export async function mediaIVManipulationOverlayRespects(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_RESPECTS,
    },
  });
}


export async function mediaIVManipulationOverlayRTX(
  context: RequestContext,
  options: RestOptions.MediaBaseOptionsMultiple,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_RTX,
    },
  });
}


export async function mediaIVManipulationOverlayShutterstock(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_SHUTTERSTOCK,
    },
  });
}


export async function mediaIVManipulationOverlaySnapchat(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlaySnapchat,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    position: options.position,
    safe: options.safe,
    text: options.text,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_SNAPCHAT,
    },
  });
}


export async function mediaIVManipulationOverlayStarman(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_STARMAN,
    },
  });
}


export async function mediaIVManipulationOverlaySubtitle(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlaySubtitle,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    url: options.url,
    yellow: options.yellow,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_SUBTITLE,
    },
  });
}


export async function mediaIVManipulationOverlaySupreme(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_SUPREME,
    },
  });
}


export async function mediaIVManipulationOverlayThinking(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_THINKING,
    },
  });
}


export async function mediaIVManipulationOverlayTikTok(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayTikTok,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    dark: options.dark,
    max_file_size: maxFileSize,
    position: options.position,
    safe: options.safe,
    text: options.text,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_TIKTOK,
    },
  });
}


export async function mediaIVManipulationOverlayVHS(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_VHS,
    },
  });
}


export async function mediaIVManipulationOverlayWasted(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_WASTED,
    },
  });
}


export async function mediaIVManipulationOverlayWatchMojo(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayWatchMojo,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_WATCHMOJO,
    },
  });
}


export async function mediaIVManipulationOverlayWatermark(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayWatermark,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    margin: options.margin,
    max_file_size: maxFileSize,
    opacity: options.opacity,
    safe: options.safe,
    size: options.size,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_WATERMARK,
    },
  });
}


export async function mediaIVManipulationOverlayWheeze(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_WHEEZE,
    },
  });
}


export async function mediaIVManipulationOverlayWhoDidThis(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_WHO_DID_THIS,
    },
  });
}


export async function mediaIVManipulationOverlayYouTube(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayYouTube,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    channel: options.channel,
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_YOUTUBE,
    },
  });
}


export async function mediaIVManipulationOverlayYusuke(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OVERLAY_YUSUKE,
    },
  });
}


export async function mediaIVManipulationPaint(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPaint,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    radius: options.radius,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PAINT,
    },
  });
}


export async function mediaIVManipulationPaintAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPaint,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    radius: options.radius,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PAINT_ANIMATED,
    },
  });
}


export async function mediaIVManipulationPaper(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PAPER,
    },
  });
}


export async function mediaIVManipulationPhoSimp(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPhoSimp,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    filters: options.filters,
    grid_x: options.gridx,
    grid_y: options.gridy,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PHOSIMP,
    },
  });
}


export async function mediaIVManipulationPinchPunch(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPinchPunch,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    intensity: options.intensity,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    x: options.x,
    x_scale: options.xScale,
    y: options.y,
    y_scale: options.yScale,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PINCH_PUNCH,
    },
  });
}


export async function mediaIVManipulationPix2Pix(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPix2Pix,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    model: options.model,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PIX2PIX,
    },
  });
}


export async function mediaIVManipulationPixelate(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPixelate,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    no_lines: options.noLines,
    pixel_width: options.pixelWidth,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PIXELATE,
    },
  });
}


export async function mediaIVManipulationPixelSort(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPixelSort,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    angle: options.angle,
    interval: options.interval,
    length: options.length,
    lower: options.lower,
    max_file_size: maxFileSize,
    randomness: options.randomness,
    reverse: options.reverse,
    safe: options.safe,
    seed: options.seed,
    sort_by: options.sortBy,
    upper: options.upper,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PIXEL_SORT,
    },
  });
}


export async function mediaIVManipulationPopArt(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPopArt,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    grid: options.grid,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_POP_ART,
    },
  });
}


export async function mediaIVManipulationPrism(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPrism,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    angle: options.angle,
    clockwise: options.clockwise,
    max_file_size: maxFileSize,
    repeat: options.repeat,
    safe: options.safe,
    still: options.still,
    tilt: options.tilt,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_PRISM,
    },
  });
}


export async function mediaIVManipulationQuadart(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationQuadart,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    type: options.type,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_QUADART,
    },
  });
}


export async function mediaIVManipulationRain(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_RAIN,
    },
  });
}


export async function mediaIVManipulationRainbow(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_RAINBOW,
    },
  });
}


export async function mediaIVManipulationRainGold(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_RAIN_GOLD,
    },
  });
}


// uncaption and caption in one job on the api, one queue wait and one budget
export async function mediaIVManipulationRecaption(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRecaption,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    bottom: options.bottom,
    font: options.font,
    font_url: options.fontUrl,
    max_file_size: maxFileSize,
    safe: options.safe,
    tolerance: options.tolerance,
    top: options.top,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_RECAPTION,
    },
  });
}


export async function mediaIVManipulationRecolor(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_RECOLOR,
    },
  });
}


export async function mediaIVManipulationResize(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationResize,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    kernel: options.kernel,
    max_file_size: maxFileSize,
    ratio: options.ratio,
    safe: options.safe,
    scale: options.scale,
    size: options.size,
    type: options.type,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_RESIZE,
    },
  });
}


export async function mediaIVManipulationRGBSplit(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRGBSplit,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    offset: options.offset,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_RGB_SPLIT,
    },
  });
}


export async function mediaIVManipulationRipple(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRipple,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amplitude: options.amplitude,
    max_file_size: maxFileSize,
    offset: options.offset,
    power: options.power,
    rmin: options.rmin,
    safe: options.safe,
    type: options.type,
    url: options.url,
    width: options.width,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_RIPPLE,
    },
  });
}


export async function mediaIVManipulationRotate(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRotate,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    crop: options.crop,
    degrees: options.degrees,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_ROTATE,
    },
  });
}


export async function mediaIVManipulationRotate3d(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRotate3d,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    crop: options.crop,
    max_file_size: maxFileSize,
    order: options.order,
    pan: options.pan,
    safe: options.safe,
    roll: options.roll,
    tilt: options.tilt,
    url: options.url,
    zoom: options.zoom,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_ROTATE_3d,
    },
  });
}


export async function mediaIVManipulationScramble(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationScramble,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    grid: options.grid,
    max_file_size: maxFileSize,
    rotate: (options.norotate) ? false : options.rotate,
    safe: options.safe,
    seed: options.seed,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SCRAMBLE,
    },
  });
}


export async function mediaIVManipulationSepia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SEPIA,
    },
  });
}


export async function mediaIVManipulationSetFPS(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSetFPS,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    fps: options.fps,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SET_FPS,
    },
  });
}


export async function mediaIVManipulationSetFrameCount(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSetFrameCount,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    count: options.count,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SET_FRAME_COUNT,
    },
  });
}


export async function mediaIVManipulationShake(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationShake,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    horizontal: options.horizontal,
    max_file_size: maxFileSize,
    randomize: options.randomize,
    safe: options.safe,
    url: options.url,
    vertical: options.vertical,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SHAKE,
    },
  });
}


export async function mediaIVManipulationShakeTriggered(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SHAKE_TRIGGERED,
    },
  });
}


export async function mediaIVManipulationSharpen(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSharpen,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SHARPEN,
    },
  });
}


export async function mediaIVManipulationSideToSide(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    delay: options.delay,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SIDE_TO_SIDE,
    },
  });
}


export async function mediaIVManipulationSlide(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSlide,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    direction: options.direction,
    max_file_size: maxFileSize,
    safe: options.safe,
    speed: options.speed,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SLIDE,
    },
  });
}


export async function mediaIVManipulationSnipFrames(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSnipFrames,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    end: options.end,
    max_file_size: maxFileSize,
    safe: options.safe,
    start: options.start,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SNIP_FRAMES,
    },
  });
}


export async function mediaIVManipulationSolarize(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SOLARIZE,
    },
  });
}


export async function mediaIVManipulationSpheres(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SPHERES,
    },
  });
}


export async function mediaIVManipulationSpin(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSpin,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    circle: options.circle,
    clockwise: options.clockwise,
    crop: options.crop,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SPIN,
    },
  });
}


export async function mediaIVManipulationSpin3d(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSpin3d,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    clockwise: options.clockwise,
    max_file_size: maxFileSize,
    safe: options.safe,
    tilt: options.tilt,
    url: options.url,
    zoom: options.zoom,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SPIN_3D,
    },
  });
}


export async function mediaIVManipulationStretch(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationStretch,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    crop: options.crop,
    height: options.height,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    width: options.width,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_STRETCH,
    },
  });
}


export async function mediaIVManipulationSwapColors(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SWAP_COLORS,
    },
  });
}


export async function mediaIVManipulationSwapPixels(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SWAP_PIXELS,
    },
  });
}


export async function mediaIVManipulationSwapRGBA(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSwapRGBA,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    channels: options.channels,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SWAP_RGBA,
    },
  });
}


export async function mediaIVManipulationSwirl(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSwirl,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    degrees: options.degrees,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SWIRL,
    },
  });
}


export async function mediaIVManipulationTimecodeVegas(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTimecodeVegas,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    type: options.type,
    url: options.url,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_TIMECODE_VEGAS,
    },
  });
}


export async function mediaIVManipulationTimesquare(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_TIMESQUARE,
    },
  });
}


export async function mediaIVManipulationToGif(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_TO_GIF,
    },
  });
}


export async function mediaIVManipulationTrace(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_TRACE,
    },
  });
}


export async function mediaIVManipulationTrim(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTrim,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    margin: options.margin,
    max_file_size: maxFileSize,
    safe: options.safe,
    threshold: options.threshold,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_TRIM,
    },
  });
}


export async function mediaIVManipulationTunnel(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTunnel,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    spiral: options.spiral,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_TUNNEL,
    },
  });
}


export async function mediaIVManipulationTVSimulator(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTVSimulator,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    detail_zoom: options.detailZoom,
    line_sync: options.lineSync,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    vertical: options.vertical,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_TV_SIMULATOR,
    },
  });
}


export async function mediaIVManipulationUncaption(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationUncaption,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    tolerance: options.tolerance,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_UNCAPTION,
    },
  });
}


export async function mediaIVManipulationUniverse(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationUniverse,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    space: options.space,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_UNIVERSE,
    },
  });
}


export async function mediaIVManipulationUpToDown(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    delay: options.delay,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_UP_TO_DOWN,
    },
  });
}


export async function mediaIVManipulationVHS(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_VHS,
    },
  });
}


export async function mediaIVManipulationVaporwave(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationVaporwave,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_VAPORWAVE,
    },
  });
}


export async function mediaIVManipulationWall(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_WALL,
    },
  });
}


export async function mediaIVManipulationWatercolor(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWatercolor,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    contrast: options.contrast,
    edge: options.edge,
    max_file_size: maxFileSize,
    mixing: options.mixing,
    safe: options.safe,
    smoothing: options.smoothing,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_WATERCOLOR,
    },
  });
}


export async function mediaIVManipulationWave(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWave,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amplitude: options.amplitude,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    wave_length: options.waveLength,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_WAVE,
    },
  });
}


export async function mediaIVManipulationWaveAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWaveAnimated,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amplitude: options.amplitude,
    max_file_size: maxFileSize,
    safe: options.safe,
    speed: options.speed,
    url: options.url,
    wave_length: options.waveLength,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_WAVE_ANIMATED,
    },
  });
}


export async function mediaIVManipulationWaveVegas(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWaveVegas,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    x_frequency: options.xFrequency,
    x_intensity: options.xIntensity,
    x_phase: options.xPhase,
    x_speed: options.xSpeed,
    y_frequency: options.yFrequency,
    y_intensity: options.yIntensity,
    y_phase: options.yPhase,
    y_speed: options.ySpeed,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_WAVE_VEGAS,
    },
  });
}


export async function mediaIVManipulationWiggle(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWiggle,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    direction: options.direction,
    loop: options.loop,
    max_file_size: maxFileSize,
    safe: options.safe,
    speed: options.speed,
    url: options.url,
    wavelengths: options.wavelengths,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_WIGGLE,
    },
  });
}


export async function mediaIVManipulationWobble(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWobble,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    duration: options.duration,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    wobbles: options.wobbles,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_WOBBLE,
    },
  });
}


export async function mediaIVManipulationWrap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWrap,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    clip: options.clip,
    light: options.light,
    max_file_size: maxFileSize,
    opacity: options.opacity,
    relief: options.relief,
    rotate: options.rotate,
    safe: options.safe,
    size: options.size,
    urls: options.urls,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_WRAP,
    },
  });
}


export async function mediaIVManipulationXyt(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationXyt,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    safe: options.safe,
    text: options.text,
    url: options.url,
    xyt_id: options.xytId,
    xyt_url: options.xytUrl,
  };
  return request(context, {
    file: options.file,
    // the api tells the .xyt upload apart from the media by its key
    files: (options.xytFile) ? [{...options.xytFile, key: 'xyt_file'}] : undefined,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_XYT,
    },
  });
}


export async function mediaIVManipulationXytTemplates(
  context: RequestContext,
): Promise<RestResponsesRaw.MediaIVManipulationXytTemplates> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.MEDIA_IV_MANIPULATION_XYT_TEMPLATES,
    },
  });
}


export async function mediaIVManipulationZoom(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationZoom,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_ZOOM,
    },
  });
}


export async function mediaIVManipulationZoomBlur(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationZoomBlur,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    amount: options.amount,
    expand: options.expand,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_ZOOM_BLUR,
    },
  });
}


export async function mediaIVToolsImageToAudio(
  context: RequestContext,
  options: RestOptions.MediaIVToolsImageToAudio,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    duration: options.duration,
    high: options.high,
    invert: options.invert,
    low: options.low,
    max_file_size: maxFileSize,
    mode: options.mode,
    safe: options.safe,
    scale: options.scale,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_TOOLS_IMAGE_TO_AUDIO,
    },
  });
}


export async function mediaIVToolsOCRTranslate(
  context: RequestContext,
  options: RestOptions.MediaIVToolsOCRTranslate,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    from_language: options.from,
    max_file_size: maxFileSize,
    safe: options.safe,
    to_language: options.to,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_TOOLS_OCR_TRANSLATE,
    },
  });
}


export async function mediaIVToolsFax(
  context: RequestContext,
  options: RestOptions.MediaIVToolsFax,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    mode: options.mode,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_TOOLS_FAX,
    },
  });
}


export async function mediaIVToolsSSTV(
  context: RequestContext,
  options: RestOptions.MediaIVToolsSSTV,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    max_file_size: maxFileSize,
    mode: options.mode,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_TOOLS_SSTV,
    },
  });
}


export async function moderationSafetyScan(
  context: RequestContext,
  options: RestOptions.ModerationSafetyScan,
): Promise<RestResponsesRaw.ModerationSafetyScan> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    context: options.context,
    custom_category: options.customCategory,
    custom_instruct: options.customInstruct,
    custom_query: options.customQuery,
    custom_threshold: options.customThreshold,
    extract_frames: options.extractFrames,
    log_flags: options.logFlags,
    max_file_size: maxFileSize,
    safe: options.safe,
    source_url: options.sourceUrl,
    text: options.text,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MODERATION_SAFETY_SCAN,
    },
  });
}


export async function moderationTextScan(
  context: RequestContext,
  options: RestOptions.ModerationTextScan,
): Promise<RestResponsesRaw.ModerationTextScan> {
  const body = {
    context: options.context,
    safe: options.safe,
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MODERATION_TEXT_SCAN,
    },
  });
}


export async function putGeneratedTagError(
  context: RequestContext,
  responseId: string,
  options: RestOptions.PutGeneratedTagError,
) {
  const body = {
    error: options.error,
  };
  const params = {responseId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.TAGS_GENERATE_RESPONSE,
      params,
    },
  });
}


export async function putInfoDiscord(
  context: RequestContext,
  options: RestOptions.PutInfoDiscord,
): Promise<RestResponses.PutInfoDiscord> {
  const body = {
    cluster_id: options.clusterId,
    ram_usage: options.ramUsage,
    shard_count: options.shardCount,
    shards_per_cluster: options.shardsPerCluster,
    shards: options.shards.map((x) => {
      return {
        shard_id: x.shardId,
        status: x.status,

        applications: x.applications,
        channels: x.channels,
        channel_threads: x.channelThreads,
        emojis: x.emojis,
        events: x.events,
        guilds: x.guilds,
        guild_scheduled_events: x.guildScheduledEvents,
        members: x.members,
        member_count: x.memberCount,
        messages: x.messages,
        permission_overwrites: x.permissionOverwrites,
        presences: x.presences,
        presence_activities: x.presenceActivities,
        roles: x.roles,
        stage_instances: x.stageInstances,
        typings: x.typings,
        users: x.users,
        voice_states: x.voiceStates,
      };
    }),
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.INFO_DISCORD,
    },
  });
}


export async function putInfoMetrics(
  context: RequestContext,
  options: RestOptions.PutInfoMetrics,
): Promise<RestResponses.PutInfoMetrics> {
  const body = {
    cluster_id: options.clusterId,
    events: (options.events && options.events.length) ? options.events : undefined,
    histograms: options.histograms,
    samples: options.samples,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.INFO_METRICS,
    },
  });
}


export async function putInfoDiscordGuilds(
  context: RequestContext,
  options: RestOptions.PutInfoDiscordGuilds,
): Promise<RestResponses.PutInfoDiscordGuilds> {
  const body = {
    guild_ids: options.guildIds,
    shard_count: options.shardCount,
    shard_id: options.shardId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.INFO_DISCORD_GUILDS,
    },
  });
}


export async function postInfoDiscordGuildsChanges(
  context: RequestContext,
  options: RestOptions.PostInfoDiscordGuildsChanges,
): Promise<RestResponses.PostInfoDiscordGuildsChanges> {
  const body = {
    added: options.added.map((x) => ({guild_id: x.guildId, member_count: x.memberCount || 0, shard_id: x.shardId})),
    pruned: options.pruned,
    removed: options.removed,
    shard_count: options.shardCount,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.INFO_DISCORD_GUILDS_CHANGES,
    },
  });
}


export async function putTag(
  context: RequestContext,
  options: RestOptions.PutTag,
): Promise<RestResponsesRaw.PutTag> {
  const body = {
    community_id: options.communityId,
    content: options.content,
    name: options.name,
    reference_tag_id: options.referenceTagId,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.TAGS,
    },
  });
}


export async function putTagsDirectoryTag(
  context: RequestContext,
  tagId: string,
  options: RestOptions.PutTagsDirectoryTag,
): Promise<RestResponsesRaw.PutTagsDirectoryTag> {
  const body = {
    category: options.category,
    description: options.description,
    title: options.title,
  };
  const params = {tagId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.TAGS_DIRECTORY_TAG,
      params,
    },
  });
}


export async function putTagBlobs(
  context: RequestContext,
  tagId: string,
  options: RestOptions.PutTagBlobs,
): Promise<RestResponsesRaw.PutTagBlobs> {
  const body = {
    blobs: options.blobs.map((x) => {
      const value = (Buffer.isBuffer(x.value)) ? x.value.toString('base64') : x.value;
      return {
        storage_id: x.storageId,
        storage_type: x.storageType,
        value,
      };
    }),
    channel_id: options.channelId,
    community_id: options.communityId,
    user_id: options.userId,
  };
  const params = {tagId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.TAG_BLOBS,
      params,
    },
  });
}


export async function putTagVariable(
  context: RequestContext,
  tagId: string,
  storageType: number,
  storageId: string,
  options: RestOptions.PutTagVariable,
): Promise<RestResponsesRaw.PutTagVariable> {
  const body = {
    name: options.name,
    value: options.value,
  };
  const params = {tagId, storageType, storageId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.TAG_VARIABLE,
      params,
    },
  });
}


export async function putTagVariables(
  context: RequestContext,
  tagId: string,
  options: RestOptions.PutTagVariables,
): Promise<RestResponsesRaw.PutTagVariables> {
  const body = {
    channel_id: options.channelId,
    community_id: options.communityId,
    user_id: options.userId,
    variables: options.variables.map((x) => {
      return {
        name: x.name,
        storage_id: x.storageId,
        storage_type: x.storageType,
        value: x.value,
      };
    }),
  };
  const params = {tagId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.TAG_VARIABLES,
      params,
    },
  });
}


export async function removeCommunityFeature(
  context: RequestContext,
  communityId: string,
  feature: string,
): Promise<RestResponsesRaw.RemoveGuildFeature> {
  const body = {
    feature,
  };
  const params = {communityId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.COMMUNITY_FEATURES_REMOVE,
      params,
    },
  });
}


export async function search4Chan(
  context: RequestContext,
  options: RestOptions.Search4Chan,
): Promise<RestResponsesRaw.Search4Chan> {
  const query = {
    board: options.board,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_4CHAN,
    },
  });
}


export async function search4ChanRandom(
  context: RequestContext,
  options: RestOptions.Search4ChanRandom,
): Promise<RestResponsesRaw.Search4Chan> {
  const query = {
    nsfw: options.nsfw,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_4CHAN_RANDOM,
    },
  });
}


export async function searchBing(
  context: RequestContext,
  options: RestOptions.SearchBing,
): Promise<RestResponsesRaw.SearchBing> {
  const query = {
    query: options.query,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_BING,
    },
  });
}


export async function searchBingImages(
  context: RequestContext,
  options: RestOptions.SearchBingImages,
): Promise<RestResponsesRaw.SearchBingImages> {
  const query = {
    query: options.query,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_BING_IMAGES,
    },
  });
}


export async function searchDuckDuckGo(
  context: RequestContext,
  options: RestOptions.SearchDuckDuckGo,
): Promise<any> {
  const query = {
    query: options.query,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_DUCKDUCKGO,
    },
  });
}


export async function searchDuckDuckGoImages(
  context: RequestContext,
  options: RestOptions.SearchDuckDuckGoImages,
): Promise<RestResponsesRaw.SearchDuckDuckGoImages> {
  const query = {
    query: options.query,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_DUCKDUCKGO_IMAGES,
    },
  });
}


export async function searchE621(
  context: RequestContext,
  options: RestOptions.SearchE621,
): Promise<any> {
  const query = {
    max_results: options.max_results,
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_E621,
    },
  });
}


export async function searchE926(
  context: RequestContext,
  options: RestOptions.SearchE926,
): Promise<any> {
  const query = {
    max_results: options.max_results,
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_E926,
    },
  });
}


export async function searchGoogle(
  context: RequestContext,
  options: RestOptions.SearchGoogle,
): Promise<RestResponsesRaw.SearchGoogle> {
  const query = {
    locale: options.locale,
    max_results: options.maxResults,
    query: options.query,
    safe: options.safe,
    show_unknown: options.showUnknown,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_GOOGLE,
    },
  });
}


export async function searchGoogleImages(
  context: RequestContext,
  options: RestOptions.SearchGoogleImages,
): Promise<RestResponsesRaw.SearchGoogleImages> {
  const query = {
    locale: options.locale,
    max_results: options.maxResults,
    query: options.query,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_GOOGLE_IMAGES,
    },
  });
}


export async function searchGoogleReverseImages(
  context: RequestContext,
  options: RestOptions.SearchGoogleReverseImages,
): Promise<RestResponsesRaw.SearchGoogleReverseImages> {
  const query = {
    url: options.url,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.SEARCH_GOOGLE_REVERSE_IMAGES,
    },
  });
}


export async function searchImgur(
  context: RequestContext,
  options: RestOptions.SearchImgur,
): Promise<RestResponsesRaw.SearchImgur> {
  const query = {
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_IMGUR,
    },
  });
}


export async function searchReddit(
  context: RequestContext,
  options: RestOptions.SearchReddit,
): Promise<RestResponsesRaw.SearchReddit> {
  const query = {
    max_results: options.maxResults,
    query: options.query,
    safe: options.safe,
    sort: options.sort,
    subreddit: options.subreddit,
    time: options.time,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_REDDIT,
    },
  });
}


export async function searchRule34(
  context: RequestContext,
  options: RestOptions.SearchRule34,
): Promise<any> {
  const query = {
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_RULE34,
    },
  });
}


export async function searchRule34Paheal(
  context: RequestContext,
  options: RestOptions.SearchRule34Paheal,
): Promise<any> {
  const query = {
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_RULE34_PAHEAL,
    },
  });
}


export async function searchSteam(
  context: RequestContext,
  options: RestOptions.SearchSteam,
): Promise<RestResponsesRaw.SearchSteam> {
  const query = {
    query: options.query,
    steam_id: options.steamId,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_STEAM,
    },
  });
}


export async function searchSteamEmoji(
  context: RequestContext,
  emoji: string,
): Promise<RestResponsesRaw.SearchSteamEmoji> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_STEAM_EMOJIS_EMOJI,
      params: {emoji},
    },
  });
}


export async function searchSteamEmojis(
  context: RequestContext,
  options: RestOptions.SearchSteamEmojis,
): Promise<RestResponsesRaw.SearchSteamEmojis> {
  const query = {
    max_results: options.maxResults,
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_STEAM_EMOJIS,
    },
  });
}


export async function searchSteamProfile(
  context: RequestContext,
  options: RestOptions.SearchSteamProfile,
): Promise<RestResponsesRaw.SearchSteamProfile> {
  const query = {
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_STEAM_PROFILE,
    },
  });
}


export async function searchUrban(
  context: RequestContext,
  options: RestOptions.SearchUrban,
): Promise<RestResponsesRaw.SearchUrbanDictionary> {
  const query = {
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_URBAN_DICTIONARY,
    },
  });
}


export async function searchUrbanRandom(
  context: RequestContext,
  options: RestOptions.SearchUrbanRandom = {},
): Promise<RestResponsesRaw.SearchUrbanDictionary> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_URBAN_DICTIONARY_RANDOM,
    },
  });
}


export async function searchWikihow(
  context: RequestContext,
  options: RestOptions.SearchWikihow,
): Promise<RestResponsesRaw.SearchWikihow> {
  const query = {
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_WIKIHOW,
    },
  });
}


export async function searchWikihowRandom(
  context: RequestContext,
  options: RestOptions.SearchWikihowRandom = {},
): Promise<RestResponsesRaw.SearchWikihowRandom> {
  return request(context, {
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_WIKIHOW_RANDOM,
    },
  });
}


export async function searchWolframAlpha(
  context: RequestContext,
  options: RestOptions.SearchWolframAlpha,
): Promise<any> {
  const query = {
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_WOLFRAM_ALPHA,
    },
  });
}


export async function searchOpenverse(
  context: RequestContext,
  options: RestOptions.SearchOpenverse,
): Promise<RestResponsesRaw.SearchOpenverse> {
  const query = {
    query: options.query,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_OPENVERSE,
    },
  });
}


export async function searchYandex(
  context: RequestContext,
  options: RestOptions.SearchYandex,
): Promise<RestResponsesRaw.SearchYandex> {
  const query = {
    query: options.query,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_YANDEX,
    },
  });
}


export async function searchYandexImages(
  context: RequestContext,
  options: RestOptions.SearchYandexImages,
): Promise<RestResponsesRaw.SearchYandexImages> {
  const query = {
    query: options.query,
    safe: options.safe,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_YANDEX_IMAGES,
    },
  });
}


export async function searchYoutube(
  context: RequestContext,
  options: RestOptions.SearchYoutube,
): Promise<RestResponsesRaw.SearchYoutube> {
  const query = {
    query: options.query,
    sp: options.sp,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.SEARCH_YOUTUBE,
    },
  });
}


export async function uploadCommands(
  context: RequestContext,
  options: RestOptions.UploadCommands,
) {
  const body = {
    commands: options.commands,
    previews: options.previews,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PUT,
      path: Api.COMMANDS,
    },
  });
}


export async function utilitiesCodeRun(
  context: RequestContext,
  options: RestOptions.UtilitiesCodeRun,
): Promise<RestResponsesRaw.UtilitiesCodeRun> {
  const body = {
    code: options.code,
    language: options.language,
    premium_limits: options.premiumLimits,
    safe: options.safe,
    stdin: options.stdin,
    urls: options.urls,
    version: options.version,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_CODE_RUN,
    },
  });
}


export async function utilitiesFetchMedia(
  context: RequestContext,
  options: RestOptions.UtilitiesFetchMedia,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    do_not_error: options.doNotError,
    download_quality: options.downloadQuality,
    locale: options.locale,
    max_file_size: maxFileSize,
    media_format: options.mediaFormat,
    media_gallery_size: options.mediaGallerySize,
    media_position: options.mediaPosition,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
  };
  return request(context, {
    query,
    signal: options.signal,
    route: {
      method: HTTPMethods.GET,
      path: Api.UTILITIES_FETCH_MEDIA,
    },
  });
}


export async function utilitiesFetchText(
  context: RequestContext,
  options: RestOptions.UtilitiesFetchText,
): Promise<Response> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  // a body instead of a query, a tag's long url url encoded can be over nginx's uri limit (414)
  const body = {
    max_file_size: maxFileSize,
    strip_html: options.stripHtml,
    url: options.url,
  };
  return request(context, {
    body,
    dataOnly: false,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_FETCH_TEXT,
    },
  });
}


export async function utilitiesLocations(
  context: RequestContext,
  options: RestOptions.UtilitiesLocations,
): Promise<RestResponsesRaw.UtilitiesLocations> {
  const query = {
    limit: options.limit,
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.UTILITIES_LOCATIONS,
    },
  });
}


export async function utilitiesMediascript(
  context: RequestContext,
  options: RestOptions.UtilitiesMediascript,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    code: options.code,
    max_file_size: maxFileSize,
    max_file_size_strict: options.maxFileSizeStrict,
    ml_diffusion_model: options.mlDiffusionModel,
    safe: options.safe,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_MEDIASCRIPT,
    },
  });
}


export async function utilitiesMLEdit(
  context: RequestContext,
  options: RestOptions.UtilitiesMLEdit,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    expand: options.expand,
    do_not_error: options.doNotError,
    max_file_size: maxFileSize,
    model: options.model,
    query: options.query,
    safe: true,
    seed: options.seed,
    steps: options.steps,
    strength: options.strength,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    urls: options.urls,
  };
  const response = await request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_ML_EDIT,
    },
  });
  return response;
}


export async function utilitiesMLImagine(
  context: RequestContext,
  options: RestOptions.UtilitiesMLImagine,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  // a body instead of a query, a long prompt url encoded can be over nginx's uri limit (414)
  const body = {
    do_not_error: options.doNotError,
    max_file_size: maxFileSize,
    model: options.model,
    query: options.query,
    safe: true,
    seed: options.seed,
    steps: options.steps,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
  };
  const response = await request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_ML_IMAGINE,
    },
  });
  return response;
}


export async function utilitiesMLInterrogate(
  context: RequestContext,
  options: RestOptions.UtilitiesMLInterrogate,
): Promise<RestResponsesRaw.UtilitiesMLInterrogate> {
  const query = {
    model: options.model,
    url: options.url,
  };
  return request(context, {
    file: options.file,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_ML_INTERROGATE,
    },
  });
}


export async function utilitiesMLMashup(
  context: RequestContext,
  options: RestOptions.UtilitiesMLMashup,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    do_not_error: options.doNotError,
    model: options.model,
    max_file_size: maxFileSize,
    safe: true,
    seed: options.seed,
    steps: options.steps,
    strength: options.strength,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    urls: options.urls,
  };
  const response = await request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_ML_MASHUP,
    },
  });
  return response;
}


export async function utilitiesMLPixelart(
  context: RequestContext,
  options: RestOptions.UtilitiesMLPixelart,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    index: options.index,
    max_file_size: maxFileSize,
    query: options.query,
    safe: true,
    seed: options.seed,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.UTILITIES_ML_PIXELART,
    },
  });
}


export async function utilitiesMLTone(
  context: RequestContext,
  options: RestOptions.UtilitiesMLTone,
): Promise<RestResponsesRaw.UtilitiesMLTone> {
  const body = {
    text: options.text,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_ML_TONE,
    },
  });
}


export async function utilitiesProxyRequest(
  context: RequestContext,
  options: RestOptions.UtilitiesProxyRequest,
): Promise<RestResponsesRaw.UtilitiesProxyRequest> {
  const body = {
    data: options.data,
    data_json: options.dataJSON,
    headers: options.headers,
    method: options.method,
    query: options.query,
    url: options.url,
  };
  return request(context, {
    body,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_PROXY_REQUEST,
    },
  });
}


export async function utilitiesQrCreate(
  context: RequestContext,
  options: RestOptions.UtilitiesQrCreate,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    margin: options.margin,
    max_file_size: maxFileSize,
    query: options.query,
    size: options.size,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.UTILITIES_QR_CREATE,
    },
  });
}


export async function utilitiesQrScan(
  context: RequestContext,
  options: RestOptions.UtilitiesQrScan,
): Promise<RestResponsesRaw.UtilitiesQrScan> {
  const query = {
    url: options.url,
  };
  const response = await request(context, {
    dataOnly: false,
    query,
    route: {
      method: HTTPMethods.POST,
      path: Api.UTILITIES_QR_SCAN,
    },
  });
  return {
    ...(await response.json()),
    url: response.headers.get('x-unfurled-url'),
  };
}


export async function utilitiesScreenshot(
  context: RequestContext,
  options: RestOptions.UtilitiesScreenshot,
): Promise<RestResponsesRaw.FileResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const query = {
    browser: options.browser,
    // the api defaults to dark mode, so `-lightmode` did nothing without this
    darkmode: options.darkmode,
    height: options.height,
    max_file_size: maxFileSize,
    safe: options.safe,
    timeout: options.timeout,
    upload: options.upload,
    upload_expires_in: options.uploadExpiresIn,
    upload_temporary: options.uploadTemporary,
    url: options.url,
    wait: options.wait,
    width: options.width,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.UTILITIES_SCREENSHOT,
    },
  });
}


export async function utilitiesUnicode(
  context: RequestContext,
  options: RestOptions.UtilitiesUnicode,
): Promise<RestResponsesRaw.UtilitiesUnicode> {
  const query = {
    limit: options.limit,
    query: options.query,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.UTILITIES_UNICODE,
    },
  });
}


export async function utilitiesWeather(
  context: RequestContext,
  options: RestOptions.UtilitiesWeather,
): Promise<RestResponsesRaw.UtilitiesWeather> {
  const query = {
    query: options.query,
    units: options.units,
  };
  return request(context, {
    query,
    route: {
      method: HTTPMethods.GET,
      path: Api.UTILITIES_WEATHER,
    },
  });
}


export async function voiceCloneAdd(
  context: RequestContext,
  voiceId: string,
  options: RestOptions.VoiceCloneAdd,
): Promise<RestResponsesRaw.VoiceCloneAdd> {
  const body = {
    url: options.url,
  };
  const params = {voiceId};
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.VOICE_ADD,
      params,
    },
  });
}


export async function voiceCloneEdit(
  context: RequestContext,
  voiceId: string,
  options: RestOptions.VoiceCloneEdit,
): Promise<RestResponsesRaw.VoiceCloneEdit> {
  const body = {
    name: options.name,
  };
  const params = {voiceId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.PATCH,
      path: Api.VOICE,
      params,
    },
  });
}


export async function voiceCloneTransfer(
  context: RequestContext,
  voiceId: string,
  options: RestOptions.VoiceCloneTransfer,
): Promise<RestResponsesRaw.VoiceCloneTransfer> {
  const body = {
    platform_type: options.platformType,
  };
  const params = {voiceId};
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.VOICE_TRANSFER,
      params,
    },
  });
}


export async function mediaACreateNoise(
  context: RequestContext,
  options: RestOptions.MediaACreateNoise,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    amplitude: options.amplitude,
    color: options.color,
    duration: options.duration,
    max_file_size: maxFileSize,
    safe: options.safe,
    sample_rate: options.sampleRate,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_A_CREATE_NOISE,
    },
  });
}

export async function mediaAIVManipulationAudioNoise(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAudioNoise,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    amplitude: options.amplitude,
    color: options.color,
    max_file_size: maxFileSize,
    safe: options.safe,
    sample_rate: options.sampleRate,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_AUDIO_NOISE,
    },
  });
}

export async function mediaAIVManipulationRepeat(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationRepeat,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    amount: options.amount,
    duration: options.duration,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_MANIPULATION_REPEAT,
    },
  });
}

export async function mediaAIVToolsFFMPEG(
  context: RequestContext,
  options: RestOptions.MediaAIVToolsFFMPEG,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    options: options.options,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_AIV_TOOLS_FFMPEG,
    },
  });
}

export async function mediaICreateText(
  context: RequestContext,
  options: RestOptions.MediaICreateTextRender,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    align: options.align,
    background: options.background,
    color: options.color,
    font: options.font,
    markup: options.markup,
    max_file_size: maxFileSize,
    safe: options.safe,
    shadow: options.shadow,
    size: options.size,
    stroke: options.stroke,
    stroke_width: options.strokeWidth,
    text: options.text,
    width: options.width,
  };
  return request(context, {
    body,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_I_CREATE_TEXT,
    },
  });
}

export async function mediaIVManipulationBrightness(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationBrightness,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    percentage: options.percentage,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_BRIGHTNESS,
    },
  });
}

export async function mediaIVManipulationContrast(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationContrast,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    amount: options.amount,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CONTRAST,
    },
  });
}

export async function mediaIVManipulationContrastMultiply(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationContrastMultiply,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    multiplier: options.multiplier,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CONTRAST_MULTIPLY,
    },
  });
}

export async function mediaIVManipulationCropTransparency(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCropTransparency,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    safe: options.safe,
    urls: options.urls,
  };
  return request(context, {
    body,
    file: options.file,
    files: options.files,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_CROP_TRANSPARENCY,
    },
  });
}

export async function mediaIVManipulationOpacity(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOpacity,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    max_file_size: maxFileSize,
    percentage: options.percentage,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_OPACITY,
    },
  });
}

export async function mediaIVManipulationSetFrameDelay(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSetFrameDelay,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    delay: options.delay,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SET_FRAME_DELAY,
    },
  });
}

export async function mediaIVManipulationSetLoop(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSetLoop,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    amount: options.amount,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SET_LOOP,
    },
  });
}

export async function mediaIVManipulationSkew(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSkew,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    amount: options.amount,
    max_file_size: maxFileSize,
    safe: options.safe,
    url: options.url,
    vertical: options.vertical,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_SKEW,
    },
  });
}

export async function mediaIVManipulationTextDraw(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTextDraw,
): Promise<RestResponsesRaw.JobResponse> {
  const maxFileSize = getDefaultMaxFileSize(context, options);
  const body = {
    align: options.align,
    background: options.background,
    color: options.color,
    end: options.end,
    font: options.font,
    markup: options.markup,
    max_file_size: maxFileSize,
    safe: options.safe,
    shadow: options.shadow,
    size: options.size,
    start: options.start,
    stroke: options.stroke,
    stroke_width: options.strokeWidth,
    text: options.text,
    url: options.url,
    width: options.width,
    x: options.x,
    y: options.y,
  };
  return request(context, {
    body,
    file: options.file,
    route: {
      method: HTTPMethods.POST,
      path: Api.MEDIA_IV_MANIPULATION_TEXT_DRAW,
    },
  });
}
