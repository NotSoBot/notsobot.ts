import { ClusterClient, Collections, Command, Interaction } from 'detritus-client';
import { EventSubscription } from 'detritus-utils';

import { Store } from './store';
import UserStore from './users';
import { loadSharedDiscordPremium } from './premiumusers';

import { RequestContext, fetchDiscordPremium } from '../api';
import { UserFull } from '../api/structures/user';
import { RestResponsesRaw } from '../api/types';
import { RedisChannels } from '../constants';
import { ApiEventsSpewer, ApiEventsSpewerEvents } from '../apievents';
import { RedisPayloads } from '../types';
import { LoadOnce } from '../utils/loadonce';


const RETRY_LOAD_AFTER = 30 * 1000;


// Stores the Discord user IDs that gave each Discord guild (or group DM) a premium slot: DiscordGuildId -> Set<DiscordUserId>
class PremiumServersStore extends Store<string, Collections.BaseSet<string>> {
  loader = new LoadOnce<string>(RETRY_LOAD_AFTER);

  insert(discordServerId: string, discordUserIds: Array<string>): void {
    if (discordUserIds.length) {
      this.set(discordServerId, new Collections.BaseSet<string>(discordUserIds));
    } else {
      this.delete(discordServerId);
    }
  }

  private applySnapshot(data: RestResponsesRaw.FetchDiscordPremium, updatedWhileLoading: ReadonlySet<string>): void {
    const byGuild = new Map<string, Array<string>>();
    for (let item of data.communities) {
      if (item.discord_guild_id) {
        byGuild.set(item.discord_guild_id, item.discord_user_ids || []);
      }
    }
    for (let serverId of Array.from(this.keys())) {
      if (!byGuild.has(serverId) && !updatedWhileLoading.has(serverId)) {
        this.delete(serverId);
      }
    }
    for (let [serverId, discordUserIds] of byGuild) {
      if (!updatedWhileLoading.has(serverId)) {
        this.insert(serverId, discordUserIds);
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

    const discordUserIds = this.get(discordServerId);
    if (!discordUserIds) {
      return [];
    }

    const users: Array<UserFull> = [];
    for (let discordUserId of discordUserIds) {
      const user = await UserStore.getOrFetch(context, discordUserId);
      if (user && user.isPremiumPlus) {
        users.push(user);
      }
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
        this.insert(payload.discord_guild_id, payload.discord_user_ids || []);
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
  if (context.guildId) {
    return context.guildId;
  }
  if (context.inDm && context.channel && context.channel.ownerId) {
    return context.channelId || null;
  }
  return null;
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
