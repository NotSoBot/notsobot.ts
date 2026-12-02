import { Interaction } from 'detritus-client';

import { MediaFaxModes, MediaFaxModesToText } from '../../../../../constants';
import { Formatter, I18n, Parameters } from '../../../../../utils';

import { BaseInteractionImageCommandOption } from '../../../basecommand';


export class ToolsFaxEncodeCommand extends BaseInteractionImageCommandOption {
  description = 'Turn an Image into fax audio';
  descriptionLocalizations = I18n.localizations('commands.tools.fax.encode.description');
  metadata = {
    id: Formatter.Commands.MediaIVToolsFax.COMMAND_ID,
  };
  name = 'encode';
  nameLocalizations = I18n.localizations('commands.tools.fax.encode.name');

  constructor() {
    super({
      options: [
        {
          name: 'mode',
          description: `Fax mode (Default: ${MediaFaxModesToText[MediaFaxModes.PHONE]})`,
          ...I18n.optionLocalizations('commands.tools.fax.encode.mode'),
          choices: Parameters.Slash.oneOf({
            choices: MediaFaxModes,
            descriptions: MediaFaxModesToText,
            defaultChoice: MediaFaxModes.PHONE,
            localizationKey: 'choices.media_fax_modes',
            doNotSort: true,
          }),
        },
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaIVToolsFax.CommandArgs) {
    return Formatter.Commands.MediaIVToolsFax.createMessage(context, args);
  }
}
