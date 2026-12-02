import { Interaction } from 'detritus-client';

import { Formatter, I18n } from '../../../../../utils';

import { BaseInteractionAudioOrVideoCommandOption } from '../../../basecommand';


export class ToolsFaxDecodeCommand extends BaseInteractionAudioOrVideoCommandOption {
  description = 'Decode fax audio back into an Image';
  descriptionLocalizations = I18n.localizations('commands.tools.fax.decode.description');
  metadata = {
    id: Formatter.Commands.MediaAVToolsFaxDecode.COMMAND_ID,
  };
  name = 'decode';
  nameLocalizations = I18n.localizations('commands.tools.fax.decode.name');

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaAVToolsFaxDecode.CommandArgs) {
    return Formatter.Commands.MediaAVToolsFaxDecode.createMessage(context, args);
  }
}
