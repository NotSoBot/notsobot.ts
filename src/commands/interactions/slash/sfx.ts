import { Interaction } from 'detritus-client';
import {
  ApplicationIntegrationTypes,
  InteractionContextTypes,
  Permissions,
} from 'detritus-client/lib/constants';

import { Formatter, Parameters } from '../../../utils';

import { BaseSlashCommand } from '../basecommand';


export default class SFXCommand extends BaseSlashCommand {
  description = 'Generate an AI sound effect or ambience clip from a text prompt';
  metadata = {
    id: Formatter.Commands.MediaACreateSFX.COMMAND_ID,
  };
  name = 'sfx';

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
      permissions: [Permissions.ATTACH_FILES],
      options: [
        {
          name: 'prompt',
          description: 'Describe the sound effect or ambience to generate',
          maxLength: 256,
          required: true,
          value: Parameters.string({maxLength: 256}),
        },
        {
          name: 'duration',
          description: 'Length in seconds, 1 to 30 (Default: 5)',
          maxValue: 30,
          minValue: 1,
          type: 'number',
        },
        {
          name: 'platform',
          description: 'Where it\'s generated, Stable Audio (free) by default',
          choices: Formatter.Commands.MediaACreateSFX.SFX_PLATFORM_CHOICES,
        },
        {
          name: 'loop',
          description: 'Create a seamless loop (ElevenLabs only)',
          type: Boolean,
        },
        {
          name: 'seed',
          description: 'Optional seed for reproducible output (Stable Audio only)',
          maxValue: 2147483647,
          minValue: 0,
          type: Number,
        },
        {
          name: 'steps',
          description: 'Diffusion steps, 4 to 12 (Default: 8, Stable Audio only)',
          maxValue: 12,
          minValue: 4,
          type: Number,
        },
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaACreateSFX.CommandArgs) {
    return Formatter.Commands.MediaACreateSFX.createMessage(context, args);
  }
}
