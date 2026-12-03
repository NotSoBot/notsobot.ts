import { ApplicationIntegrationTypes, InteractionContextTypes } from 'detritus-client/lib/constants';

import { BaseSlashCommand } from '../../basecommand';

import { MusicAutopauseCommand } from './autopause';
import { MusicEffectGroupCommand } from './effect';
import { MusicCrossfadeCommand } from './crossfade';
import { MusicDjGroupCommand } from './dj';
import { MusicDndCommand } from './dnd';
import { MusicFairCommand } from './fair';
import { MusicHistoryCommand } from './history';
import { MusicIdentifyCommand } from './identify';
import { MusicInfoCommand } from './info';
import { MusicLeaveCommand } from './leave';
import { MusicListenCommand } from './listen';
import { MusicLoopCommand } from './loop';
import { MusicPauseCommand } from './pause';
import { MusicPlayCommand } from './play';
import { MusicQueueGroupCommand } from './queue';
import { MusicReplayCommand } from './replay';
import { MusicResumeCommand } from './resume';
import { MusicRulesCommand } from './rules';
import { MusicSeekCommand } from './seek';
import { MusicSkipCommand } from './skip';
import { MusicSpeedCommand } from './speed';
import { MusicStatsCommand } from './stats';
import { MusicStayCommand } from './stay';
import { MusicStopCommand } from './stop';
import { MusicVoteGroupCommand } from './vote';
import { MusicVolumeCommand } from './volume';


// servers only (the bot has to be in the voice channel's server), for everyone. 24/7 and the bigger queue are premium
// server perks (or `MUSIC_ACCESS`), the api checks. So are effects, the volume and the speed, `music effect`,
// `music volume` and `music speed` check the api's `premium`
export default class MusicCommand extends BaseSlashCommand {
  description = 'Play music in your voice channel';
  name = 'music';

  contexts = [
    InteractionContextTypes.GUILD,
  ];
  integrationTypes = [
    ApplicationIntegrationTypes.GUILD_INSTALL,
  ];

  constructor() {
    super({
      options: [
        new MusicStayCommand(),
        new MusicAutopauseCommand(),
        new MusicEffectGroupCommand(),
        new MusicCrossfadeCommand(),
        new MusicDjGroupCommand(),
        new MusicDndCommand(),
        new MusicFairCommand(),
        new MusicHistoryCommand(),
        new MusicIdentifyCommand(),
        new MusicInfoCommand(),
        new MusicLeaveCommand(),
        new MusicListenCommand(),
        new MusicLoopCommand(),
        new MusicPauseCommand(),
        new MusicPlayCommand(),
        new MusicQueueGroupCommand(),
        new MusicReplayCommand(),
        new MusicResumeCommand(),
        new MusicRulesCommand(),
        new MusicSeekCommand(),
        new MusicSkipCommand(),
        new MusicSpeedCommand(),
        new MusicStatsCommand(),
        new MusicStopCommand(),
        new MusicVoteGroupCommand(),
        new MusicVolumeCommand(),
      ],
    });
  }

}
