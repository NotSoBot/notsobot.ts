import { I18n } from '../../../../../utils';

import { BaseInteractionCommandOptionGroup } from '../../../basecommand';

import { ToolsFaxDecodeCommand } from './decode';
import { ToolsFaxEncodeCommand } from './encode';


export class ToolsFaxGroupCommand extends BaseInteractionCommandOptionGroup {
  description = 'Turn an Image into fax audio or decode fax audio';
  descriptionLocalizations = I18n.localizations('commands.tools.fax.description');
  name = 'fax';
  nameLocalizations = I18n.localizations('commands.tools.fax.name');

  constructor() {
    super({
      options: [
        new ToolsFaxEncodeCommand(),
        new ToolsFaxDecodeCommand(),
      ],
    });
  }
}
