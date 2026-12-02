import { Command, CommandClient } from 'detritus-client';

import { CommandCategories, MediaFSKModes, MediaFSKModesToText } from '../../../constants';
import { Formatter, Parameters } from '../../../utils';

import { BaseAudioOrVideoCommand } from '../basecommand';


export const COMMAND_NAME = 'fsk decode';

export default class FSKDecodeCommand extends BaseAudioOrVideoCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      aliases: ['unfsk', 'modem decode'],
      args: [
        {
          name: 'mode',
          aliases: ['m'],
          type: Parameters.oneOf({choices: MediaFSKModes, descriptions: MediaFSKModesToText}),
          metadata: {description: 'FSK modem mode to decode as (auto-detected when left out)'},
        },
      ],
      metadata: {
        category: CommandCategories.AUDIO,
        description: 'Decode FSK modem audio (from `.fsk` or external tools like minimodem) back into text',
        examples: [
          COMMAND_NAME,
          `${COMMAND_NAME} -mode bell202`,
        ],
        id: Formatter.Commands.MediaAVToolsFSKDecode.COMMAND_ID,
        usage: '?<emoji,user:id|mention|name,url> (-mode <MediaFSKModes>)',
      },
    });
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaAVToolsFSKDecode.CommandArgs) {
    return Formatter.Commands.MediaAVToolsFSKDecode.createMessage(context, args);
  }
}
