import { ClusterClient, Collections, Command, Interaction, ShardClient } from 'detritus-client';
import { EventSubscription, Timers } from 'detritus-utils';

import CommunitySettingsStore from './communitysettings';
import PremiumServersStore from './premiumservers';
import { Store } from './store';
import UserStore from './users';

import { fetchCommunityTagsCommands, fetchUserTagsCommands } from '../api';
import { RestResponsesRaw } from '../api/types';
import { GuildFeatures, RedisChannels, UserFlags } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { RedisPayloads } from '../types';
import { FetchVersions } from '../utils/fetchversions';



// a community's (or user's) command tags. matching a message used to sort all of them by name length for every prefixed
// message, the sorted list is kept until the collection changes
export class TagCustomCommandCollection extends Collections.BaseCollection<string, RestResponsesRaw.Tag> {
  private _sortedByNameLength: Array<RestResponsesRaw.Tag> | null = null;

  // longest names first, so `.hello world` finds `hello world` before `hello`
  get sortedByNameLength(): Array<RestResponsesRaw.Tag> {
    if (!this._sortedByNameLength) {
      this._sortedByNameLength = this.toArray().sort((x, y) => y.name.length - x.name.length);
    }
    return this._sortedByNameLength;
  }

  clear(): void {
    this._sortedByNameLength = null;
    super.clear();
  }

  delete(key: string): boolean {
    this._sortedByNameLength = null;
    return super.delete(key);
  }

  set(key: string, value: RestResponsesRaw.Tag): this {
    this._sortedByNameLength = null;
    return super.set(key, value);
  }
}

export type TagCustomCommandStored = TagCustomCommandCollection;

export type TagCustomCommandPromiseItem = {
  promise: Promise<TagCustomCommandStored | null>,
  // a tag event (or a resync) came in while it was fetching, what it gets isn't cached
  stale: boolean,
  timeout: Timers.Timeout,
};


class TagCustomCommandStore {
  // separate stores so NotSoBot `User.id` and `Community.id` snowflakes can never collide
  communityCommands = new Store<string, TagCustomCommandStored>({expire: 2 * 60 * 60 * 1000});
  userCommands = new Store<string, TagCustomCommandStored>({expire: 2 * 60 * 60 * 1000});
  // a fetch that outlived its 5 seconds is out of the promises map, `stale` can't reach it anymore but this still does
  communityFetches = new FetchVersions<string>();
  userFetches = new FetchVersions<string>();
  communityPromises = new Map<string, TagCustomCommandPromiseItem>();
  userPromises = new Map<string, TagCustomCommandPromiseItem>();
  cluster: ClusterClient | null = null;

  clear(): void {
    this.communityCommands.clear();
    this.userCommands.clear();
    this.communityFetches.bumpAll();
    this.userFetches.bumpAll();
  }

  stop(cluster: ClusterClient | ShardClient): void {
    this.communityCommands.stop(cluster);
    this.userCommands.stop(cluster);
  }

  hasCommunityCommands(communityId: string): boolean {
    return this.communityCommands.has(communityId);
  }

  getCommunityCommands(communityId: string): TagCustomCommandStored | undefined {
    return this.communityCommands.get(communityId);
  }

  hasUserCommands(userId: string): boolean {
    return this.userCommands.has(userId);
  }

  getUserCommands(userId: string): TagCustomCommandStored | undefined {
    return this.userCommands.get(userId);
  }

  insertCommunity(communityId: string, payload: TagCustomCommandStored, discordGuildId?: null | string): void {
    this.communityCommands.set(communityId, payload);
    const resolvedDiscordGuildId = discordGuildId || CommunitySettingsStore.getById(communityId)?.discordGuildId || null;
    if (payload.length && this.cluster && resolvedDiscordGuildId) {
      try {
        const listener = (require('../listeners/tagcustomslash') as typeof import('../listeners/tagcustomslash')).default;
        if (listener && listener.connected && typeof listener.maybeScheduleBackfill === 'function') {
          listener.maybeScheduleBackfill(this.cluster, resolvedDiscordGuildId);
        }
      } catch (error) {

      }
    }
  }

  insertUser(userId: string, payload: TagCustomCommandStored): void {
    this.userCommands.set(userId, payload);
  }

  insertCommunitySingle(communityId: string, tag: RestResponsesRaw.Tag): void {
    if (this.communityCommands.has(communityId)) {
      const collection = this.communityCommands.get(communityId)!;
      collection.set(tag.id, tag);
    } else {
      // nothing cached: a collection of just this one hid the community's other commands until it expired (every use kept
      // it alive). the next use fetches all of them, this one included, and one fetching now could be from before it
      this.markCommunityFetchesStale(communityId);
    }
  }

  insertUserSingle(userId: string, tag: RestResponsesRaw.Tag): void {
    if (this.userCommands.has(userId)) {
      const collection = this.userCommands.get(userId)!;
      collection.set(tag.id, tag);
    } else {
      this.markUserFetchesStale(userId);
    }
  }

  async getOrFetchCommunityCommands(
    context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
    communityId: string,
    discordGuildId?: null | string,
  ): Promise<TagCustomCommandStored | null> {
    if (this.communityPromises.has(communityId)) {
      const { promise } = this.communityPromises.get(communityId)!;
      return await promise;
    }
    if (this.communityCommands.has(communityId)) {
      return this.communityCommands.get(communityId)!;
    }
    return await this.fetchCommunityCommands(context, communityId, discordGuildId);
  }

  async fetchCommunityCommands(
    context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
    communityId: string,
    discordGuildId?: null | string,
  ): Promise<TagCustomCommandStored | null> {
    return this.fetchCommands(
      communityId,
      this.communityCommands,
      this.communityFetches,
      this.communityPromises,
      (collection) => this.insertCommunity(communityId, collection, discordGuildId),
      () => fetchCommunityTagsCommands(context, communityId),
    );
  }

  async getOrFetchUserCommands(
    context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
    userId: string,
  ): Promise<TagCustomCommandStored | null> {
    if (this.userPromises.has(userId)) {
      const { promise } = this.userPromises.get(userId)!;
      return await promise;
    }
    if (this.userCommands.has(userId)) {
      return this.userCommands.get(userId)!;
    }
    return await this.fetchUserCommands(context, userId);
  }

  async fetchUserCommands(
    context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
    userId: string,
  ): Promise<TagCustomCommandStored | null> {
    return this.fetchCommands(
      userId,
      this.userCommands,
      this.userFetches,
      this.userPromises,
      (collection) => this.insertUser(userId, collection),
      () => fetchUserTagsCommands(context, userId),
    );
  }

  // one fetch per id at a time, callers waiting longer than 5 seconds get null (no commands) while it keeps going. A
  // tag event (or a resync) while it's in flight marks it `stale`: its response could be from before the change, and
  // the event had no collection to change yet, so it's only used for this message and the next one fetches again
  private fetchCommands(
    payloadId: string,
    store: Store<string, TagCustomCommandStored>,
    fetches: FetchVersions<string>,
    promises: Map<string, TagCustomCommandPromiseItem>,
    onInsert: (collection: TagCustomCommandStored) => void,
    fetch: () => Promise<{tags: Array<RestResponsesRaw.Tag>}>,
  ): Promise<TagCustomCommandStored | null> {
    const existing = promises.get(payloadId);
    if (existing) {
      return existing.promise;
    }

    const timeout = new Timers.Timeout();
    const item = {stale: false, timeout} as TagCustomCommandPromiseItem;
    const removeOwn = () => {
      // a newer fetch may have replaced this entry after a timeout, only remove our own
      if (promises.get(payloadId) === item) {
        promises.delete(payloadId);
      }
    };
    const version = fetches.start(payloadId);
    item.promise = new Promise(async (resolve) => {
      timeout.start(5000, () => {
        removeOwn();
        resolve(null);
      });

      let ended = false;
      try {
        const payload = await fetch();
        ended = true;
        const unchanged = fetches.end(payloadId, version);
        const collection = new TagCustomCommandCollection();
        for (let tag of payload.tags) {
          collection.set(tag.id, tag);
        }
        // one that timed out finishes in the background, it only fills the cache if nothing newer did (or is fetching)
        const isCurrent = promises.get(payloadId) === item;
        const isNewest = isCurrent || (!store.has(payloadId) && !promises.has(payloadId));
        if (!item.stale && unchanged && isNewest) {
          onInsert(collection);
        }
        resolve(collection);
      } catch(error) {
        if (!ended) {
          fetches.end(payloadId, version);
        }
        resolve(null);
      }
      timeout.stop();
      removeOwn();
    });
    promises.set(payloadId, item);
    return item.promise;
  }

  private markBucketFetchesStale(
    fetches: FetchVersions<string>,
    promises: Map<string, TagCustomCommandPromiseItem>,
    ...payloadIds: Array<null | string | undefined>
  ): void {
    for (let payloadId of payloadIds) {
      if (!payloadId) {
        continue;
      }
      fetches.bump(payloadId);
      const item = promises.get(payloadId);
      if (item) {
        item.stale = true;
      }
    }
  }

  markCommunityFetchesStale(...communityIds: Array<null | string | undefined>): void {
    this.markBucketFetchesStale(this.communityFetches, this.communityPromises, ...communityIds);
  }

  markUserFetchesStale(...userIds: Array<null | string | undefined>): void {
    this.markBucketFetchesStale(this.userFetches, this.userPromises, ...userIds);
  }

  async maybeGetOrFetchGuildCommands(
    context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
    guildId?: null | string,
  ): Promise<null | TagCustomCommandStored> {
    if (!guildId) {
      return null;
    }

    const settings = await CommunitySettingsStore.getOrFetch(context, guildId);
    if (!settings) {
      return null;
    }

    let shouldSearchGuild: boolean = false;
    if (settings.features.has(GuildFeatures.FREE_CUSTOM_COMMANDS)) {
      shouldSearchGuild = true;
    } else {
      // someone in it gave it one of their premium server slots, owning it doesn't give it premium
      const users = await PremiumServersStore.getUsers(context, guildId);
      shouldSearchGuild = !!users.length;
    }

    if (shouldSearchGuild) {
      return await this.getOrFetchCommunityCommands(context, settings.id, guildId);
    }
    return null;
  }

  async maybeGetOrFetchUserCommands(
    context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
    discordUserId?: null | string,
  ): Promise<null | TagCustomCommandStored> {
    if (!discordUserId) {
      return null;
    }

    const user = await UserStore.getOrFetch(context, discordUserId);
    if (user && (user.premiumType || user.hasFlag(UserFlags.OWNER))) {
      return await this.getOrFetchUserCommands(context, user.id);
    }
    return null;
  }

  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer) {
    this.cluster = cluster;
    const subscriptions: Array<EventSubscription> = [];
    {
      const subscription = apiEvents.subscribe(RedisChannels.TAG_DELETE, (payload: RedisPayloads.TagDelete) => {
        if (payload.community_id) {
          this.markCommunityFetchesStale(payload.community_id);
          const collection = this.communityCommands.get(payload.community_id);
          if (collection) {
            collection.delete(payload.id);
          }
        } else if (!payload.is_on_directory) {
          this.markUserFetchesStale(payload.user.id);
          const collection = this.userCommands.get(payload.user.id);
          if (collection) {
            collection.delete(payload.id);
          }
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.TAG_DELETE_BULK, (payload: RedisPayloads.TagDeleteBulk) => {
        if (payload.community_id) {
          this.markCommunityFetchesStale(payload.community_id);
          const collection = this.communityCommands.get(payload.community_id);
          if (collection) {
            for (let tagId of payload.tag_ids) {
              collection.delete(tagId);
            }
          }
        }
        if (payload.dm_user_id) {
          this.markUserFetchesStale(payload.dm_user_id);
          const collection = this.userCommands.get(payload.dm_user_id);
          if (collection) {
            for (let tagId of payload.tag_ids) {
              collection.delete(tagId);
            }
          }
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.TAG_UPDATE, (payload: RedisPayloads.TagUpdate) => {
        let collection: TagCustomCommandStored | undefined;
        if (payload.community_id) {
          this.markCommunityFetchesStale(payload.community_id);
          collection = this.communityCommands.get(payload.community_id);
        } else if (!payload.is_on_directory) {
          this.markUserFetchesStale(payload.user.id);
          collection = this.userCommands.get(payload.user.id);
        }
        if (collection) {
          if (payload.is_command) {
            collection.set(payload.id, payload);
          } else {
            collection.delete(payload.id);
          }
        }
      });
      subscriptions.push(subscription);
    }
    {
      // events were missed, so anything cached could be stale. drop it all and let the next use refetch
      const subscription = apiEvents.subscribe(ApiEventsSpewerEvents.RESYNC, () => {
        this.clear();
        this.markCommunityFetchesStale(...this.communityPromises.keys());
        this.markUserFetchesStale(...this.userPromises.keys());
      });
      subscriptions.push(subscription);
    }
    return subscriptions;
  }
}

export default new TagCustomCommandStore();
