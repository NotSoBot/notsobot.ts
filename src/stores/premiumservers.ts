import { ClusterClient, Collections, Command, Interaction } from 'detritus-client';
import { EventSubscription } from 'detritus-utils';

import { Store } from './store';
import { getDiscordCommunityTarget } from './communitysettings';
import UserStore from './users';
import { loadSharedDiscordPremium } from './premiumusers';

import { RequestContext } from '../api';
import { fetchDiscordPremiumSponsors } from '../api/raw';
import { UserFull } from '../api/structures/user';
import { RestResponsesRaw } from '../api/types';
import { RedisChannels } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { RedisPayloads } from '../types';
import { LoadOnce } from '../utils/loadonce';


const RETRY_LOAD_AFTER = 30 * 1000;


// Discord guild (or group DM) -> NotSoBot user IDs that assigned it a slot.
class PremiumServersStore extends Store<string, Collections.BaseSet<string>> {
  loader = new LoadOnce<string>(RETRY_LOAD_AFTER);

  insert(discordServerId: string, userIds: Array<string>): void {
    if (userIds.length) {
      this.set(discordServerId, new Collections.BaseSet<string>(userIds));
    } else {
      this.delete(discordServerId);
    }
  }

  private applySnapshot(data: RestResponsesRaw.FetchDiscordPremium, updatedWhileLoading: ReadonlySet<string>): void {
    const byGuild = new Map<string, Array<string>>();
    for (let item of data.communities) {
      if (item.discord_guild_id) {
        byGuild.set(item.discord_guild_id, item.user_ids);
      }
    }
    for (let serverId of Array.from(this.keys())) {
      if (!byGuild.has(serverId) && !updatedWhileLoading.has(serverId)) {
        this.delete(serverId);
      }
    }
    for (let [serverId, userIds] of byGuild) {
      if (!updatedWhileLoading.has(serverId)) {
        this.insert(serverId, userIds);
      }
    }
  }

  async load(context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext | RequestContext): Promise<boolean> {
    return this.loader.load(
      () => loadSharedDiscordPremium(context),
      (data, updatedWhileLoading) => this.applySnapshot(data, updatedWhileLoading),
    );
  }

  async getUsers(
    context: Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext,
    discordServerId?: null | string,
  ): Promise<Array<UserFull>> {
    if (!discordServerId || !(await this.load(context))) {
      return [];
    }

    const userIds = this.get(discordServerId);
    if (!userIds) {
      return [];
    }

    const users: Array<UserFull> = [];
    let eligible: Set<string> | undefined;
    for (let userId of userIds) {
      const user = await UserStore.getOrFetchById(context, userId);
      if (!user) {
        continue;
      }
      if (!user.isPremiumPlus) {
        // Standalone slots can expire independently of the sponsor's personal subscription.
        eligible ??= new Set((await fetchDiscordPremiumSponsors(context, discordServerId)).user_ids);
        if (!eligible.has(user.id)) {
          continue;
        }
      }
      users.push(user);
    }
    return users;
  }

  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer) {
    const subscriptions: Array<EventSubscription> = [];
    if (typeof((this as any).generation) === 'number') {
      (this as any).generation++;
    }
    {
      const subscription = apiEvents.subscribe(RedisChannels.PREMIUM_COMMUNITIES_UPDATE, (payload: RedisPayloads.PremiumCommunitiesUpdate) => {
        if (!payload.discord_guild_id) {
          return;
        }
        this.loader.markUpdated(payload.discord_guild_id);
        this.insert(payload.discord_guild_id, payload.user_ids);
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

const store = new PremiumServersStore();
export default store;


// the guild, or the group dm (they have an owner, plain dms don't) a command was used in, slots only go to those
export function getPremiumServerId(context: Command.Context | Interaction.InteractionContext): null | string {
  return getDiscordCommunityTarget(context)?.serverId ?? null;
}


/**
 * The users whose premium the server a command was used in gets: whoever gave it one of their premium server slots, and
 * for a group dm its owner too (if they have any premium). Owning a guild doesn't give it premium, the owner has to give
 * it a slot like everyone else
 */
export async function getServerPremiumUsers(context: Command.Context | Interaction.InteractionContext): Promise<Array<UserFull>> {
  const users = await store.getUsers(context, getPremiumServerId(context));
  if (!context.guildId && context.inDm && context.channel && context.channel.ownerId) {
    const owner = await UserStore.getOrFetch(context, context.channel.ownerId);
    if (owner && owner.isPremium) {
      users.unshift(owner);
    }
  }
  return users;
}
