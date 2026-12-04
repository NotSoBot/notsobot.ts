import { Interaction } from 'detritus-client';
import { ApplicationIntegrationTypes, InteractionContextTypes } from 'detritus-client/lib/constants';

import { Formatter } from '../../../utils';

import { BaseSlashCommand } from '../basecommand';


// split out of /music, which is at Discord's 25 subcommand cap, the id stays `music.dnd`
export default class MusicTabletopCommand extends BaseSlashCommand {
  description = 'Toggle Tabletop audio mode (pauses normal music & TTS)';
  metadata = {
    id: Formatter.Commands.MusicDnd.COMMAND_ID,
  };
  name = 'music-tabletop';

  contexts = [
    InteractionContextTypes.GUILD,
  ];
  integrationTypes = [
    ApplicationIntegrationTypes.GUILD_INSTALL,
  ];

  constructor() {
    super({
      options: [
        {
          name: 'mode',
          description: 'Turn Tabletop mode on or off (toggles by default)',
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
