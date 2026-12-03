import { Command, CommandClient } from 'detritus-client';

import { CommandCategories, StatusEmojis } from '../../../constants';
import { Formatter, I18n, Parameters, displayReply } from '../../../utils';

import { BaseCommand } from '../basecommand';


export interface CommandArgsBefore {
  duration?: number,
  loop?: boolean,
  platform?: null | Formatter.Commands.MediaACreateSFX.SFXPlatforms,
  prompt: string,
  seed?: number,
  steps?: number,
}

export const COMMAND_NAME = 'sfx';

export default class SFXCommand extends BaseCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      aliases: ['soundeffect', 'gensfx', 'genaudio'],
      args: [
        {name: 'duration', aliases: ['d', 'length', 'l', 'seconds', 's'], type: 'float', metadata: {description: 'length in seconds, 1 to 30 (default: 5)'}},
        {
          name: 'platform',
          aliases: ['model', 'provider'],
          metadata: {description: 'stable_audio (free, the default) or elevenlabs (uses NotSoCredits)'},
          type: Parameters.oneOf({
            choices: Formatter.Commands.MediaACreateSFX.SFXPlatforms,
            descriptions: Formatter.Commands.MediaACreateSFX.SFXPlatformsToText,
          }),
        },
        {name: 'loop', type: Boolean, metadata: {description: 'seamless loop (elevenlabs only)'}},
        {name: 'seed', type: Number, metadata: {description: 'optional seed for reproducible output (stable_audio only)'}},
        {name: 'steps', type: Number, metadata: {description: 'diffusion steps, 4 to 12 (default: 8, stable_audio only)'}},
      ],
      label: 'prompt',
      metadata: {
        category: CommandCategories.AUDIO,
        description: 'Generate an AI sound effect or ambience clip from a text prompt',
        examples: [
          `${COMMAND_NAME} dramatic thunderclap in heavy rain`,
          `${COMMAND_NAME} crackling medieval tavern fireplace -duration 15`,
          `${COMMAND_NAME} metallic sword unsheathe -duration 3 -platform elevenlabs`,
        ],
        id: Formatter.Commands.MediaACreateSFX.COMMAND_ID,
        usage: '<prompt> (-duration <seconds:float>) (-platform <SFXPlatforms>) (-loop) (-seed <number>) (-steps <number>)',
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

  async run(context: Command.Context, args: Formatter.Commands.MediaACreateSFX.CommandArgs) {
    return Formatter.Commands.MediaACreateSFX.createMessage(context, args);
  }
}
