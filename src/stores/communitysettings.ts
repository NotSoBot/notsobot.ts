import { ClusterClient, Command, Interaction, ShardClient } from 'detritus-client';
import { ClientEvents, DiscordAbortCodes } from 'detritus-client/lib/constants';
import { BaseCollection, EventSubscription, Timers } from 'detritus-utils';

import { Store } from './store';

import {
  RequestContext,
  fetchPlatformDiscordCommunity,
  putPlatformDiscordCommunity,
  sweepGuild,
} from '../api';
import { fetchCommunity } from '../api/raw';
import { CommunitySettings } from '../api/structures/communitysettings';
import { RestOptions } from '../api/types';
import { BAN_CLEAN_DEFAULT, GuildModerationDmFlags, GuildRuleTargetTypes, RedisChannels } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { log } from '../log';
import { FetchVersions } from '../utils/fetchversions';
import { RedisPayloads } from '../types';


// how long a fetch can take before the command goes on without it
export const FETCH_TIMEOUT = 5 * 1000;
// a failed fetch isn't retried for this long
export const FAILED_FETCH_RETRY_AFTER = 30 * 1000;
// Retry transient failures on lookups. A sync PUT already does a full settings read on the server.
export const FETCH_ATTEMPTS = 2;
export const FETCH_RETRY_DELAY = 1000;
// how long the last copy is kept around after it expires
export const LAST_KNOWN_EXPIRE = 12 * 60 * 60 * 1000;
// prune interval for deleted channels/roles
export const PRUNE_INTERVAL = 2 * 60 * 60 * 1000;
// max channels per sweep request
export const MAX_SWEEP_CHANNELS_PER_REQUEST = 100;

export type CommunitySettingsPromiseItem = {promise: Promise<CommunitySettings | null>, timeout: Timers.Timeout};

export interface CommunityTarget {
  kind: 'context' | 'guild',
  ownerDiscordId: null | string,
  serverId: string,
}

export function getDiscordCommunityTarget(context: {
  channel?: {id?: string, isDmGroup?: boolean, ownerId?: string | null} | null,
  channelId?: string | null,
  guild?: {ownerId?: string | null} | null,
  guildId?: string | null,
}): CommunityTarget | null {
  if (context.guildId) {
    return {
      kind: 'guild',
      ownerDiscordId: (context.guild && context.guild.ownerId) ? context.guild.ownerId : null,
      serverId: context.guildId,
    };
  }
  if (context.channel && (context.channel.isDmGroup || context.channel.ownerId) && (context.channel.id || context.channelId)) {
    return {
      kind: 'context',
      ownerDiscordId: context.channel.ownerId || null,
      serverId: (context.channel.id || context.channelId)!,
    };
  }
  return null;
}

function buildDiscordCommunityPayload(
  context: RequestContext,
  discordServerId: string,
  kindHint?: 'context' | 'guild',
): {body: RestOptions.PutPlatformDiscordCommunity, fingerprint: string, hasEntity: boolean, kind: 'context' | 'guild'} {
  const client = context.client as any;
  const ctx = context as any;
  const guild = client?.guilds?.get?.(discordServerId) || (ctx.guildPartial && ctx.guildPartial.id === discordServerId ? ctx.guildPartial : undefined);
  const channel = (!guild && (client?.channels?.get?.(discordServerId) || (ctx.channel && ctx.channel.id === discordServerId ? ctx.channel : undefined))) || undefined;

  if (guild) {
    const icon = guild.icon ?? null;
    const name = guild.name ?? '';
    const memberCount = (typeof(guild.memberCount) === 'number') ? guild.memberCount : undefined;
    const ownerId = (guild.ownerId) ? guild.ownerId : undefined;
    const features = (guild.features && typeof(guild.features.toArray) === 'function')
      ? guild.features.toArray()
      : (Array.isArray(guild.features) ? guild.features : undefined);
    const body: RestOptions.PutPlatformDiscordCommunity = {
      features,
      icon,
      kind: 'guild',
      memberCount,
      name,
      ownerId,
    };
    // The platform resolver stores the name, icon and kind. A member joining used
    // to trigger another PUT and a reload of every rule, logger and prefix.
    const fingerprint = JSON.stringify(['guild', name, icon]);
    return {body, fingerprint, hasEntity: true, kind: 'guild'};
  }

  if (channel && (channel.isDmGroup || channel.ownerId)) {
    const icon = channel.icon ?? null;
    const name = channel.name ?? undefined;
    const ownerId = channel.ownerId || undefined;
    const body: RestOptions.PutPlatformDiscordCommunity = {
      icon,
      kind: 'context',
      name,
      ownerId,
    };
    const fingerprint = ['context', name || '', icon || '', ownerId].join('|');
    return {body, fingerprint, hasEntity: true, kind: 'context'};
  }

  return {
    body: {kind: kindHint || 'guild'},
    fingerprint: '',
    hasEntity: false,
    kind: kindHint || 'guild',
  };
}


// Stores Community Settings keyed by NotSoBot `Community.id`, with secondary index `discordServerId -> communityId`
class CommunitySettingsStore extends Store<string, CommunitySettings> {
  discordServerIds = new BaseCollection<string, string>({expire: LAST_KNOWN_EXPIRE});
  lastSynced = new Map<string, string>();
  failedFetches = new BaseCollection<string, number>({expire: FAILED_FETCH_RETRY_AFTER});
  lastKnown = new BaseCollection<string, CommunitySettings>({expire: LAST_KNOWN_EXPIRE});
  pruned = new BaseCollection<string, number>({expire: PRUNE_INTERVAL});
  fetches = new FetchVersions<string>();
  promisesByDiscordId = new Map<string, CommunitySettingsPromiseItem>();
  promisesById = new Map<string, CommunitySettingsPromiseItem>();

  constructor() {
    // 2 hours
    super({expire: 2 * 60 * 60 * 1000});
  }

  delete(communityId: string): boolean {
    const existing = this.cache.get(communityId);
    const discordServerId = existing?.discordGuildId;
    if (discordServerId && this.discordServerIds.get(discordServerId) === communityId) {
      if (!this.lastKnown.has(communityId)) {
        this.discordServerIds.delete(discordServerId);
      }
      this.lastSynced.delete(discordServerId);
    }
    this.fetches.bump(communityId);
    return super.delete(communityId);
  }

  clear(): void {
    this.discordServerIds.clear();
    this.lastSynced.clear();
    super.clear();
  }

  getDiscordCommunityTarget(context: Parameters<typeof getDiscordCommunityTarget>[0]): CommunityTarget | null {
    return getDiscordCommunityTarget(context);
  }

  // Only a personal DM has no community. A failed guild/group lookup must not select personal data.
  async resolveContextCommunity(context: RequestContext): Promise<CommunitySettings | null> {
    const target = getDiscordCommunityTarget(context);
    if (!target) return null;
    const community = await this.getOrFetch(context, target.serverId, {kind: target.kind});
    if (!community) throw new Error(`Unable to resolve community for ${target.serverId}`);
    return community;
  }

  hasById(communityId: string): boolean {
    return this.has(communityId);
  }

  getById(communityId: string): CommunitySettings | null {
    return this.get(communityId) || null;
  }

  hasByDiscordId(discordServerId: string): boolean {
    const communityId = this.discordServerIds.get(discordServerId);
    return !!communityId && this.has(communityId);
  }

  getByDiscordId(discordServerId: string): CommunitySettings | null {
    const communityId = this.discordServerIds.get(discordServerId);
    if (!communityId) {
      return null;
    }
    const settings = this.get(communityId) || null;
    if (!settings && !this.lastKnown.has(communityId)) {
      this.discordServerIds.delete(discordServerId);
      this.lastSynced.delete(discordServerId);
    }
    return settings;
  }

  private indexDiscordGuild(communityId: string, guildId: string | null): void {
    const previous = this.getForUpdateById(communityId)?.discordGuildId;
    if (previous && previous !== guildId && this.discordServerIds.get(previous) === communityId) {
      this.fetches.bump(`discord:${previous}`);
      this.discordServerIds.delete(previous);
      this.lastSynced.delete(previous);
      this.failedFetches.delete(previous);
    }
    if (guildId) {
      this.fetches.bump(`discord:${guildId}`);
      this.discordServerIds.set(guildId, communityId);
      this.failedFetches.delete(guildId);
    }
  }

  insert(payload: CommunitySettings): void {
    this.fetches.bump(payload.id);
    this.indexDiscordGuild(payload.id, payload.discordGuildId);
    this.set(payload.id, payload);
    this.lastKnown.set(payload.id, payload);
    this.failedFetches.delete(`community:${payload.id}`);
  }

  getForUpdateById(communityId: string): CommunitySettings | undefined {
    return this.cache.get(communityId) || this.lastKnown.cache.get(communityId);
  }

  getForUpdateByDiscordId(discordServerId: string): CommunitySettings | undefined {
    const communityId = this.discordServerIds.get(discordServerId);
    if (!communityId) {
      return undefined;
    }
    return this.getForUpdateById(communityId);
  }

  async getOrFetch(
    context: RequestContext,
    discordServerId: string,
    options: {forceSync?: boolean, kind?: 'context' | 'guild', readOnly?: boolean} = {},
  ): Promise<CommunitySettings | null> {
    const promiseKey = `${discordServerId}:${options.readOnly ? 'ro' : 'rw'}`;
    const pending = this.promisesByDiscordId.get(promiseKey);
    if (pending) {
      return pending.timeout.hasStarted ? pending.promise : (this.getForUpdateByDiscordId(discordServerId) || null);
    }

    const { body, fingerprint, hasEntity, kind } = buildDiscordCommunityPayload(context, discordServerId, options.kind);
    const cached = this.getByDiscordId(discordServerId);
    if (cached) {
      if (options.readOnly) {
        return cached;
      }
      if (!options.forceSync && (!hasEntity || this.lastSynced.get(discordServerId) === fingerprint)) {
        return cached;
      }
    }

    if (this.failedFetches.has(discordServerId)) {
      const communityId = this.discordServerIds.get(discordServerId);
      return (communityId) ? (this.lastKnown.get(communityId) || null) : null;
    }

    return this.fetchByDiscordId(context, discordServerId, body, fingerprint, hasEntity, kind, options);
  }

  async getOrFetchById(context: RequestContext, communityId: string): Promise<CommunitySettings | null> {
    const cached = this.getById(communityId);
    if (cached) {
      return cached;
    }
    const pending = this.promisesById.get(communityId);
    if (pending) {
      return pending.timeout.hasStarted ? pending.promise : (this.lastKnown.get(communityId) || null);
    }
    if (this.failedFetches.has(`community:${communityId}`)) {
      return this.lastKnown.get(communityId) || null;
    }

    const timeout = new Timers.Timeout();
    let item: CommunitySettingsPromiseItem;
    const promise = new Promise<CommunitySettings | null>(async (resolve) => {
      timeout.start(FETCH_TIMEOUT, () => {
        resolve(this.lastKnown.get(communityId) || null);
      });

      const version = this.fetches.start(communityId);
      try {
        const settings = new CommunitySettings(await fetchCommunity(context, communityId));
        if (this.fetches.end(communityId, version)) {
          this.insert(settings);
          resolve(settings);
        } else {
          resolve(this.getForUpdateById(communityId) || null);
        }
      } catch(error: any) {
        this.fetches.end(communityId, version);
        const statusCode = error?.response?.statusCode ?? error?.status ?? null;
        if (statusCode !== 404 && !this.has(communityId)) {
          this.failedFetches.set(`community:${communityId}`, Date.now());
        }
        resolve((statusCode === 404) ? null : (this.lastKnown.get(communityId) || null));
      } finally {
        timeout.stop();
        if (this.promisesById.get(communityId) === item) {
          this.promisesById.delete(communityId);
        }
      }
    });
    item = {promise, timeout};
    this.promisesById.set(communityId, item);
    return promise;
  }

  // seconds of messages a ban deletes when the moderator doesn't pick
  async getBanClean(context: RequestContext, discordGuildId: string): Promise<number> {
    const settings = await this.getOrFetch(context, discordGuildId);
    return (settings) ? settings.banClean : BAN_CLEAN_DEFAULT;
  }

  // if members get this kind of moderation dm
  async canModerationDm(context: RequestContext, discordGuildId: string, flag: GuildModerationDmFlags): Promise<boolean> {
    const settings = await this.getOrFetch(context, discordGuildId);
    return !settings || (settings.moderationDmDisabled & flag) !== flag;
  }

  private fetchByDiscordId(
    context: RequestContext,
    discordServerId: string,
    body: RestOptions.PutPlatformDiscordCommunity,
    fingerprint: string,
    hasEntity: boolean,
    kind: 'context' | 'guild',
    options: {readOnly?: boolean},
  ): Promise<CommunitySettings | null> {
    const promiseKey = `${discordServerId}:${options.readOnly ? 'ro' : 'rw'}`;
    const timeout = new Timers.Timeout();
    const onFailed = () => {
      this.failedFetches.set(discordServerId, Date.now());
      const communityId = this.discordServerIds.get(discordServerId);
      return (communityId) ? (this.lastKnown.get(communityId) || null) : null;
    };

    let item: CommunitySettingsPromiseItem;
    const promise = new Promise<CommunitySettings | null>(async (resolve) => {
      timeout.start(FETCH_TIMEOUT, () => {
        // Release waiting commands. Keep sharing the pending request until it settles.
        resolve(onFailed());
      });

      const versionKey = `discord:${discordServerId}`;
      const version = this.fetches.start(versionKey);
      try {
        const settings = await this.request(context, discordServerId, body, hasEntity, options.readOnly);
        if (!settings) {
          this.fetches.end(versionKey, version);
          resolve(null);
          return;
        }
        if (!this.fetches.end(versionKey, version)) {
          resolve(this.getForUpdateByDiscordId(discordServerId) || null);
          return;
        }
        this.insert(settings);
        if (!options.readOnly && hasEntity) {
          this.lastSynced.set(discordServerId, fingerprint);
        }
        resolve(settings);
        if (kind === 'guild' && !options.readOnly) {
          this.prune(context, settings).catch((error) => {
            log.error(`Pruning settings failed for ${discordServerId}`, error);
          });
        }
      } catch {
        this.fetches.end(versionKey, version);
        resolve(onFailed());
      } finally {
        timeout.stop();
        if (this.promisesByDiscordId.get(promiseKey) === item) {
          this.promisesByDiscordId.delete(promiseKey);
        }
      }
    });

    item = {promise, timeout};
    this.promisesByDiscordId.set(promiseKey, item);
    return promise;
  }

  private async request(
    context: RequestContext,
    discordServerId: string,
    body: RestOptions.PutPlatformDiscordCommunity,
    hasEntity: boolean,
    readOnly?: boolean,
  ): Promise<CommunitySettings | null> {
    const lookup = readOnly || !hasEntity;
    const deadline = Date.now() + FETCH_TIMEOUT;
    for (let attempt = 1; ; attempt++) {
      try {
        if (lookup) {
          return new CommunitySettings(await fetchPlatformDiscordCommunity(context, discordServerId));
        }
        return new CommunitySettings(await putPlatformDiscordCommunity(context, discordServerId, body));
      } catch(error: any) {
        const statusCode = error?.response?.statusCode ?? error?.status ?? null;
        if (readOnly && statusCode === 404) {
          return null;
        }
        const retryable = statusCode === null || 500 <= statusCode;
        if (!lookup || !retryable || FETCH_ATTEMPTS <= attempt || deadline <= Date.now() + FETCH_RETRY_DELAY) {
          throw error;
        }
        await Timers.sleep(FETCH_RETRY_DELAY);
        if (deadline <= Date.now()) throw error;
      }
    }
  }

  async prune(context: RequestContext, settings: CommunitySettings): Promise<void> {
    const guildId = settings.discordGuildId;
    if (!guildId) {
      return;
    }
    const client = context.client as any;
    const guild = client?.guilds?.get?.(guildId);
    if (!guild || guild.unavailable || !guild.channels.size || !guild.roles.size || this.pruned.has(guildId)) {
      return;
    }
    this.pruned.set(guildId, Date.now());

    const autoRules = settings.warningsAuto || [];
    const channelIds = new Set<string>();
    const roleIds = new Set<string>();
    for (let rule of settings.rules.toArray()) {
      switch (rule.targetType) {
        case GuildRuleTargetTypes.CHANNEL: channelIds.add(rule.targetId); break;
        case GuildRuleTargetTypes.ROLE: roleIds.add(rule.targetId); break;
      }
    }
    for (let logger of settings.loggers.toArray()) {
      channelIds.add(logger.channelId);
    }
    for (let rule of autoRules) {
      if (rule.channel_id) {
        channelIds.add(rule.channel_id);
      }
      for (let roleId of (rule.exempt) ? rule.exempt.role_ids : []) {
        roleIds.add(roleId);
      }
    }
    for (let roleId of (settings.warningsAutoExempt) ? settings.warningsAutoExempt.role_ids : []) {
      roleIds.add(roleId);
    }
    if (settings.musicDjRoleId) {
      roleIds.add(settings.musicDjRoleId);
    }

    const deletedRoleIds = Array.from(roleIds).filter((roleId) => !guild.roles.has(roleId));
    const deletedChannelIds: Array<string> = [];
    for (let channelId of channelIds) {
      if (guild.channels.has(channelId) || client?.channels?.has?.(channelId)) {
        continue;
      }
      try {
        await client.rest.fetchChannel(channelId);
      } catch(error: any) {
        if (error && error.code === DiscordAbortCodes.UNKNOWN_CHANNEL) {
          deletedChannelIds.push(channelId);
        }
      }
    }

    for (let i = 0; i < Math.max(deletedChannelIds.length, deletedRoleIds.length); i += MAX_SWEEP_CHANNELS_PER_REQUEST) {
      await sweepGuild(context, guildId, {
        channelIds: deletedChannelIds.slice(i, i + MAX_SWEEP_CHANNELS_PER_REQUEST),
        roleIds: deletedRoleIds.slice(i, i + MAX_SWEEP_CHANNELS_PER_REQUEST),
      });
    }
  }

  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer) {
    const subscriptions: Array<EventSubscription> = [];
    {
      const subscription = cluster.subscribe(ClientEvents.GUILD_DELETE, (event) => {
        if (event.isUnavailable) {
          return;
        }
        const { guildId } = event;
        this.fetches.bump(`discord:${guildId}`);
        this.failedFetches.delete(guildId);
        const communityId = this.discordServerIds.get(guildId);
        if (communityId) {
          this.fetches.bump(communityId);
          this.lastKnown.delete(communityId);
          this.discordServerIds.delete(guildId);
          this.lastSynced.delete(guildId);
          this.delete(communityId);
          this.failedFetches.delete(`community:${communityId}`);
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = cluster.subscribe(ClientEvents.WEBHOOKS_UPDATE, async (event) => {
        const { channelId, guildId, shard } = event;
        const settings = this.getByDiscordId(guildId);
        if (settings) {
          const channel = shard.channels.get(channelId);
          const loggers = settings.loggers.filter((logger) => logger.channelId === channelId);
          if (loggers.length && channel && channel.canManageWebhooks) {
            try {
              const webhooks = await shard.rest.fetchChannelWebhooks(channelId);
              for (let logger of loggers) {
                if (logger.webhookId && !webhooks.has(logger.webhookId)) {
                  settings.loggers.delete(logger.key);
                  await logger.delete(shard);
                }
              }
            } catch {
              // ignore permission errors on webhook sweep
            }
          }
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.COMMUNITY_FEATURES_UPDATE, (payload: RedisPayloads.CommunityFeaturesUpdate) => {
        const communityId = payload.community_id || payload.id;
        this.fetches.bump(communityId);
        if (payload.discord_guild_id) {
          this.fetches.bump(`discord:${payload.discord_guild_id}`);
        }
        const settings = this.getForUpdateById(communityId);
        if (settings) {
          settings.merge({features: payload.features});
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.COMMUNITY_SETTINGS_UPDATE, (payload: RedisPayloads.CommunitySettingsUpdate) => {
        this.fetches.bump(payload.id);
        if (payload.discord_guild_id !== undefined) {
          this.indexDiscordGuild(payload.id, payload.discord_guild_id);
        }
        const settings = this.getForUpdateById(payload.id);
        if (settings) {
          settings.merge(payload);
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.DISCORD_GUILD_SETTINGS_UPDATE, (payload: RedisPayloads.DiscordGuildSettingsUpdate) => {
        const communityId = payload.community_id;
        this.fetches.bump(communityId);
        this.indexDiscordGuild(communityId, payload.guild_id);
        const settings = this.getForUpdateById(communityId);
        if (settings) {
          settings.mergeDiscordGuild(payload);
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.GUILD_LOGGER_UPDATE, (payload: RedisPayloads.GuildLoggerUpdate) => {
        this.fetches.bump(`discord:${payload.id}`);
        if (payload.community_id) this.fetches.bump(payload.community_id);
        const settings = this.getForUpdateByDiscordId(payload.id);
        if (settings && (!payload.community_id || settings.id === payload.community_id)) {
          this.fetches.bump(settings.id);
          settings.merge({discord: {loggers: payload.loggers}});
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.GUILD_PREFIX_UPDATE, (payload: RedisPayloads.GuildPrefixUpdate) => {
        this.fetches.bump(`discord:${payload.id}`);
        if (payload.community_id) this.fetches.bump(payload.community_id);
        const settings = this.getForUpdateByDiscordId(payload.id);
        if (settings && (!payload.community_id || settings.id === payload.community_id)) {
          this.fetches.bump(settings.id);
          settings.merge({discord: {prefixes: payload.prefixes}});
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.GUILD_RULES_UPDATE, (payload: RedisPayloads.GuildRulesUpdate) => {
        this.fetches.bump(`discord:${payload.id}`);
        if (payload.community_id) this.fetches.bump(payload.community_id);
        const settings = this.getForUpdateByDiscordId(payload.id);
        if (settings && (!payload.community_id || settings.id === payload.community_id)) {
          this.fetches.bump(settings.id);
          settings.merge({discord: {rules: payload.rules}});
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(ApiEventsSpewerEvents.RESYNC, () => {
        this.fetches.bumpAll();
        this.clear();
        this.failedFetches.clear();
      });
      subscriptions.push(subscription);
    }
    return subscriptions;
  }
}

export default new CommunitySettingsStore();
