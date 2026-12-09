import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import CommunitySettingsStore from '../../../stores/communitysettings';
import { getTranslator } from '../../i18n';

import { fetchTag, putTag } from '../../../api';
import { StatusEmojis } from '../../../constants';
import { displayReply } from '../../../utils';


export const COMMAND_ID = 'tag.create';

export interface CommandArgs {
  content: string,
  tag: string,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate, translateMaybe } = await getTranslator(context);
  const communityTarget = CommunitySettingsStore.getDiscordCommunityTarget(context);
  const community = (communityTarget)
    ? await CommunitySettingsStore.getOrFetch(context, communityTarget.serverId, {kind: communityTarget.kind})
    : null;
  const communityId = community?.id;

  let isEdit = false;
  try {
    const tag = await fetchTag(context, {communityId, name: args.tag});
    if (!tag.is_on_directory) {
      if (tag.user.discord_id !== context.userId) {
        return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('tag_create.tag_already_exists_in_this_server')}`});
      }
    }
    isEdit = true;
  } catch(error) {
    if (!error.response || error.response.statusCode !== 404) {
      throw error;
    }
  }

  const tag = await putTag(context, {communityId, content: args.content, name: args.tag});

  let text: string;
  if (isEdit) {
    text = translate('tag_create.successfully_edited_tag', {name: Markup.codestring(tag.name)});
  } else {
    text = translate('tag_create.successfully_created_tag', {name: Markup.codestring(tag.name)});
  }
  return displayReply(context, {description: text});
}
