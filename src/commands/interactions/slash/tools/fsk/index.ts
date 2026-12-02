import { I18n } from '../../../../../utils';

import { BaseInteractionCommandOptionGroup } from '../../../basecommand';

import { ToolsFSKDecodeCommand } from './decode';
import { ToolsFSKEncodeCommand } from './encode';


export class ToolsFSKGroupCommand extends BaseInteractionCommandOptionGroup {
  description = 'Encode text to FSK audio or decode FSK audio to text';
  descriptionLocalizations = I18n.localizations('commands.tools.fsk.description');
  name = 'fsk';
  nameLocalizations = I18n.localizations('commands.tools.fsk.name');

  constructor() {
    super({
      options: [
        new ToolsFSKEncodeCommand(),
        new ToolsFSKDecodeCommand(),
      ],
    });
  }
}
