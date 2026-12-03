import { Interaction } from 'detritus-client';
import {
  ApplicationIntegrationTypes,
  InteractionContextTypes,
  Permissions,
} from 'detritus-client/lib/constants';

import { Formatter, Parameters } from '../../../utils';

import { BaseSlashCommand } from '../basecommand';


export default class SongCommand extends BaseSlashCommand {
  description = 'Generate an AI music track or loop from a text prompt';
  metadata = {
    id: Formatter.Commands.MediaACreateMusic.COMMAND_ID,
  };
  name = 'song';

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
          description: 'Describe the music track, instruments, mood, or tempo',
          maxLength: 256,
          required: true,
          value: Parameters.string({maxLength: 256}),
        },
        {
          name: 'duration',
          description: 'Length in seconds, 5 to 45 (Default: 15)',
          maxValue: 45,
          minValue: 5,
          type: 'number',
        },
        {
          name: 'platform',
          description: 'Where it\'s generated, auto ElevenLabs with credits or Stable Audio (free)',
          choices: Formatter.Commands.MediaACreateSFX.SFX_PLATFORM_CHOICES,
        },
        {
          name: 'instrumental',
          description: 'Force instrumental with no vocals (ElevenLabs only)',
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

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaACreateMusic.CommandArgs) {
    return Formatter.Commands.MediaACreateMusic.createMessage(context, args);
  }
}
