import { Command, CommandClient } from 'detritus-client';

import { CommandCategories } from '../../../constants';
import { Formatter } from '../../../utils';

import { BaseAudioOrVideoCommand } from '../basecommand';


export const COMMAND_NAME = 'fax decode';

export default class FaxDecodeCommand extends BaseAudioOrVideoCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      aliases: ['unfax', 'defax', 'wefax decode'],
      metadata: {
        category: CommandCategories.AUDIO,
        description: 'Decode a phone fax or WEFAX radiofax audio signal back into a picture',
        examples: [
          COMMAND_NAME,
        ],
        id: Formatter.Commands.MediaAVToolsFaxDecode.COMMAND_ID,
        usage: '?<emoji,user:id|mention|name,url>',
      },
    });
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaAVToolsFaxDecode.CommandArgs) {
    return Formatter.Commands.MediaAVToolsFaxDecode.createMessage(context, args);
  }
}
