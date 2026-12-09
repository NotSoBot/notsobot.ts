import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import CommunitySettingsStore from '../../../stores/communitysettings';
import { getTranslator } from '../../i18n';

import { fetchTag, putTag } from '../../../api';
import { RestResponsesRaw } from '../../../api/types';
import { StatusEmojis } from '../../../constants';
import { displayReply } from '../../../utils';


export const COMMAND_ID = 'tag.alias';

export interface CommandArgsBefore {
  name: string,
  tag: false | null | RestResponsesRaw.Tag,
}

export interface CommandArgs {
  name: string,
  tag: RestResponsesRaw.Tag,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate, translateMaybe } = await getTranslator(context);
  if (args.tag.name === args.name) {
    return displayReply(context, {description: 'ok'});
  }

  const communityTarget = CommunitySettingsStore.getDiscordCommunityTarget(context);
  const community = (communityTarget)
    ? await CommunitySettingsStore.getOrFetch(context, communityTarget.serverId, {kind: communityTarget.kind})
    : null;
  const communityId = community?.id;

  try {
    const oldTag = await fetchTag(context, {communityId, name: args.name});
    if (oldTag.user.discord_id !== context.userId) {
      return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('tag_alias.tag_already_exists_in_this_server_and')}`});
    }
    if (oldTag.content) {
      return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('tag_alias.cannot_edit_a_regular_tag_to_be')}`})
    }
  } catch(error) {
    
  }

  const tag = await putTag(context, {
    communityId,
    name: args.name,
    referenceTagId: args.tag.id,
  });

  return displayReply(context, {description: translate('tag_alias.ok_created_an_alias_tag_called_for', {name: Markup.codestring(tag.name), name2: Markup.codestring(args.tag.name)})});
}
