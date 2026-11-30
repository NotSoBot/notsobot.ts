import { ClusterClient, ShardClient } from 'detritus-client';
import { EventSubscription } from 'detritus-utils';

import { Store } from './store';

import { fetchSelectedMedia } from '../api';
import { RestResponsesRaw } from '../api/types';
import { RedisChannels } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { log } from '../log';
import { RedisPayloads } from '../types';
import { LoadOnce } from '../utils/loadonce';


// a failed load is tried again after this long, by the next look up after it
const RETRY_LOAD_AFTER = 30 * 1000;
// expired ones are dropped this often, a look up drops its own anyway
const EXPIRY_INTERVAL = 60 * 1000;


/**
 * Select Media: user id -> the media they picked with the message context menu, for every user (a selection is used in
 * any server or dm, which can be on any cluster). Kept from `SELECTED_MEDIA_UPDATE` so a command never asks the api,
 * loaded all at once when the cluster starts or missed events. Few at a time, each lasts 5 minutes.
 */
class SelectedMediaStore extends Store<string, RestResponsesRaw.SelectedMedia> {
  cluster: ClusterClient | ShardClient | null = null;
  loader = new LoadOnce<string>(RETRY_LOAD_AFTER);
  expiryInterval: ReturnType<typeof setInterval> | null = null;

  getSelection(userId: string, now: number = Date.now()): RestResponsesRaw.SelectedMedia | null {
    const selection = this.get(userId);
    if (!selection) {
      if (!this.loader.isLoaded) {
        // a failed load gets tried again by whoever looks next (not awaited, this look up goes without)
        this.load().catch((error) => log.error('Failed to load selected media', error));
      }
      return null;
    }
    if (selection.expires_at <= now) {
      this.delete(userId);
      return null;
    }
    return selection;
  }

  insert(userId: string, selection: RestResponsesRaw.SelectedMedia | null): void {
    if (selection && Date.now() < selection.expires_at) {
      this.set(userId, selection);
    } else {
      this.delete(userId);
    }
  }

  // after this cluster changed it, so it doesn't wait on the event (which comes after and sets the same)
  apply(userId: string, selection: RestResponsesRaw.SelectedMedia | null): void {
    this.loader.markUpdated(userId);
    this.insert(userId, selection);
  }

  dropExpired(now: number = Date.now()): void {
    for (let [userId, selection] of Array.from(this.entries())) {
      if (selection.expires_at <= now) {
        this.delete(userId);
      }
    }
  }

  async load(): Promise<boolean> {
    const cluster = this.cluster;
    const client = (cluster instanceof ClusterClient) ? cluster.shards.first() : cluster;
    if (!client) {
      return false;
    }
    return this.loader.load(async () => {
      const response = await fetchSelectedMedia({client});
      return response.selections;
    }, (selections, updatedWhileLoading) => {
      const loaded = new Map(selections.map((selection) => [selection.user_id, selection]));
      for (let userId of Array.from(this.keys())) {
        if (!loaded.has(userId) && !updatedWhileLoading.has(userId)) {
          this.delete(userId);
        }
      }
      for (let [userId, selection] of loaded) {
        if (!updatedWhileLoading.has(userId)) {
          this.insert(userId, selection);
        }
      }
    });
  }

  create(cluster: ClusterClient | ShardClient, apiEvents: ApiEventsSpewer) {
    const subscriptions: Array<EventSubscription> = [];
    this.cluster = cluster;
    subscriptions.push(apiEvents.subscribe(RedisChannels.SELECTED_MEDIA_UPDATE, (payload: RedisPayloads.SelectedMediaUpdate) => {
      this.loader.markUpdated(payload.user_id);
      this.insert(payload.user_id, payload.selection);
    }));
    subscriptions.push(apiEvents.subscribe(ApiEventsSpewerEvents.RESYNC, () => {
      this.loader.reset();
      this.load().catch((error) => log.error('Failed to reload selected media', error));
    }));
    if (!this.expiryInterval) {
      this.expiryInterval = setInterval(() => this.dropExpired(), EXPIRY_INTERVAL);
      this.expiryInterval.unref();
    }
    this.load().catch((error) => log.error('Failed to load selected media', error));
    return subscriptions;
  }
}

export default new SelectedMediaStore();
