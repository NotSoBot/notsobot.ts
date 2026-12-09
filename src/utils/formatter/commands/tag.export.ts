import { Command, Interaction, Structures } from 'detritus-client';

import { fetchTagsExport } from '../../../api';
import { getTranslator } from '../../i18n';
import { StatusEmojis } from '../../../constants';
import CommunitySettingsStore from '../../../stores/communitysettings';
import UserStore from '../../../stores/users';
import {
  displayReply,
} from '../../../utils';



export const COMMAND_ID = 'tag.export';


export interface CommandArgs {
  content?: string,
  name?: string,
  user?: Structures.Member | Structures.User,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);
  if (args.user && args.user.bot) {
    return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('tag_export.bots_do_not_have_tags')}`});
  }

  if (!args.user || (args.user && args.user.id !== context.userId)) {
    let hasPermissionsToForceRemove = context.user.isClientOwner;
    if (!hasPermissionsToForceRemove) {
      if (context.member && context.member.canManageGuild) {
        hasPermissionsToForceRemove = true;
      } else if (context.inDm && context.channel && context.channel.ownerId === context.userId) {
        // most likely a group dm, check to see if is owner of it
        hasPermissionsToForceRemove = true;
      }
    }

    if (!hasPermissionsToForceRemove) {
      if (!args.user) {
        args.user = context.user;
      } else {
        return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('tag_export.not_enough_permissions_to_export_other_people')}`});
      }
    }
  }

  const communityTarget = CommunitySettingsStore.getDiscordCommunityTarget(context);
  const [community, targetUser] = await Promise.all([
    (communityTarget) ? CommunitySettingsStore.getOrFetch(context, communityTarget.serverId, {kind: communityTarget.kind}) : Promise.resolve(null),
    (args.user) ? UserStore.getOrFetch(context, args.user.id, {readOnly: args.user.id !== context.userId}) : Promise.resolve(null),
  ]);
  if (args.user && !targetUser) {
    return displayReply(context, {description: translate('tag_export.this_server_has_no_tags_matching_the')});
  }

  // the api builds and signs the file, so an import can check it was never edited
  const response = await fetchTagsExport(context, {
    communityId: community?.id,
    content: args.content,
    name: args.name,
    userId: targetUser?.id,
  });
  if (response.count) {
    const file = {filename: response.filename, value: JSON.stringify(response.export)};
    return displayReply(context, {description: translate('tag_export.successfully_exported_tags', {tags_count: response.count.toLocaleString(language)}), files: [file]});
  }

  if (args.content || args.name || args.user) {
    return displayReply(context, {description: translate('tag_export.this_server_has_no_tags_matching_the')});
  }

  return displayReply(context, {description: translate('tag_export.this_server_has_no_tags')});
}
