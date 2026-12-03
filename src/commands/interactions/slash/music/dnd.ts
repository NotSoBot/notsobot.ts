import { Interaction } from 'detritus-client';

import { Formatter } from '../../../../utils';

import { BaseInteractionCommandOption } from '../../basecommand';


export class MusicDndCommand extends BaseInteractionCommandOption {
  description = 'Toggle D&D / Tabletop audio mode (pauses normal music & TTS)';
  metadata = {
    id: Formatter.Commands.MusicDnd.COMMAND_ID,
  };
  name = 'dnd';

  constructor() {
    super({
      options: [
        {
          name: 'mode',
          description: 'Turn D&D mode on or off (toggles by default)',
          choices: [
            {name: 'on', value: 'on'},
            {name: 'off', value: 'off'},
            {name: 'status', value: 'status'},
          ],
        },
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MusicDnd.CommandArgs) {
    return Formatter.Commands.MusicDnd.createMessage(context, args);
  }
}
