import { Command, Interaction } from 'detritus-client';

import CommunitySettingsStore from '../../../stores/communitysettings';
import PremiumServersStore, { getPremiumServerId } from '../../../stores/premiumservers';
import UserStore from '../../../stores/users';
import { getTranslator } from '../../i18n';

import { putUserPremiumCommunity } from '../../../api';
import { getApiError } from '../../../api/errors';
import { ApiErrorCodes, StatusEmojis } from '../../../constants';
import { displayReply } from '../../../utils';

import { SERVER_AI_MESSAGES_PER_SLOT, createPayload } from './premium.servers';


export const COMMAND_ID = 'premium.servers.add';

export interface CommandArgs {

}

// gives the server (or group dm) it's used in the user's premium, they have to be in it to use it here
export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { translate } = await getTranslator(context);

  const warn = (description: string) => displayReply(context, {description: `${StatusEmojis.WARNING} ${description}`, ephemeral: true});

  const serverId = getPremiumServerId(context);
  if (!serverId) {
    return warn(translate('premium_servers.only_in_a_server'));
  }

  const [user, community] = await Promise.all([
    UserStore.getOrFetch(context, context.userId),
    CommunitySettingsStore.getOrFetch(context, serverId, {kind: (!context.guildId) ? 'context' : undefined}),
  ]);
  if (!user || !user.isPremiumPlus) {
    return warn(translate('premium_servers.premium_plus_required'));
  }
  if (!community) {
    return warn(translate('premium_servers.only_in_a_server'));
  }

  let response;
  try {
    response = await putUserPremiumCommunity(context, user.id, community.id);
  } catch(error) {
    const information = await getApiError(error);
    if (information) {
      switch (information.code) {
        case ApiErrorCodes.MAX_PREMIUM_SERVERS: {
          return warn(translate('premium_servers.max_reached', {max: String(information.limit)}));
        };
        case ApiErrorCodes.PREMIUM_REQUIRED: {
          return warn(translate('premium_servers.premium_plus_required'));
        };
      }
    }
    throw error;
  }

  // the api event updates every cluster, this one shouldn't wait on it
  if (response.created) {
    const userIds = PremiumServersStore.get(serverId);
    PremiumServersStore.insert(serverId, [...(userIds || []), context.userId]);
  }

  const item = response.items.find((x) => x.community_id === community.id);
  let result: string;
  if (!response.created) {
    result = translate('premium_servers.already_here');
  } else if (item && 1 < item.slots) {
    result = translate('premium_servers.stacked_here', {count: String(item.slots), messages: String(SERVER_AI_MESSAGES_PER_SLOT)});
  } else {
    result = translate('premium_servers.added_here');
  }

  const payload = await createPayload(context, response);
  payload.description = [
    `${StatusEmojis.YES} ${result}`,
    '',
    payload.description,
  ].join('\n');
  return displayReply(context, payload);
}
