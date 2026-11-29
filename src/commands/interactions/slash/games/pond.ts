import { Interaction, Structures } from 'detritus-client';
import { ApplicationCommandOptionTypes } from 'detritus-client/lib/constants';

import { StatusEmojis } from '../../../../constants';
import { DefaultParameters, Formatter, I18n, displayReply } from '../../../../utils';

import { BaseInteractionCommandOption } from '../../basecommand';


// someone's Pip's Pond (notsogames.com and the Activity), and this server's wetland
export class GamesPondCommand extends BaseInteractionCommandOption {
  description = 'See someone\'s Pip\'s Pond and this server\'s wetland';
  descriptionLocalizations = I18n.localizations('commands.games.pond.description');
  metadata = {
    id: Formatter.Commands.GamesPond.COMMAND_ID,
  };
  name = 'pond';
  nameLocalizations = I18n.localizations('commands.games.pond.name');

  constructor() {
    super({
      options: [
        {
          name: 'user',
          description: 'Whose pond to show (Default: You)',
          ...I18n.optionLocalizations('commands.games.pond.user'),
          default: DefaultParameters.author,
          type: ApplicationCommandOptionTypes.USER,
        },
      ],
    });
  }

  onBeforeRun(context: Interaction.InteractionContext, args: {user: Structures.Member | Structures.User | null}) {
    return !!args.user;
  }

  async onCancelRun(context: Interaction.InteractionContext, args: {user: Structures.Member | Structures.User | null}) {
    const { translate } = await I18n.getTranslator(context);
    return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('errors.user_not_found')}`, ephemeral: true});
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.GamesPond.CommandArgs) {
    return Formatter.Commands.GamesPond.createMessage(context, args);
  }
}
