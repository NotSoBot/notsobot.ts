import { Interaction } from 'detritus-client';
import {
  ApplicationCommandOptionTypes,
  ApplicationIntegrationTypes,
  InteractionContextTypes,
} from 'detritus-client/lib/constants';

import { getCommandGateMessage } from '../../../commandresults';
import { CommandCategories } from '../../../constants';
import { Formatter, displayReply } from '../../../utils';

import { BaseSlashCommand } from '../basecommand';
import { REALM_TABLE_OWNERS_ONLY_BETA } from './character';


export default class RollCommand extends BaseSlashCommand {
  description = 'Roll 5e dice expressions (Owner Beta; e.g. 1d20+5, 4d6kh3)';
  metadata = {
    category: CommandCategories.GAMES,
    id: Formatter.Commands.ToolsRoll.COMMAND_ID,
  };
  name = 'roll';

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
    super({
      options: [
        {
          name: 'expression',
          description: 'Dice expression to roll (e.g. 1d20+7, 4d6kh3, 1d8+4[slashing])',
          required: true,
          type: ApplicationCommandOptionTypes.STRING,
        },
        {
          name: 'mode',
          description: 'Roll normal, with advantage, or with disadvantage',
          choices: [
            {name: 'Normal', value: 'normal'},
            {name: 'Advantage', value: 'adv'},
            {name: 'Disadvantage', value: 'dis'},
          ],
          type: ApplicationCommandOptionTypes.STRING,
        },
        {
          name: 'crit',
          description: 'Double damage dice for a critical hit',
          type: ApplicationCommandOptionTypes.BOOLEAN,
        },
        {
          name: 'label',
          description: 'Optional action label shown in the roll card',
          type: ApplicationCommandOptionTypes.STRING,
        },
        {
          name: 'private',
          description: 'Send the roll result ephemerally (only visible to you)',
          type: ApplicationCommandOptionTypes.BOOLEAN,
        },
      ],
    });
  }

  onBefore(context: Interaction.InteractionContext): Promise<boolean> | boolean {
    if (REALM_TABLE_OWNERS_ONLY_BETA && !context.user.isClientOwner) {
      return false;
    }
    return super.onBefore(context);
  }

  onCancel(context: Interaction.InteractionContext) {
    if (getCommandGateMessage(context)) {
      return super.onCancel(context);
    }
    return displayReply(context, {
      description: '5e dice rolling (/roll) is currently in owner-only beta.',
      ephemeral: true,
    });
  }

  async run(
    context: Interaction.InteractionContext,
    args: Formatter.Commands.ToolsRoll.CommandArgs,
  ) {
    return Formatter.Commands.ToolsRoll.createMessage(context, args);
  }
}
