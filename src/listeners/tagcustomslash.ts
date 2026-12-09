import { ClusterClient, Collections, Command, Interaction, ShardClient, Structures } from 'detritus-client';
import { ClientEvents } from 'detritus-client/lib/constants';
import { guildIdToShardId } from 'detritus-client/lib/utils';
import { EventSubscription, Timers } from 'detritus-utils';

import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { RestResponsesRaw } from '../api/types';
import { GuildFeatures, RedisChannels } from '../constants';
import { log } from '../log';
import CommunitySettingsStore from '../stores/communitysettings';
import PremiumServersStore from '../stores/premiumservers';
import TagCustomCommandStore from '../stores/tagcustomcommands';
import { RedisPayloads } from '../types';
import { isSnowflake } from '../utils';
import {
  DesiredGuildTagSlashCommand,
  MAX_GUILD_TAG_SLASH_COMMANDS,
  diffGuildTagSlashCommands,
  getLocalGuildSlashInfo,
  getReservedGlobalSlashNames,
  planDesiredGuildTagSlashCommands,
  toCreateGuildCommandPayload,
  toKeepGuildCommandPayload,
} from '../utils/tagslashcommands';

import { Listener } from './listener';


const SYNC_ADDED_WAIT_TIMEOUT = 2500;
const SYNC_NOT_READY_RETRY_DELAY = 5000;
const BACKFILL_PACE_DELAY = 2000;
const BACKFILL_RETRY_DELAY = 3000;
const MISSING_ACCESS_EXPIRE = 10 * 60 * 1000;
const SYNCED_CACHE_EXPIRE = 6 * 60 * 60 * 1000;

export interface SyncedGuildSlashCommand {
  description: string,
  id: string,
  name: string,
  nsfw: boolean,
  rootName: string,
}

export interface SyncGuildOptions {
  forceAllowRetry?: boolean,
  forceRemoteCheck?: boolean,
  isBackfill?: boolean,
}

export type GuildSlashSyncStatus = 'error' | 'limit_reached' | 'missing_access' | 'not_owner' | 'not_ready' | 'ok';

export interface GuildSlashSyncResult {
  commandsByTagId: Map<string, SyncedGuildSlashCommand>,
  status: GuildSlashSyncStatus,
}


function mergeSyncOptions(a?: SyncGuildOptions, b?: SyncGuildOptions): SyncGuildOptions {
  return {
    forceAllowRetry: Boolean(a?.forceAllowRetry || b?.forceAllowRetry),
    forceRemoteCheck: Boolean(a?.forceRemoteCheck || b?.forceRemoteCheck),
    isBackfill: Boolean(a?.isBackfill && (!b || b.isBackfill)),
  };
}


function matchesCachedSync(
  desired: ReadonlyArray<DesiredGuildTagSlashCommand>,
  cached: ReadonlyMap<string, SyncedGuildSlashCommand>,
): boolean {
  let totalLeaves = 0;
  for (const item of desired) {
    totalLeaves += item.leaves.length;
  }
  if (totalLeaves !== cached.size) {
    return false;
  }
  for (const item of desired) {
    for (const leaf of item.leaves) {
      const entry = cached.get(leaf.tag.id);
      if (
        !entry ||
        entry.name !== leaf.fullName ||
        entry.rootName !== item.name ||
        entry.description !== leaf.description ||
        entry.nsfw !== leaf.nsfw
      ) {
        return false;
      }
    }
  }
  return true;
}


function recordSyncedCommand(
  commandsByTagId: Map<string, SyncedGuildSlashCommand>,
  item: DesiredGuildTagSlashCommand,
  commandId: string,
): void {
  for (const leaf of item.leaves) {
    commandsByTagId.set(leaf.tag.id, {
      description: leaf.description,
      id: commandId,
      name: leaf.fullName,
      nsfw: leaf.nsfw,
      rootName: item.name,
    });
  }
}


function extractDiscordErrorCode(error: any): number | undefined {
  const code = error?.raw?.code ?? error?.code;
  return (typeof code === 'number') ? code : undefined;
}


function extractHttpStatus(error: any): number | undefined {
  const status = error?.response?.statusCode ?? error?.statusCode;
  return (typeof status === 'number') ? status : undefined;
}


class TagCustomSlashListener extends Listener {
  pendingTimers = new Map<string, Timers.Timeout>();
  pendingOptions = new Map<string, SyncGuildOptions>();
  inFlight = new Map<string, Promise<GuildSlashSyncResult>>();
  rerunOptions = new Map<string, SyncGuildOptions>();
  syncedByGuild = new Collections.BaseCollection<string, Map<string, SyncedGuildSlashCommand>>({expire: SYNCED_CACHE_EXPIRE});
  missingAccessGuilds = new Collections.BaseCollection<string, number>({expire: MISSING_ACCESS_EXPIRE});
  backfillQueue: Array<string> = [];
  backfilledGuilds = new Set<string>();
  backfillTimer = new Timers.Timeout();
  backfillRunning = false;

  getOwningShard(cluster: ClusterClient | ShardClient, guildId: string): ShardClient | null {
    if (!isSnowflake(guildId)) {
      return null;
    }
    if (cluster instanceof ShardClient) {
      return (guildIdToShardId(guildId, cluster.shardCount) === cluster.shardId) ? cluster : null;
    }
    const shardId = guildIdToShardId(guildId, cluster.shardCount);
    return cluster.shards.get(shardId) || null;
  }

  isKnownGuildOnCluster(cluster: ClusterClient, serverId: string): boolean {
    const shard = this.getOwningShard(cluster, serverId);
    if (!shard) {
      return false;
    }
    return shard.guilds.has(serverId) || CommunitySettingsStore.getForUpdateByDiscordId(serverId) !== undefined;
  }

  hasSyncedGuild(guildId: string): boolean {
    return this.syncedByGuild.has(guildId);
  }

  getSyncedCommand(guildId: string, tagId: string): SyncedGuildSlashCommand | null {
    const map = this.syncedByGuild.get(guildId);
    return (map && map.get(tagId)) || null;
  }

  maybeScheduleBackfill(cluster: ClusterClient, guildId: string): void {
    if (this.backfilledGuilds.has(guildId) || this.syncedByGuild.has(guildId)) {
      return;
    }
    const shard = this.getOwningShard(cluster, guildId);
    if (!shard || !shard.guilds.has(guildId)) {
      return;
    }
    this.scheduleSync(cluster, guildId, 1000, {isBackfill: true});
  }

  scheduleSync(
    cluster: ClusterClient | ShardClient | null | undefined,
    guildId: string,
    delayMs: number = 1000,
    options: SyncGuildOptions = {},
  ): void {
    if (!cluster || !isSnowflake(guildId)) {
      return;
    }
    if (!this.getOwningShard(cluster, guildId)) {
      return;
    }

    const merged = mergeSyncOptions(this.pendingOptions.get(guildId), options);
    this.pendingOptions.set(guildId, merged);

    const existingTimer = this.pendingTimers.get(guildId);
    if (existingTimer) {
      existingTimer.stop();
    }

    const timeout = new Timers.Timeout();
    this.pendingTimers.set(guildId, timeout);
    timeout.start(Math.max(0, delayMs), () => {
      if (this.pendingTimers.get(guildId) === timeout) {
        this.pendingTimers.delete(guildId);
      }
      const runOptions = this.pendingOptions.get(guildId) || {};
      this.pendingOptions.delete(guildId);
      this.syncGuild(cluster, guildId, runOptions).catch((error) => {
        log.warn(`Scheduled guild tag slash sync failed for ${guildId}`, error);
      });
    });
  }

  async syncTagAdded(
    context: Command.Context | Interaction.InteractionContext,
    guildId: string,
    tag: RestResponsesRaw.Tag,
  ): Promise<SyncedGuildSlashCommand | null> {
    const existingTimer = this.pendingTimers.get(guildId);
    if (existingTimer) {
      existingTimer.stop();
      this.pendingTimers.delete(guildId);
    }
    this.pendingOptions.delete(guildId);

    const client = context.client.cluster || context.client;
    const forceAllowRetry = ('isFromGuildInstall' in context) ? context.isFromGuildInstall : true;
    const syncPromise = this.syncGuild(client, guildId, {forceAllowRetry}, context.client);

    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        syncPromise,
        new Promise<null>((resolve) => {
          timeout = setTimeout(() => resolve(null), SYNC_ADDED_WAIT_TIMEOUT);
        }),
      ]);
      if (!result) {
        return null;
      }
      return result.commandsByTagId.get(tag.id) || null;
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  }

  onTagRemoved(context: Command.Context | Interaction.InteractionContext, guildId: string): void {
    const client = context.client.cluster || context.client;
    this.scheduleSync(client, guildId, 0, {forceRemoteCheck: true});
  }

  async syncGuild(
    cluster: ClusterClient | ShardClient,
    guildId: string,
    options: SyncGuildOptions = {},
    shardOverride?: ShardClient,
  ): Promise<GuildSlashSyncResult> {
    const existing = this.inFlight.get(guildId);
    if (existing) {
      const merged = mergeSyncOptions(this.rerunOptions.get(guildId), options);
      this.rerunOptions.set(guildId, merged);
      await existing;
      const followUp = this.inFlight.get(guildId);
      if (followUp) {
        return followUp;
      }
      if (this.rerunOptions.has(guildId)) {
        const nextOptions = this.rerunOptions.get(guildId)!;
        this.rerunOptions.delete(guildId);
        return this.syncGuild(cluster, guildId, nextOptions, shardOverride);
      }
      return {
        commandsByTagId: this.syncedByGuild.get(guildId) || new Map(),
        status: 'ok',
      };
    }

    const run = (async (): Promise<GuildSlashSyncResult> => {
      let currentOptions = options;
      let lastResult: GuildSlashSyncResult = {commandsByTagId: new Map(), status: 'ok'};
      while (true) {
        lastResult = await this.executeGuildSync(cluster, guildId, currentOptions, shardOverride);
        const queued = this.rerunOptions.get(guildId);
        if (!queued) {
          break;
        }
        this.rerunOptions.delete(guildId);
        currentOptions = queued;
      }
      return lastResult;
    })();

    this.inFlight.set(guildId, run);
    try {
      return await run;
    } finally {
      if (this.inFlight.get(guildId) === run) {
        this.inFlight.delete(guildId);
      }
    }
  }

  private async executeGuildSync(
    cluster: ClusterClient | ShardClient,
    guildId: string,
    options: SyncGuildOptions,
    shardOverride?: ShardClient,
  ): Promise<GuildSlashSyncResult> {
    const interactionClient = cluster.interactionCommandClient;
    if (!cluster.ran || !cluster.applicationId || !interactionClient || !interactionClient.ran) {
      this.scheduleSync(cluster, guildId, SYNC_NOT_READY_RETRY_DELAY, options);
      return {commandsByTagId: new Map(), status: 'not_ready'};
    }

    if (options.forceAllowRetry) {
      this.missingAccessGuilds.delete(guildId);
    } else if (this.missingAccessGuilds.has(guildId)) {
      return {commandsByTagId: new Map(), status: 'missing_access'};
    }

    const shard = shardOverride || this.getOwningShard(cluster, guildId);
    if (!shard) {
      return {commandsByTagId: new Map(), status: 'not_owner'};
    }

    const tags = await TagCustomCommandStore.maybeGetOrFetchGuildCommands({client: shard} as any, guildId);
    const reservedNames = getReservedGlobalSlashNames(interactionClient);
    const localGuild = getLocalGuildSlashInfo(interactionClient, guildId);
    const desired = (tags)
      ? planDesiredGuildTagSlashCommands(tags.values(), {
          maxCommands: MAX_GUILD_TAG_SLASH_COMMANDS - localGuild.count,
          preservedGuildNames: localGuild.names,
          reservedNames,
        })
      : [];

    if (options.isBackfill && desired.length === 0) {
      const empty = new Map<string, SyncedGuildSlashCommand>();
      this.syncedByGuild.set(guildId, empty);
      this.backfilledGuilds.add(guildId);
      return {commandsByTagId: empty, status: 'ok'};
    }

    const cached = this.syncedByGuild.get(guildId);
    if (!options.forceRemoteCheck && cached && matchesCachedSync(desired, cached)) {
      this.backfilledGuilds.add(guildId);
      return {commandsByTagId: cached, status: 'ok'};
    }

    try {
      const applicationId = cluster.applicationId;
      const remote = await shard.rest.fetchApplicationGuildCommands(applicationId, guildId, {withLocalizations: true});
      const plan = diffGuildTagSlashCommands(desired, remote.values(), localGuild.names);

      const commandsByTagId = new Map<string, SyncedGuildSlashCommand>();
      for (const item of plan.unchanged) {
        recordSyncedCommand(commandsByTagId, item.desired, item.remote.id);
      }

      if (plan.changes === 1) {
        if (plan.create.length) {
          const item = plan.create[0];
          const created = await shard.rest.createApplicationGuildCommand(
            applicationId,
            guildId,
            toCreateGuildCommandPayload(item),
          );
          recordSyncedCommand(commandsByTagId, item, created.id);
        } else if (plan.edit.length) {
          const { desired: item, remote: remoteCmd } = plan.edit[0];
          const edited = await shard.rest.editApplicationGuildCommand(
            applicationId,
            guildId,
            remoteCmd.id,
            toCreateGuildCommandPayload(item),
          );
          recordSyncedCommand(commandsByTagId, item, edited.id);
        } else if (plan.delete.length) {
          await shard.rest.deleteApplicationGuildCommand(applicationId, guildId, plan.delete[0].id);
        }
      } else if (1 < plan.changes) {
        const bulkPayload = [
          ...plan.unchanged.map((x) => toCreateGuildCommandPayload(x.desired, x.remote.id)),
          ...plan.edit.map((x) => toCreateGuildCommandPayload(x.desired, x.remote.id)),
          ...plan.create.map((x) => toCreateGuildCommandPayload(x)),
          ...plan.keep.map((x) => toKeepGuildCommandPayload(x)),
        ];
        const updated: Collections.BaseCollection<string, Structures.ApplicationCommand> =
          await shard.rest.bulkOverwriteApplicationGuildCommands(applicationId, guildId, bulkPayload);

        const desiredByName = new Map<string, DesiredGuildTagSlashCommand>();
        for (const item of desired) {
          desiredByName.set(item.name, item);
        }
        commandsByTagId.clear();
        for (const command of updated.values()) {
          const matched = desiredByName.get(command.name);
          if (matched) {
            recordSyncedCommand(commandsByTagId, matched, command.id);
          }
        }
      }

      this.syncedByGuild.set(guildId, commandsByTagId);
      this.backfilledGuilds.add(guildId);
      return {commandsByTagId, status: 'ok'};
    } catch (error) {
      const code = extractDiscordErrorCode(error);
      const statusCode = extractHttpStatus(error);
      if (code === 50001 || code === 10004 || statusCode === 403 || statusCode === 404) {
        this.missingAccessGuilds.set(guildId, Date.now());
        this.syncedByGuild.delete(guildId);
        return {commandsByTagId: new Map(), status: 'missing_access'};
      }
      if (code === 30032 || code === 30034) {
        log.warn(`Guild tag slash command limit reached for ${guildId} (code ${code})`);
        return {commandsByTagId: new Map(), status: 'limit_reached'};
      }
      log.warn(`Failed syncing guild tag slash commands for ${guildId}`, error);
      return {commandsByTagId: new Map(), status: 'error'};
    }
  }

  enqueueClusterBackfill(cluster: ClusterClient): void {
    this.backfillTimer.stop();
    if (!this.connected) {
      return;
    }

    const interactionClient = cluster.interactionCommandClient;
    if (!cluster.ran || !cluster.applicationId || !interactionClient || !interactionClient.ran) {
      this.backfillTimer.start(BACKFILL_RETRY_DELAY, () => this.enqueueClusterBackfill(cluster));
      return;
    }

    const firstShard = cluster.shards.first();
    if (!firstShard) {
      return;
    }

    (async () => {
      try {
        await PremiumServersStore.load({client: firstShard} as any);
      } catch (error) {

      }
      if (!this.connected) {
        return;
      }

      const candidates = new Set<string>();
      for (const serverId of PremiumServersStore.keys()) {
        const shard = this.getOwningShard(cluster, serverId);
        if (shard && shard.guilds.has(serverId)) {
          candidates.add(serverId);
        }
      }
      for (const [guildId, communityId] of CommunitySettingsStore.discordServerIds) {
        const settings = CommunitySettingsStore.getById(communityId);
        if (settings && settings.features.has(GuildFeatures.FREE_CUSTOM_COMMANDS)) {
          const shard = this.getOwningShard(cluster, guildId);
          if (shard && shard.guilds.has(guildId)) {
            candidates.add(guildId);
          }
        }
      }

      const queuedSet = new Set(this.backfillQueue);
      for (const guildId of candidates) {
        if (!this.backfilledGuilds.has(guildId) && !this.syncedByGuild.has(guildId) && !queuedSet.has(guildId)) {
          this.backfillQueue.push(guildId);
          queuedSet.add(guildId);
        }
      }

      this.scheduleNextBackfill(cluster);
    })().catch((error) => {
      log.warn('Failed preparing guild tag slash backfill', error);
    });
  }

  private scheduleNextBackfill(cluster: ClusterClient): void {
    if (!this.connected || this.backfillRunning || !this.backfillQueue.length) {
      return;
    }
    this.backfillTimer.start(BACKFILL_PACE_DELAY, () => {
      this.drainBackfillStep(cluster).catch((error) => {
        log.warn('Guild tag slash backfill step failed', error);
      });
    });
  }

  private async drainBackfillStep(cluster: ClusterClient): Promise<void> {
    if (!this.connected || this.backfillRunning) {
      return;
    }
    const guildId = this.backfillQueue.shift();
    if (!guildId) {
      return;
    }
    this.backfillRunning = true;
    try {
      await this.syncGuild(cluster, guildId, {isBackfill: true});
    } finally {
      this.backfillRunning = false;
    }
    if (this.connected && this.backfillQueue.length) {
      this.scheduleNextBackfill(cluster);
    }
  }

  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer): Array<EventSubscription> {
    const subscriptions: Array<EventSubscription> = [];

    {
      const subscription = apiEvents.subscribe(RedisChannels.TAG_UPDATE, (payload: RedisPayloads.TagUpdate) => {
        const guildId = payload.discord_guild_id || (payload.community_id && CommunitySettingsStore.getById(payload.community_id)?.discordGuildId) || null;
        if (!guildId || !this.getOwningShard(cluster, guildId)) {
          return;
        }
        if (payload.is_command) {
          this.scheduleSync(cluster, guildId, 1000);
        } else {
          const cached = this.syncedByGuild.get(guildId);
          if (!cached || cached.has(payload.id)) {
            this.scheduleSync(cluster, guildId, 1000, {forceRemoteCheck: true});
          }
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.TAG_DELETE, (payload: RedisPayloads.TagDelete) => {
        const guildId = payload.discord_guild_id || (payload.community_id && CommunitySettingsStore.getById(payload.community_id)?.discordGuildId) || null;
        if (guildId && payload.is_command && this.getOwningShard(cluster, guildId)) {
          this.scheduleSync(cluster, guildId, 500, {forceRemoteCheck: true});
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.TAG_DELETE_BULK, (payload: RedisPayloads.TagDeleteBulk) => {
        if (!payload.tag_ids.length) {
          return;
        }
        const guildId = payload.discord_guild_id || (payload.community_id && CommunitySettingsStore.getById(payload.community_id)?.discordGuildId) || null;
        if (guildId && this.isKnownGuildOnCluster(cluster, guildId) && this.getOwningShard(cluster, guildId)) {
          this.scheduleSync(cluster, guildId, 500, {forceRemoteCheck: true});
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.PREMIUM_COMMUNITIES_UPDATE, (payload: RedisPayloads.PremiumCommunitiesUpdate) => {
        const guildId = payload.discord_guild_id || CommunitySettingsStore.getById(payload.community_id)?.discordGuildId || null;
        if (guildId && this.isKnownGuildOnCluster(cluster, guildId)) {
          this.scheduleSync(cluster, guildId, 1000, {forceRemoteCheck: !payload.user_ids.length});
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.COMMUNITY_FEATURES_UPDATE, (payload: RedisPayloads.CommunityFeaturesUpdate) => {
        const guildId = payload.discord_guild_id || CommunitySettingsStore.getById(payload.community_id)?.discordGuildId || null;
        if (guildId && this.getOwningShard(cluster, guildId)) {
          this.scheduleSync(cluster, guildId, 1000, {
            forceRemoteCheck: !payload.features.includes(GuildFeatures.FREE_CUSTOM_COMMANDS),
          });
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.USER_UPDATE, (payload: RedisPayloads.UserUpdate) => {
        if (!payload.discord_id) {
          return;
        }
        for (const [serverId, userIds] of PremiumServersStore) {
          if (userIds.has(payload.discord_id) && this.isKnownGuildOnCluster(cluster, serverId)) {
            this.scheduleSync(cluster, serverId, 2000, {forceRemoteCheck: !payload.premium_type});
          }
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = cluster.subscribe(ClientEvents.GUILD_DELETE, ({guildId, isUnavailable}) => {
        if (!isUnavailable) {
          const timer = this.pendingTimers.get(guildId);
          if (timer) {
            timer.stop();
            this.pendingTimers.delete(guildId);
          }
          this.pendingOptions.delete(guildId);
          this.syncedByGuild.delete(guildId);
          this.missingAccessGuilds.delete(guildId);
          this.backfilledGuilds.delete(guildId);
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(ApiEventsSpewerEvents.RESYNC, () => {
        this.syncedByGuild.clear();
        this.backfilledGuilds.clear();
        this.enqueueClusterBackfill(cluster);
      });
      subscriptions.push(subscription);
    }

    this.enqueueClusterBackfill(cluster);
    return subscriptions;
  }

  stop(cluster: ClusterClient | ShardClient): void {
    this.backfillTimer.stop();
    this.backfillQueue = [];
    for (const timer of this.pendingTimers.values()) {
      timer.stop();
    }
    this.pendingTimers.clear();
    this.pendingOptions.clear();
    super.stop(cluster);
  }
}

export default new TagCustomSlashListener();
