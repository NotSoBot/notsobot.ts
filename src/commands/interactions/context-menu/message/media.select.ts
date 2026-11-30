import { Interaction } from 'detritus-client';
import {
  ApplicationIntegrationTypes,
  InteractionContextTypes,
} from 'detritus-client/lib/constants';

import { putSelectedMedia } from '../../../../api';
import { EmbedColors } from '../../../../constants';
import SelectedMediaStore from '../../../../stores/selectedmedia';
import { I18n, displayReply } from '../../../../utils';
import {
  SELECTED_MEDIA_COMMAND_ID,
  clearSelectedMedia,
  collectSelectedMedia,
  createSelectedMediaClearComponents,
  getSelectedMedia,
} from '../../../../utils/selectedmedia';

import { BaseContextMenuMessageCommand, ContextMenuMessageArgs } from '../../basecommand';


export interface SelectMediaCommandArgs extends ContextMenuMessageArgs {
  found?: ReturnType<typeof collectSelectedMedia>,
}

export const COMMAND_NAME = 'Select Media';

// the message's media for the user's next commands that aren't given any, before the channel's history, for 5 minutes
// in any server or dm (`utils/selectedmedia.ts`). the same message again clears it. always private, it's only theirs
export default class SelectMediaCommand extends BaseContextMenuMessageCommand {
  metadata = {
    id: SELECTED_MEDIA_COMMAND_ID,
  };
  name = COMMAND_NAME;
  nameLocalizations = I18n.localizations('commands.context.select_media.name');

  contexts = [
    InteractionContextTypes.GUILD,
    InteractionContextTypes.BOT_DM,
    InteractionContextTypes.PRIVATE_CHANNEL,
  ];
  integrationTypes = [
    ApplicationIntegrationTypes.GUILD_INSTALL,
    ApplicationIntegrationTypes.USER_INSTALL,
  ];

  onBeforeRun(context: Interaction.InteractionContext, args: SelectMediaCommandArgs) {
    args.found = collectSelectedMedia(args.message);
    return !!(args.found.items.length || args.found.url);
  }

  async onCancelRun(context: Interaction.InteractionContext, args: SelectMediaCommandArgs) {
    const { translate } = await I18n.getTranslator(context);
    return displayReply(context, {
      color: EmbedColors.ERROR,
      description: translate('commands.context.select_media.no_media'),
      ephemeral: true,
    });
  }

  async run(context: Interaction.InteractionContext, args: SelectMediaCommandArgs) {
    const translator = await I18n.getTranslator(context);
    const { message } = args;

    const current = getSelectedMedia(context);
    if (current && current.message_id === message.id) {
      await clearSelectedMedia(context, message.id);
      return displayReply(context, {
        description: translator.translate('commands.context.select_media.cleared'),
        ephemeral: true,
      });
    }

    const { items, url } = args.found!;
    const selection = await putSelectedMedia(context, context.userId, {
      channelId: message.channelId,
      guildId: context.guildId || null,
      items,
      messageId: message.id,
      url,
    });
    // this cluster doesn't wait on the event
    SelectedMediaStore.apply(context.userId, selection);

    const link = `https://discord.com/channels/${context.guildId || '@me'}/${message.channelId}/${message.id}`;
    // only a plain image shows, a link could be anything and a video doesn't show as a thumbnail
    const image = items.find((item) => item.kinds.length === 1 && item.kinds[0] === 'image');
    return displayReply(context, {
      components: createSelectedMediaClearComponents(message.id, translator),
      description: translator.translate('commands.context.select_media.selected', {
        link,
        time: `<t:${Math.floor(selection.expires_at / 1000)}:R>`,
      }),
      ephemeral: true,
      thumbnail: (image) ? image.url : undefined,
    });
  }
}
