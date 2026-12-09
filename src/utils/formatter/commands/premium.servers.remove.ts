import { Command, Interaction } from 'detritus-client';

import PremiumServersStore, { getPremiumServerId } from '../../../stores/premiumservers';
import UserStore from '../../../stores/users';
import { getTranslator } from '../../i18n';

import { deleteUserPremiumCommunity, fetchUserPremiumCommunities } from '../../../api';
import { getApiError } from '../../../api/errors';
import { ApiErrorCodes, StatusEmojis } from '../../../constants';
import { displayReply, displayTimestamp } from '../../../utils';

import { createPayload, getItemDiscordServerId } from './premium.servers';


export const COMMAND_ID = 'premium.servers.remove';

export interface CommandArgs {
  // its number from the list, or its id. the server it's used in when not given
  server?: null | string,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { translate } = await getTranslator(context);

  const warn = (description: string) => displayReply(context, {description: `${StatusEmojis.WARNING} ${description}`, ephemeral: true});

  const user = await UserStore.getOrFetch(context, context.userId);
  const { items } = await fetchUserPremiumCommunities(context, user!.id);

  let targetItem;
  const value = (args.server || '').trim();
  if (value) {
    const position = parseInt(value);
    if (String(position) === value && 1 <= position && position <= items.length) {
      targetItem = items[position - 1];
    } else {
      targetItem = items.find((item) => item.community_id === value || getItemDiscordServerId(item) === value);
    }
  } else {
    const currentServerId = getPremiumServerId(context);
    targetItem = (currentServerId) ? items.find((item) => getItemDiscordServerId(item) === currentServerId) : undefined;
  }

  if (!targetItem) {
    return warn(translate('premium_servers.unknown_server'));
  }

  let response;
  try {
    response = await deleteUserPremiumCommunity(context, user!.id, targetItem.community_id);
  } catch(error) {
    const information = await getApiError(error);
    if (information) {
      switch (information.code) {
        case ApiErrorCodes.PREMIUM_SERVER_COOLDOWN: {
          return warn(translate('premium_servers.cooldown', {time: displayTimestamp(String(information.removable_at))}));
        };
        case ApiErrorCodes.UNKNOWN_PREMIUM_SERVER: {
          return warn(translate('premium_servers.unknown_server'));
        };
      }
    }
    throw error;
  }

  // a stacked server keeps the user's other slot
  const left = response.items.find((x) => x.community_id === targetItem!.community_id);

  // the api event updates every cluster, this one shouldn't wait on it
  const discordServerId = getItemDiscordServerId(targetItem);
  const userIds = (discordServerId) ? PremiumServersStore.get(discordServerId) : undefined;
  if (discordServerId && userIds && !left) {
    PremiumServersStore.insert(discordServerId, Array.from(userIds).filter((userId) => userId !== context.userId));
  }

  const payload = await createPayload(context, response);
  payload.description = [
    `${StatusEmojis.YES} ${(left) ? translate('premium_servers.removed_one', {count: String(left.slots)}) : translate('premium_servers.removed')}`,
    '',
    payload.description,
  ].join('\n');
  return displayReply(context, payload);
}
