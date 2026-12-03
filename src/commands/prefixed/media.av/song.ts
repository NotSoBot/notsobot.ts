import { Command, CommandClient } from 'detritus-client';

import { CommandCategories, StatusEmojis } from '../../../constants';
import { Formatter, I18n, Parameters, displayReply } from '../../../utils';

import { BaseCommand } from '../basecommand';


export interface CommandArgsBefore {
  duration?: number,
  instrumental?: boolean,
  platform?: null | Formatter.Commands.MediaACreateSFX.SFXPlatforms,
  prompt: string,
  seed?: number,
  steps?: number,
}

export const COMMAND_NAME = 'song';

export default class SongCommand extends BaseCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      aliases: ['aimusic', 'genmusic'],
      args: [
        {name: 'duration', aliases: ['d', 'length', 'l', 'seconds', 's'], type: 'float', metadata: {description: 'length in seconds, 5 to 45 (default: 15)'}},
        {
          name: 'platform',
          aliases: ['model', 'provider'],
          metadata: {description: 'stable_audio (free) or elevenlabs (uses NotSoCredits)'},
          type: Parameters.oneOf({
            choices: Formatter.Commands.MediaACreateSFX.SFXPlatforms,
            descriptions: Formatter.Commands.MediaACreateSFX.SFXPlatformsToText,
          }),
        },
        {name: 'instrumental', type: Boolean, metadata: {description: 'force instrumental with no vocals (elevenlabs only)'}},
        {name: 'seed', type: Number, metadata: {description: 'optional seed for reproducible output (stable_audio only)'}},
        {name: 'steps', type: Number, metadata: {description: 'diffusion steps, 4 to 12 (default: 8, stable_audio only)'}},
      ],
      label: 'prompt',
      metadata: {
        category: CommandCategories.AUDIO,
        description: 'Generate an AI music track or loop from a text prompt',
        examples: [
          `${COMMAND_NAME} cozy medieval tavern lute and wooden flute`,
          `${COMMAND_NAME} upbeat chiptune boss battle theme -duration 30`,
          `${COMMAND_NAME} lo-fi rainy night electric piano -duration 20 -platform elevenlabs -instrumental`,
        ],
        id: Formatter.Commands.MediaACreateMusic.COMMAND_ID,
        usage: '<prompt> (-duration <seconds:float>) (-platform <SFXPlatforms>) (-instrumental) (-seed <number>) (-steps <number>)',
      },
      type: Parameters.targetText,
    });
  }

  onBeforeRun(context: Command.Context, args: CommandArgsBefore) {
    return !!args.prompt;
  }

  async onCancelRun(context: Command.Context, _args: CommandArgsBefore) {
    const { translate } = await I18n.getTranslator(context);
    return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('errors.needs_text')}`});
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaACreateMusic.CommandArgs) {
    return Formatter.Commands.MediaACreateMusic.createMessage(context, args);
  }
}
