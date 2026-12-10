import { Collections, Command, Interaction } from 'detritus-client';
import { MarkupTimestampStyles } from 'detritus-client/lib/constants';
import { Markup } from 'detritus-client/lib/utils';

import { CommunitySettingsPrefix } from '../../../api/structures/communitysettings';
import { getCachedTranslator, getTranslator } from '../../i18n';
import { EmbedColors } from '../../../constants';
import CommunitySettingsStore from '../../../stores/communitysettings';
import UserStore from '../../../stores/users';
import { DisplayPayload, displayReply } from '../../tools';


export const COMMAND_ID = 'server.prefixes.list';

export async function formatPrefixes(
  context: Command.Context | Interaction.InteractionContext,
  prefixes: Collections.BaseCollection<string, CommunitySettingsPrefix>,
  payload: DisplayPayload = {},
): Promise<DisplayPayload> {
  const { translate } = getCachedTranslator(context);
  if (prefixes.length) {
    let i = 1;
    const description = await Promise.all(prefixes.map(async (prefix) => {
      const index = i++;
      const creator = await UserStore.discordIdForUser(context, prefix.userId);
      return [
        translate('prefixes_list.added', {addedAtText: Markup.timestamp(Date.parse(prefix.added), MarkupTimestampStyles.RELATIVE), i: index, prefix: Markup.escape.all(prefix.prefix)}),
        creator && translate('prefixes_list.by', {userId: creator}),
      ].filter(Boolean).join('\n');
    }));
    payload.description = description.join('\n');
  } else {
    const description: Array<string> = [];
    if (context.commandClient) {
      const prefixes = Array.from(context.commandClient.prefixes.custom);
      for (let i = 0; i < prefixes.length; i++) {
        const prefix = prefixes[i];
        description.push(`${i + 1}. **${Markup.escape.all(prefix)}**`);
      }
    }

    payload.description = [
      translate('prefixes_list.using_the_default_prefixes'),
      description.join('\n'),
    ].join('\n');
  }
  return payload;
}


export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
) {
  const { translate } = await getTranslator(context);

  const guildId = context.guildId!;

  const payload: DisplayPayload = {fields: []};
  payload.color = EmbedColors.DEFAULT;
  payload.title = translate('prefixes_list.showing_prefixes');

  const settings = await CommunitySettingsStore.getOrFetch(context, guildId);
  if (settings) {
    await formatPrefixes(context, settings.prefixes, payload);
  }

  return displayReply(context, payload);
}
