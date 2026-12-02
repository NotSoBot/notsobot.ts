import { Interaction } from 'detritus-client';

import { MediaFSKModes, MediaFSKModesToText } from '../../../../../constants';
import { Formatter, I18n, Parameters } from '../../../../../utils';

import { BaseInteractionAudioOrVideoCommandOption } from '../../../basecommand';


export class ToolsFSKDecodeCommand extends BaseInteractionAudioOrVideoCommandOption {
  description = 'Decode FSK modem audio back into text';
  descriptionLocalizations = I18n.localizations('commands.tools.fsk.decode.description');
  metadata = {
    id: Formatter.Commands.MediaAVToolsFSKDecode.COMMAND_ID,
  };
  name = 'decode';
  nameLocalizations = I18n.localizations('commands.tools.fsk.decode.name');

  constructor() {
    super({
      options: [
        {
          name: 'mode',
          description: 'FSK modem mode to decode as (auto-detected when left out)',
          ...I18n.optionLocalizations('commands.tools.fsk.decode.mode'),
          choices: Parameters.Slash.oneOf({
            choices: MediaFSKModes,
            descriptions: MediaFSKModesToText,
            localizationKey: 'choices.media_fsk_modes',
            doNotSort: true,
          }),
        },
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaAVToolsFSKDecode.CommandArgs) {
    return Formatter.Commands.MediaAVToolsFSKDecode.createMessage(context, args);
  }
}
