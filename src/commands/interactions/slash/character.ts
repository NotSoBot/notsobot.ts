import { Interaction } from 'detritus-client';
import {
  ApplicationCommandOptionTypes,
  ApplicationIntegrationTypes,
  InteractionContextTypes,
} from 'detritus-client/lib/constants';

import { getCommandGateMessage } from '../../../commandresults';
import { CommandCategories, CommandRatelimits } from '../../../constants';
import { Formatter, displayReply } from '../../../utils';

import { BaseInteractionCommand, BaseInteractionCommandOption, BaseSlashCommand } from '../basecommand';


export const REALM_TABLE_OWNERS_ONLY_BETA = true;


class OwnerBetaCharacterOption extends BaseInteractionCommandOption {
  onBefore(context: Interaction.InteractionContext): Promise<boolean> | boolean {
    if (REALM_TABLE_OWNERS_ONLY_BETA && !context.user.isClientOwner) {
      return false;
    }
    return BaseInteractionCommand.prototype.onBefore.call(this as any, context);
  }

  onCancel(context: Interaction.InteractionContext) {
    if (getCommandGateMessage(context)) {
      return BaseInteractionCommand.prototype.onCancel.call(this as any, context);
    }
    return displayReply(context, {
      description: 'Character Vault (/character) is currently in owner-only beta.',
      ephemeral: true,
    });
  }
}


class CharacterViewCommand extends OwnerBetaCharacterOption {
  description = 'Inspect your active hero summary, AC, HP, passive senses, and weapons';
  metadata = {
    category: CommandCategories.GAMES,
    id: Formatter.Commands.GamesCharacter.COMMAND_ID,
  };
  name = 'view';

  constructor() {
    super({
      options: [
        {
          name: 'character',
          description: 'Character name or ID (defaults to your most recently updated hero)',
          type: ApplicationCommandOptionTypes.STRING,
        },
      ],
      ratelimits: CommandRatelimits.ACTIVITY,
    });
  }

  async run(context: Interaction.InteractionContext, args: {character?: string}) {
    return Formatter.Commands.GamesCharacter.viewMessage(context, args);
  }
}


class CharacterListCommand extends OwnerBetaCharacterOption {
  description = 'List all characters in your NotSoBot vault';
  metadata = {
    category: CommandCategories.GAMES,
    id: Formatter.Commands.GamesCharacter.COMMAND_ID,
  };
  name = 'list';

  constructor() {
    super({
      ratelimits: CommandRatelimits.ACTIVITY,
    });
  }

  async run(context: Interaction.InteractionContext) {
    return Formatter.Commands.GamesCharacter.listMessage(context);
  }
}


class CharacterRollCommand extends OwnerBetaCharacterOption {
  description = 'Roll an initiative, skill, save, weapon attack, or spell directly from your character sheet';
  metadata = {
    category: CommandCategories.GAMES,
    id: Formatter.Commands.GamesCharacter.COMMAND_ID,
  };
  name = 'roll';

  constructor() {
    super({
      options: [
        {
          name: 'action_type',
          description: 'What to roll from your character sheet',
          required: true,
          choices: [
            {name: 'Initiative', value: 'initiative'},
            {name: 'Skill Check', value: 'skill'},
            {name: 'Saving Throw', value: 'save'},
            {name: 'Ability Check', value: 'ability'},
            {name: 'Weapon Attack', value: 'weapon'},
            {name: 'Spell Cast', value: 'spell'},
          ],
          type: ApplicationCommandOptionTypes.STRING,
        },
        {
          name: 'target',
          description: 'Skill, ability, weapon ID, or spell ID (e.g. perception, dex, longsword, fireball)',
          type: ApplicationCommandOptionTypes.STRING,
        },
        {
          name: 'mode',
          description: 'Roll mode',
          choices: [
            {name: 'Normal', value: 'normal'},
            {name: 'Advantage', value: 'adv'},
            {name: 'Disadvantage', value: 'dis'},
          ],
          type: ApplicationCommandOptionTypes.STRING,
        },
        {
          name: 'character',
          description: 'Character name or ID',
          type: ApplicationCommandOptionTypes.STRING,
        },
      ],
      ratelimits: CommandRatelimits.ACTIVITY,
    });
  }

  async run(
    context: Interaction.InteractionContext,
    args: Interaction.ParsedArgs,
  ) {
    return Formatter.Commands.GamesCharacter.rollMessage(context, args as {
      action_type: 'initiative' | 'ability' | 'save' | 'skill' | 'weapon' | 'spell',
      character?: string,
      mode?: 'normal' | 'adv' | 'dis',
      target?: string,
    });
  }
}


export default class CharacterGroupCommand extends BaseSlashCommand {
  description = 'View and roll directly from your 5e SRD Character Vault (Owner Beta)';
  name = 'character';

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
        new CharacterViewCommand(),
        new CharacterListCommand(),
        new CharacterRollCommand(),
      ],
    });
  }
}
