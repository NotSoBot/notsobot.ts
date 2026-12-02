import { Command, CommandClient } from 'detritus-client';

import { CommandCategories, MediaFaxModes, MediaFaxModesToText } from '../../../constants';
import { Formatter, Parameters } from '../../../utils';

import { BaseImageCommand } from '../basecommand';


export const COMMAND_NAME = 'fax';

export default class FaxCommand extends BaseImageCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      aliases: ['fax encode', 'wefax', 'radiofax'],
      args: [
        {
          name: 'mode',
          aliases: ['m'],
          type: Parameters.oneOf({choices: MediaFaxModes, descriptions: MediaFaxModesToText}),
          metadata: {description: 'phone (classic telephone fax sound, default), wefax120, or wefax240 (WMO radiofax)'},
        },
      ],
      metadata: {
        category: CommandCategories.AUDIO,
        description: 'Turn an Image into fax audio (`.fax decode`, `.unfax`, or `.convert <audio> png` turns it back into the picture)',
        examples: [
          COMMAND_NAME,
          `${COMMAND_NAME} https://cdn.nsb.gg/assets/samples/photo.jpg`,
          `${COMMAND_NAME} https://cdn.nsb.gg/assets/samples/photo.jpg -mode wefax240`,
        ],
        id: Formatter.Commands.MediaIVToolsFax.COMMAND_ID,
        usage: '?<emoji,user:id|mention|name,url> (-mode <MediaFaxModes>)',
      },
      priority: -1,
    });
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaIVToolsFax.CommandArgs) {
    return Formatter.Commands.MediaIVToolsFax.createMessage(context, args);
  }
}
