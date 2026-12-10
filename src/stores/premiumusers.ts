import { ClusterClient, Collections, Command, Interaction } from 'detritus-client';
import { EventSubscription } from 'detritus-utils';

import { Store } from './store';
import UserStore from './users';

import { RequestContext, fetchDiscordPremium } from '../api';
import { UserFull } from '../api/structures/user';
import { RestResponsesRaw } from '../api/types';
import { RedisChannels } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { RedisPayloads } from '../types';
import { LoadOnce } from '../utils/loadonce';


const RETRY_LOAD_AFTER = 30 * 1000;

let sharedPremiumPromise: Promise<RestResponsesRaw.FetchDiscordPremium> | null = null;
let applyPremiumUsersSnapshot: ((data: RestResponsesRaw.FetchDiscordPremium) => void) | null = null;
let applyPremiumServersSnapshot: ((data: RestResponsesRaw.FetchDiscordPremium) => void) | null = null;

export function loadSharedDiscordPremium(context: RequestContext): Promise<RestResponsesRaw.FetchDiscordPremium> {
  if (!sharedPremiumPromise) {
    sharedPremiumPromise = fetchDiscordPremium(context)
      .then((data) => {
        if (applyPremiumUsersSnapshot) {
          applyPremiumUsersSnapshot(data);
        }
        if (applyPremiumServersSnapshot) {
          applyPremiumServersSnapshot(data);
        }
        return data;
      })
      .finally(() => {
        sharedPremiumPromise = null;
      });
  }
  return sharedPremiumPromise;
}


// Every Discord user with premium (owners count as free premium), keyed by Discord user ID.
class PremiumUsersStore extends Store<string, true> {
  loader = new LoadOnce<string>(RETRY_LOAD_AFTER);

  constructor() {
    super();
    applyPremiumUsersSnapshot = (data) => {
      const updated = (this.loader as any).updatedWhileLoading as Set<string> | undefined;
      this.applySnapshot(data.discord_user_ids, updated || new Set());
    };
  }

  private applySnapshot(discordUserIds: Array<string>, updatedWhileLoading: ReadonlySet<string>): void {
    const loaded = new Set(discordUserIds);
    for (let userId of Array.from(this.keys())) {
      if (!loaded.has(userId) && !updatedWhileLoading.has(userId)) {
        this.delete(userId);
      }
    }
    for (let userId of loaded) {
      if (!updatedWhileLoading.has(userId)) {
        this.set(userId, true);
      }
    }
  }

  async isPremium(context: RequestContext, discordUserId: string): Promise<boolean | undefined> {
    if (!(await this.load(context))) {
      return undefined;
    }
    return this.has(discordUserId);
  }

  async load(context: RequestContext | Command.Context | Interaction.InteractionContext): Promise<boolean> {
    return this.loader.load(
      () => loadSharedDiscordPremium(context),
      (data, updatedWhileLoading) => this.applySnapshot(data.discord_user_ids, updatedWhileLoading),
    );
  }

  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer) {
    const subscriptions: Array<EventSubscription> = [];
    if (typeof((this as any).generation) === 'number') {
      (this as any).generation++;
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.USER_UPDATE, (payload: RedisPayloads.UserUpdate) => {
        if (payload.previous_discord_id) {
          this.loader.markUpdated(payload.previous_discord_id);
          this.delete(payload.previous_discord_id);
        }
        if (payload.premium_type === undefined || !payload.discord_id) {
          return;
        }
        this.loader.markUpdated(payload.discord_id);
        if (payload.premium_type) {
          this.set(payload.discord_id, true);
        } else {
          this.delete(payload.discord_id);
        }
      });
      subscriptions.push(subscription);
    }
    {
      const subscription = apiEvents.subscribe(ApiEventsSpewerEvents.RESYNC, () => {
        this.loader.reset();
      });
      subscriptions.push(subscription);
    }
    return subscriptions;
  }
}

export default new PremiumUsersStore();
