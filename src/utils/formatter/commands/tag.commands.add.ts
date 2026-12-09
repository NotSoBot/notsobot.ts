import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { editTag } from '../../../api';
import { getTranslator } from '../../i18n';
import { RestResponsesRaw } from '../../../api/types';
import { GuildFeatures, UserFlags } from '../../../constants';
import CommunitySettingsStore from '../../../stores/communitysettings';
import PremiumServersStore from '../../../stores/premiumservers';
import TagCustomCommandsStore from '../../../stores/tagcustomcommands';
import UserStore from '../../../stores/users';
import TagCustomSlashListener from '../../../listeners/tagcustomslash';
import { displayReply } from '../../../utils';


export const COMMAND_ID = 'tag.commandify.enable';

export interface CommandArgsBefore {
  tag: false | null | RestResponsesRaw.Tag,
}

export interface CommandArgs {
  tag: RestResponsesRaw.Tag,
}

/**
 * Returns the reason the user cannot add custom commands here, or null if they can.
 */
export async function getCannotAddReason(
  context: Command.Context | Interaction.InteractionContext,
): Promise<null | string> {
  if (context.user.isClientOwner) {
    return null;
  }

  if (context.inDm) {
    const user = await UserStore.getOrFetch(context, context.userId);
    if (!user || (!user.premiumType && !user.hasFlag(UserFlags.OWNER))) {
      return 'You must have NotSoPremium to have custom commands!';
    }
  } else if (context.guildId) {
    const guildId = context.guildId!;
    const settings = await CommunitySettingsStore.getOrFetch(context, guildId);
    if (settings && settings.features.has(GuildFeatures.FREE_CUSTOM_COMMANDS)) {
      return null;
    }

    // someone in here gave it one of their premium server slots, owning it doesn't give it premium
    const users = await PremiumServersStore.getUsers(context, guildId);
    if (!users.length) {
      return 'A member with NotSoPremium Plus must give this server their premium to have custom commands here!';
    }
  }

  return null;
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate, translateMaybe } = await getTranslator(context);
  const tag = await editTag(context, args.tag.id, {isCommand: true});

  if (tag.community_id) {
    TagCustomCommandsStore.insertCommunitySingle(tag.community_id, tag);
  } else if (!tag.is_on_directory) {
    TagCustomCommandsStore.insertUserSingle(tag.user.id, tag);
  }

  let description = translate('tag_commands_add.successfully_made_a_custom_command', {name: Markup.codestring(tag.name)});
  if (context.guildId) {
    const synced = await TagCustomSlashListener.syncTagAdded(context, context.guildId, tag);
    if (synced) {
      description = `${description} (</${synced.name}:${synced.id}>)`;
    }
  }

  return displayReply(context, {description});
}
