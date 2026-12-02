import { Interaction } from 'detritus-client';

import { MediaFSKModes, MediaFSKModesToText } from '../../../../../constants';
import { Formatter, I18n, Parameters } from '../../../../../utils';

import { BaseInteractionCommandOption } from '../../../basecommand';


export class ToolsFSKEncodeCommand extends BaseInteractionCommandOption {
  description = 'Encode text into FSK modem audio';
  descriptionLocalizations = I18n.localizations('commands.tools.fsk.encode.description');
  metadata = {
    id: Formatter.Commands.MediaACreateFSK.COMMAND_ID,
  };
  name = 'encode';
  nameLocalizations = I18n.localizations('commands.tools.fsk.encode.name');

  constructor() {
    super({
      options: [
        {
          name: 'text',
          description: 'Text to encode into FSK audio',
          ...I18n.optionLocalizations('commands.tools.fsk.encode.text'),
          maxLength: 2000,
          required: true,
        },
        {
          name: 'mode',
          description: `FSK modem mode (Default: ${MediaFSKModesToText[MediaFSKModes.RADIOSONDE]})`,
          ...I18n.optionLocalizations('commands.tools.fsk.encode.mode'),
          choices: Parameters.Slash.oneOf({
            choices: MediaFSKModes,
            descriptions: MediaFSKModesToText,
            defaultChoice: MediaFSKModes.RADIOSONDE,
            localizationKey: 'choices.media_fsk_modes',
            doNotSort: true,
          }),
        },
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaACreateFSK.CommandArgs) {
    return Formatter.Commands.MediaACreateFSK.createMessage(context, args);
  }
}
