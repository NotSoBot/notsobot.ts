import { ClusterClient, Command, Interaction } from 'detritus-client';
import { BaseCollection, EventSubscription, Timers } from 'detritus-utils';

import { Store } from './store';
import UserStore, { UserFetchContext } from './users';

import { RequestContext, RestResponsesRaw, fetchUserSettings } from '../api';
import { RedisChannels } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { RedisPayloads } from '../types';
import { FetchVersions } from '../utils/fetchversions';


// how long a fetch can take before the command goes on without it
export const FETCH_TIMEOUT = 5 * 1000;
// how long the last copy of someone's settings is kept around after it expires, for when fetching it fails
export const LAST_KNOWN_EXPIRE = 12 * 60 * 60 * 1000;

export type UserSettingsPromiseItem = {promise: Promise<RestResponsesRaw.UserSettings | null>, timeout: Timers.Timeout};


// Stores NotSoApi User Settings Object keyed by NotSoBot `User.id`, with secondary index `discordId -> userId`
class UserSettingsStore extends Store<string, RestResponsesRaw.UserSettings> {
  discordIds = new Map<string, string>();
  lastKnown = new BaseCollection<string, RestResponsesRaw.UserSettings>({expire: LAST_KNOWN_EXPIRE});
  fetches = new FetchVersions<string>();
  promisesByUserId = new Map<string, UserSettingsPromiseItem>();

  constructor() {
    // 2 hours
    super({expire: 2 * 60 * 60 * 1000});
  }

  delete(userId: string): boolean {
    for (let [discordId, mappedUserId] of Array.from(this.discordIds.entries())) {
      if (mappedUserId === userId) {
        this.discordIds.delete(discordId);
      }
    }
    this.fetches.bump(userId);
    return super.delete(userId);
  }

  clear(): void {
    this.discordIds.clear();
    super.clear();
  }

  hasByUserId(userId: string): boolean {
    return this.has(userId);
  }

  getByUserId(userId: string): RestResponsesRaw.UserSettings | undefined {
    return this.get(userId);
  }

  hasByDiscordId(discordId: string): boolean {
    const userId = this.discordIds.get(discordId) || UserStore.getByDiscordId(discordId)?.id;
    return !!userId && this.has(userId);
  }

  getByDiscordId(discordId: string): RestResponsesRaw.UserSettings | undefined {
    const userId = this.discordIds.get(discordId) || UserStore.getByDiscordId(discordId)?.id;
    if (!userId) {
      return undefined;
    }
    const settings = this.get(userId);
    if (!settings) {
      this.discordIds.delete(discordId);
    }
    return settings;
  }

  insert(userId: string, settings: RestResponsesRaw.UserSettings, discordId?: null | string): void {
    this.fetches.bump(userId);
    if (discordId) {
      this.discordIds.set(discordId, userId);
    } else {
      const user = UserStore.getById(userId);
      if (user && user.discordId) {
        this.discordIds.set(user.discordId, userId);
      }
    }
    this.set(userId, settings);
    this.lastKnown.set(userId, settings);
  }

  async getOrFetchByDiscordId(
    context: RequestContext,
    discordId: string,
    options: {forceSync?: boolean, readOnly?: boolean} = {},
  ): Promise<RestResponsesRaw.UserSettings | null> {
    const cached = this.getByDiscordId(discordId);
    if (cached && (!options.forceSync || options.readOnly)) {
      return cached;
    }

    // Hydrates UserStore + UserSettingsStore in a single round-trip via GET/PUT /users/platforms/discord/:discordId
    const user = await UserStore.getOrFetch(context as UserFetchContext, discordId, {
      forceSync: options.forceSync,
      readOnly: options.readOnly,
    });
    if (!user) {
      return null;
    }
    this.discordIds.set(discordId, user.id);
    const hydrated = this.getByUserId(user.id);
    if (hydrated) {
      return hydrated;
    }
    return this.getOrFetchByUserId(context, user.id);
  }

  async getOrFetchByUserId(
    context: RequestContext,
    userId: string,
  ): Promise<RestResponsesRaw.UserSettings | null> {
    if (this.promisesByUserId.has(userId)) {
      return this.promisesByUserId.get(userId)!.promise;
    }
    if (this.has(userId)) {
      return this.get(userId)!;
    }
    return this.fetchByUserId(context, userId);
  }

  async fetchByUserId(
    context: RequestContext,
    userId: string,
  ): Promise<RestResponsesRaw.UserSettings | null> {
    const existing = this.promisesByUserId.get(userId);
    if (existing) {
      return existing.promise;
    }

    const timeout = new Timers.Timeout();
    const onFailed = () => {
      const settings = this.lastKnown.get(userId) || null;
      if (settings && !this.has(userId)) {
        this.set(userId, settings);
      }
      return settings;
    };

    let item: UserSettingsPromiseItem;
    const promise = new Promise<RestResponsesRaw.UserSettings | null>(async (resolve) => {
      timeout.start(FETCH_TIMEOUT, () => {
        if (this.promisesByUserId.get(userId) === item) {
          this.promisesByUserId.delete(userId);
        }
        resolve(onFailed());
      });

      const version = this.fetches.start(userId);
      try {
        const settings = await fetchUserSettings(context, userId);
        if (this.fetches.end(userId, version)) {
          this.insert(userId, settings);
          resolve(settings);
        } else {
          resolve(this.getByUserId(userId) || null);
        }
      } catch {
        this.fetches.end(userId, version);
        resolve(onFailed());
      } finally {
        timeout.stop();
        if (this.promisesByUserId.get(userId) === item) {
          this.promisesByUserId.delete(userId);
        }
      }
    });

    item = {promise, timeout};
    this.promisesByUserId.set(userId, item);
    return promise;
  }

  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer) {
    const subscriptions: Array<EventSubscription> = [];
    {
      const subscription = apiEvents.subscribe(RedisChannels.USER_SETTINGS_UPDATE, (payload: RedisPayloads.UserSettingsUpdate) => {
        this.fetches.bump(payload.id);
        const settings = this.cache.get(payload.id) || this.lastKnown.cache.get(payload.id);
        if (settings) {
          Object.assign(settings, payload.settings);
        }
      });
      subscriptions.push(subscription);
    }
    {
      // events were missed, so anything cached could be stale
      const subscription = apiEvents.subscribe(ApiEventsSpewerEvents.RESYNC, () => {
        this.fetches.bumpAll();
        this.clear();
      });
      subscriptions.push(subscription);
    }
    return subscriptions;
  }
}

export default new UserSettingsStore();
