import { Interaction } from 'detritus-client';
import {
  ApplicationIntegrationTypes,
  InteractionContextTypes,
} from 'detritus-client/lib/constants';

import { CommandRatelimits } from '../../../../constants';
import {
  DiscordLinkError,
  Formatter,
  I18n,
  displayReply,
  findMediaUrlInMessages,
  getOrFetchRealUrl,
} from '../../../../utils';

import { BaseContextMenuMessageCommand, ContextMenuMessageArgs } from '../../basecommand';


export interface DownloadCommandArgsBefore extends ContextMenuMessageArgs {
  // why a message link in the message can't be used (the user can't read it, it has no media)
  error?: string,
  url?: string | null,
}

export interface DownloadCommandArgs extends ContextMenuMessageArgs {
  url: string,
}

export const COMMAND_NAME = 'Download';

export default class DownloadCommand extends BaseContextMenuMessageCommand {
  metadata = {
    id: Formatter.Commands.ToolsDownload.COMMAND_ID,
  };
  name = COMMAND_NAME;
  nameLocalizations = I18n.localizations('commands.context.download.name');

  contexts = [
    InteractionContextTypes.GUILD,
    InteractionContextTypes.BOT_DM,
    InteractionContextTypes.PRIVATE_CHANNEL,
  ];
  integrationTypes = [
    ApplicationIntegrationTypes.GUILD_INSTALL,
    ApplicationIntegrationTypes.USER_INSTALL,
  ];

  constructor() {
    super({ratelimits: CommandRatelimits.BROWSER});
  }

  async onBeforeRun(context: Interaction.InteractionContext, args: DownloadCommandArgsBefore) {
	args.url = findMediaUrlInMessages([args.message], undefined, undefined, false);
    if (args.url) {
      // the message's text can be a message link, an error here would leave the interaction unanswered
      try {
        args.url = await getOrFetchRealUrl(context, args.url);
      } catch(error) {
        if (!(error instanceof DiscordLinkError)) {
          throw error;
        }
        args.error = error.message;
        args.url = null;
      }
    }
    return !!args.url;
  }

  async onCancelRun(context: Interaction.InteractionContext, args: DownloadCommandArgsBefore) {
    const { translate } = await I18n.getTranslator(context);
    const description = args.error || translate('commands.context.download.no_media');
    return displayReply(context, {description, ephemeral: true});
  }

  async onRunError(context: Interaction.InteractionContext, args: Interaction.ParsedArgs, error: any) {
    await Formatter.Commands.ToolsDownload.withInteractionDeadline(context, () => super.onRunError(context, args, error));
  }

  async run(context: Interaction.InteractionContext, args: DownloadCommandArgs) {
    // job/media replies have no ephemeral option, defer as ephemeral first so every edit after it (the thinking text,
    // then the media) stays ephemeral like the other message context menus
    await this.onLoadingTrigger(context);
    return Formatter.Commands.ToolsDownload.createMessage(context, {
      url: args.url,
    });
  }
}
