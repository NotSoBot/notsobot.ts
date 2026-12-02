import { Command, CommandClient } from 'detritus-client';

import {
  CommandCategories,
  MediaFSKModes,
  MediaFSKModesToText,
  StatusEmojis,
} from '../../../constants';
import { Formatter, I18n, Parameters, displayReply } from '../../../utils';

import { BaseCommand } from '../basecommand';


export interface CommandArgsBefore {
  mode?: MediaFSKModes,
  text: string,
}

export const COMMAND_NAME = 'fsk';

export default class FSKCommand extends BaseCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      aliases: ['fsk encode', 'modem'],
      args: [
        {
          name: 'mode',
          aliases: ['m'],
          type: Parameters.oneOf({choices: MediaFSKModes, descriptions: MediaFSKModesToText}),
          metadata: {description: 'FSK modem mode: radiosonde (buzzy weather balloon, default), bell202, bell103, rtty'},
        },
      ],
      label: 'text',
      metadata: {
        category: CommandCategories.AUDIO,
        description: 'Encode text into FSK modem audio (`.fsk decode` turns it back into text)',
        examples: [
          `${COMMAND_NAME} hello from the weather balloon`,
          `${COMMAND_NAME} -mode bell202 fast packet message`,
          `${COMMAND_NAME} -mode rtty CQ CQ DE NOTSOBOT`,
        ],
        id: Formatter.Commands.MediaACreateFSK.COMMAND_ID,
        usage: '<text> (-mode <MediaFSKModes>)',
      },
      priority: -1,
      type: Parameters.targetText,
    });
  }

  onBeforeRun(context: Command.Context, args: CommandArgsBefore) {
    return !!args.text;
  }

  async onCancelRun(context: Command.Context, _args: CommandArgsBefore) {
    const { translate } = await I18n.getTranslator(context);
    return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('errors.needs_text')}`});
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaACreateFSK.CommandArgs) {
    return Formatter.Commands.MediaACreateFSK.createMessage(context, args);
  }
}
