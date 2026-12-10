import { Interaction } from 'detritus-client';
import {
  ApplicationIntegrationTypes,
  InteractionContextTypes,
} from 'detritus-client/lib/constants';

import { CommandRatelimits } from '../../../constants';
import { I18n } from '../../../utils';
import { launchEditor, refuseCommandLaunch } from '../../../utils/editoractivity';

import { BaseSlashCommand } from '../basecommand';


export const COMMAND_ID = 'mess-around';


// /mess-around: the Mess Around activity (same launch as the "Mess Around" entry point, opening on the editor-or-games choice)
export default class MessAroundCommand extends BaseSlashCommand {
  description = 'Edit media or play games with friends';
  descriptionLocalizations = I18n.localizations('commands.activity.launch.description');
  metadata = {
    id: COMMAND_ID,
  };
  name = 'mess-around';

  // the launch has to be the interaction's first answer, nothing defers it (`answersItselfFirst`), so the channel checks
  // a defer would have done are made in `run`
  launchesActivity = true;
  triggerLoadingAfter = -1;

  contexts = [
    InteractionContextTypes.GUILD,
    InteractionContextTypes.BOT_DM,
    InteractionContextTypes.PRIVATE_CHANNEL,
  ];
  integrationTypes = [
    ApplicationIntegrationTypes.GUILD_INSTALL,
    ApplicationIntegrationTypes.USER_INSTALL,
  ];

  constructor() {
    super({
      // the launch commands' own bucket (shared with `/editor`, `/games play` and the Launch entry point)
      ratelimits: CommandRatelimits.ACTIVITY,
    });
  }

  async run(context: Interaction.InteractionContext) {
    // the gate: who the activity's open to, an App Channel bound to NotSoBot (it's already open inline), the decoy
    // channel and a channel the server turned NotSoBot off in (an activity would post that it started)
    if (await refuseCommandLaunch(context, 'entry_point')) {
      return;
    }
    await launchEditor(context, {surface: 'entry_point'});
  }
}
