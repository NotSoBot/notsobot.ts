import { Interaction } from 'detritus-client';
import {
  ApplicationIntegrationTypes,
  InteractionContextTypes,
} from 'detritus-client/lib/constants';

import { putSelectedMedia } from '../../../../api';
import { EmbedColors } from '../../../../constants';
import SelectedMediaStore from '../../../../stores/selectedmedia';
import UserStore from '../../../../stores/users';
import { I18n, displayReply } from '../../../../utils';
import {
  SELECTED_MEDIA_COMMAND_ID,
  clearSelectedMedia,
  collectSelectedMessage,
  createSelectedMediaClearComponents,
  formatSelectedMessageParts,
  getSelectedMedia,
} from '../../../../utils/selectedmedia';

import { BaseContextMenuMessageCommand, ContextMenuMessageArgs } from '../../basecommand';


export interface SelectMediaCommandArgs extends ContextMenuMessageArgs {
  found?: ReturnType<typeof collectSelectedMessage>,
}

export const COMMAND_NAME = 'Select Message';

// the message (media, links, text, and snapshot) for the user's next commands that aren't given any, before the
// channel's history, for 5 minutes in any server or dm (`utils/selectedmedia.ts`). the same message again clears it.
// always private, it's only theirs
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
    args.found = collectSelectedMessage(args.message, context);
    return !!(args.found.items.length || args.found.url || args.found.text || args.found.message);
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

    const found = args.found!;
    const { hasDisplayText, items, message: snapshot, text, url } = found;
    const user = await UserStore.getOrFetch(context, context.userId);
    if (!user) {
      return displayReply(context, {
        color: EmbedColors.ERROR,
        description: translator.translate('commands.context.select_media.no_media'),
        ephemeral: true,
      });
    }
    const selection = await putSelectedMedia(context, user.id, {
      channelId: message.channelId,
      guildId: context.guildId || null,
      items,
      message: snapshot,
      messageId: message.id,
      text,
      url,
    });
    // this cluster doesn't wait on the event
    SelectedMediaStore.apply(user.id, selection);

    const link = `https://discord.com/channels/${context.guildId || '@me'}/${message.channelId}/${message.id}`;
    const lines = [
      translator.translate('commands.context.select_media.selected', {
        link,
        parts: formatSelectedMessageParts(found, translator),
        time: `<t:${Math.floor(selection.expires_at / 1000)}:R>`,
      }),
    ];
    if (text) {
      lines.push(translator.translate('commands.context.select_media.selected_text_hint'));
    }
    if (hasDisplayText && text) {
      const normalized = text.replace(/\s+/g, ' ').trim();
      if (normalized) {
        const snippet = (140 < normalized.length) ? `${normalized.slice(0, 139)}…` : normalized;
        lines.push(`> ${snippet.replace(/`/g, '\\`')}`);
      }
    }
    // only a plain image shows, a link could be anything and a video doesn't show as a thumbnail
    const image = items.find((item) => item.kinds.length === 1 && item.kinds[0] === 'image');
    return displayReply(context, {
      components: createSelectedMediaClearComponents(message.id, translator),
      description: lines.join('\n'),
      ephemeral: true,
      thumbnail: (image) ? image.url : undefined,
    });
  }
}
