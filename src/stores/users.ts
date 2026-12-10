import { ClusterClient, Command, Interaction } from 'detritus-client';
import type { ComponentContext } from 'detritus-client/lib/utils';
import { EventSubscription, Timers } from 'detritus-utils';

import { Store } from './store';
import UserSettingsStore from './usersettings';

import { fetchPlatformDiscordUser, putPlatformDiscordUser, RequestContext } from '../api';
import { fetchUser } from '../api/raw';
import { UserFull } from '../api/structures/user';
import { RestOptions, RestResponsesRaw } from '../api/types';
import { RedisChannels } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { RedisPayloads } from '../types';
import { FetchVersions } from '../utils/fetchversions';


// whoever the user is asked for: a command's run, or a button's press (after it was answered, a fetch can take seconds)
export type UserFetchContext = Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext | ComponentContext | RequestContext;

export interface UserGetOrFetchOptions {
  forceSync?: boolean,
  readOnly?: boolean,
}

type PromiseItem = {promise: Promise<UserFull | null>, timeout: Timers.Timeout};


function buildDiscordUserSyncPayload(
  context: UserFetchContext | {channel?: any, channelId?: string | null, inDm?: boolean, interaction?: any, isBotPresent?: boolean, user?: any, userId?: string, users?: any},
  discordId: string,
): {body: RestOptions.PutPlatformDiscordUser, fingerprint: string, hasDiscordUser: boolean} {
  const ctx = context as any;
  let discordUser = ctx.users?.get?.(discordId);
  if (!discordUser && ctx.user && ctx.user.id === discordId) {
    discordUser = ctx.user;
  }

  let dmChannelId: string | undefined;
  if (discordId === ctx.userId && ctx.inDm && ctx.isBotPresent && !(ctx.channel && ctx.channel.ownerId) && ctx.channelId) {
    dmChannelId = ctx.channelId;
  }

  let entitlements: Array<Record<string, any>> | undefined;
  if (discordId === ctx.userId && ctx.interaction && ctx.interaction.entitlements && ctx.interaction.entitlements.size) {
    entitlements = ctx.interaction.entitlements.toArray().map((entitlement: any) => ({
      consumed: entitlement.consumed,
      deleted: entitlement.deleted,
      ends_at: (entitlement.endsAt) ? entitlement.endsAt.toISOString() : null,
      id: entitlement.id,
      sku_id: entitlement.skuId,
      starts_at: (entitlement.startsAt) ? entitlement.startsAt.toISOString() : null,
      type: entitlement.type,
      user_id: entitlement.userId,
    }));
  }

  if (!discordUser) {
    return {body: {}, fingerprint: '', hasDiscordUser: false};
  }

  const body: RestOptions.PutPlatformDiscordUser = {
    avatar: discordUser.avatar ?? null,
    bot: !!discordUser.bot,
    discriminator: discordUser.discriminator ?? '0000',
    globalName: discordUser.globalName ?? null,
    username: discordUser.username,
  };
  if (dmChannelId) {
    body.dmChannelId = dmChannelId;
  }
  if (entitlements && entitlements.length) {
    body.entitlements = entitlements;
  }

  const entitlementKey = (entitlements && entitlements.length)
    ? entitlements.map((e) => `${e.id}:${e.ends_at || ''}:${e.consumed ? 1 : 0}:${e.deleted ? 1 : 0}`).join(',')
    : '';
  const fingerprint = [
    body.username || '',
    String(body.discriminator ?? ''),
    body.globalName || '',
    body.avatar || '',
    body.bot ? '1' : '0',
    body.dmChannelId || '',
    entitlementKey,
  ].join('|');

  return {body, fingerprint, hasDiscordUser: true};
}


// Stores NotSoApi User Object keyed by NotSoBot `User.id`, with secondary index from `discordId -> userId`
class UserStore extends Store<string, UserFull> {
  discordIds = new Map<string, string>();
  lastSynced = new Map<string, string>();
  promisesByDiscordId = new Map<string, PromiseItem>();
  promisesById = new Map<string, PromiseItem>();
  // a fetch only caches what it got if no edit/event/resync happened for the user since it started
  fetches = new FetchVersions<string>();

  constructor() {
    // 2 hours
    super({expire: 2 * 60 * 60 * 1000});
  }

  private unindex(userId: string): void {
    const existing = this.cache.get(userId);
    if (existing && existing.discordId && this.discordIds.get(existing.discordId) === userId) {
      this.discordIds.delete(existing.discordId);
      this.lastSynced.delete(existing.discordId);
    }
    this.fetches.bump(userId);
  }

  delete(userId: string): boolean {
    this.unindex(userId);
    return super.delete(userId);
  }

  clear(): void {
    this.discordIds.clear();
    this.lastSynced.clear();
    super.clear();
  }

  getById(userId: string): UserFull | null {
    return this.get(userId) || null;
  }

  getByDiscordId(discordId: string): UserFull | null {
    const userId = this.discordIds.get(discordId);
    if (!userId) {
      return null;
    }
    const user = this.get(userId) || null;
    if (!user) {
      this.discordIds.delete(discordId);
      this.lastSynced.delete(discordId);
    }
    return user;
  }

  insert(payload: RestResponsesRaw.User | RestResponsesRaw.PutPlatformUserResponse | UserFull): UserFull {
    const user = (payload instanceof UserFull) ? payload : new UserFull(payload as any);
    this.fetches.bump(user.id);
    if (user.discordId) {
      this.fetches.bump(`discord:${user.discordId}`);
      this.discordIds.set(user.discordId, user.id);
    }
    this.set(user.id, user);
    if ('settings' in payload && payload.settings) {
      UserSettingsStore.insert(user.id, payload.settings, user.discordId);
    }
    return user;
  }

  async getOrFetch(
    context: UserFetchContext,
    discordId: string,
    options: UserGetOrFetchOptions = {},
  ): Promise<UserFull | null> {
    const promiseKey = `${discordId}:${options.readOnly ? 'ro' : 'rw'}`;
    if (this.promisesByDiscordId.has(promiseKey)) {
      return this.promisesByDiscordId.get(promiseKey)!.promise;
    }

    const { body, fingerprint, hasDiscordUser } = buildDiscordUserSyncPayload(context, discordId);
    const cached = this.getByDiscordId(discordId);
    if (cached) {
      if (options.readOnly) {
        return cached;
      }
      if (!options.forceSync && (!hasDiscordUser || this.lastSynced.get(discordId) === fingerprint)) {
        return cached;
      }
    }

    return this.fetchByDiscordId(context, discordId, body, fingerprint, hasDiscordUser, options);
  }

  private fetchByDiscordId(
    context: UserFetchContext,
    discordId: string,
    body: RestOptions.PutPlatformDiscordUser,
    fingerprint: string,
    hasDiscordUser: boolean,
    options: UserGetOrFetchOptions,
  ): Promise<UserFull | null> {
    const promiseKey = `${discordId}:${options.readOnly ? 'ro' : 'rw'}`;
    const existing = this.promisesByDiscordId.get(promiseKey);
    if (existing) {
      return existing.promise;
    }

    const timeout = new Timers.Timeout();
    let item: PromiseItem;
    const promise = new Promise<UserFull | null>(async (resolve) => {
      timeout.start(5000, () => {
        if (this.promisesByDiscordId.get(promiseKey) === item) {
          this.promisesByDiscordId.delete(promiseKey);
        }
        resolve(this.getByDiscordId(discordId));
      });

      const versionKey = `discord:${discordId}`;
      const version = this.fetches.start(versionKey);
      try {
        let resolvedBody = body;
        let resolvedFingerprint = fingerprint;
        let hasProfile = hasDiscordUser;

        if (!options.readOnly && !hasProfile) {
          try {
            const fetchedDiscordUser = await (context as any).rest.fetchUser(discordId);
            if (fetchedDiscordUser) {
              resolvedBody = {
                avatar: fetchedDiscordUser.avatar ?? null,
                bot: !!fetchedDiscordUser.bot,
                discriminator: fetchedDiscordUser.discriminator ?? '0000',
                globalName: fetchedDiscordUser.globalName ?? null,
                username: fetchedDiscordUser.username,
              };
              resolvedFingerprint = [
                resolvedBody.username || '',
                String(resolvedBody.discriminator ?? ''),
                resolvedBody.globalName || '',
                resolvedBody.avatar || '',
                resolvedBody.bot ? '1' : '0',
                '',
                '',
              ].join('|');
              hasProfile = true;
            }
          } catch {
            // proceed with read-only lookup if Discord lookup fails
          }
        }

        let response: RestResponsesRaw.PutPlatformUserResponse | RestResponsesRaw.User | null = null;
        if (options.readOnly || !hasProfile) {
          try {
            response = await fetchPlatformDiscordUser(context, discordId);
          } catch(error: any) {
            if (error?.response?.statusCode === 404 || error?.status === 404) {
              this.fetches.end(versionKey, version);
              resolve(null);
              timeout.stop();
              if (this.promisesByDiscordId.get(promiseKey) === item) {
                this.promisesByDiscordId.delete(promiseKey);
              }
              return;
            }
            throw error;
          }
        } else {
          response = await putPlatformDiscordUser(context, discordId, resolvedBody);
        }

        if (!response) {
          this.fetches.end(versionKey, version);
          resolve(null);
          return;
        }

        const user = new UserFull(response);
        if (this.fetches.end(versionKey, version)) {
          this.insert(response);
          if (!options.readOnly && hasProfile) {
            this.lastSynced.set(discordId, resolvedFingerprint);
          }
        } else {
          resolve(this.getByDiscordId(discordId));
          return;
        }
        resolve(user);
      } catch {
        this.fetches.end(versionKey, version);
        resolve(this.getByDiscordId(discordId));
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

  async getOrFetchById(
    context: UserFetchContext,
    userId: string,
  ): Promise<UserFull | null> {
    const cached = this.getById(userId);
    if (cached) {
      return cached;
    }
    const existing = this.promisesById.get(userId);
    if (existing) {
      return existing.promise;
    }

    const timeout = new Timers.Timeout();
    let item: PromiseItem;
    const promise = new Promise<UserFull | null>(async (resolve) => {
      timeout.start(5000, () => {
        if (this.promisesById.get(userId) === item) {
          this.promisesById.delete(userId);
        }
        resolve(this.getById(userId));
      });

      const version = this.fetches.start(userId);
      try {
        const user = new UserFull(await fetchUser(context, userId));
        if (this.fetches.end(userId, version)) {
          this.insert(user);
          resolve(user);
        } else {
          resolve(this.getById(userId));
        }
      } catch(error: any) {
        this.fetches.end(userId, version);
        if (error?.response?.statusCode === 404 || error?.status === 404) {
          resolve(null);
        } else {
          resolve(this.getById(userId));
        }
      } finally {
        timeout.stop();
        if (this.promisesById.get(userId) === item) {
          this.promisesById.delete(userId);
        }
      }
    });

    item = {promise, timeout};
    this.promisesById.set(userId, item);
    return promise;
  }

  async discordIdForUser(context: UserFetchContext, userId: string | null): Promise<string | null> {
    return userId ? (await this.getOrFetchById(context, userId))?.discordId ?? null : null;
  }

  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer) {
    const subscriptions: Array<EventSubscription> = [];
    {
      const subscription = apiEvents.subscribe(RedisChannels.USER_UPDATE, (payload: RedisPayloads.UserUpdate) => {
        if (payload.previous_discord_id || payload.merged_from_user_id) {
          // Refetch identity, settings and pending warnings together after the link changes.
          for (const id of [payload.id, payload.merged_from_user_id]) {
            if (id) {
              this.delete(id);
              UserSettingsStore.delete(id);
              UserSettingsStore.lastKnown.delete(id);
            }
          }
          const discordId = payload.previous_discord_id || payload.discord_id;
          if (discordId) {
            this.fetches.bump(`discord:${discordId}`);
            this.discordIds.delete(discordId);
            this.lastSynced.delete(discordId);
          }
          return;
        }
        this.fetches.bump(payload.id);
        if (payload.discord_id) {
          this.fetches.bump(`discord:${payload.discord_id}`);
          this.discordIds.set(payload.discord_id, payload.id);
        }
        if (this.has(payload.id)) {
          const user = this.get(payload.id)!;
          const prevDiscordId = user.discordId;
          user.merge(payload);
          if (prevDiscordId && prevDiscordId !== user.discordId && this.discordIds.get(prevDiscordId) === user.id) {
            this.discordIds.delete(prevDiscordId);
            this.lastSynced.delete(prevDiscordId);
          }
          if (user.discordId) {
            this.discordIds.set(user.discordId, user.id);
          }
        }
      });
      subscriptions.push(subscription);
    }
    {
      // events were missed, so anything cached could be stale. drop it all and let the next use refetch
      const subscription = apiEvents.subscribe(ApiEventsSpewerEvents.RESYNC, () => {
        this.fetches.bumpAll();
        this.clear();
      });
      subscriptions.push(subscription);
    }
    return subscriptions;
  }
}

export default new UserStore();
