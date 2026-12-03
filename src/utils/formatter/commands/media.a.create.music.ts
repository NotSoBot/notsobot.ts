import { Command, Interaction } from 'detritus-client';

import { mediaACreateMusic } from '../../../api';
import { DefaultParameters } from '../../../utils';

import { CREDITS_PER_MUSIC_SECOND } from './credits';
import {
  SFXPlatforms,
  musicCreditCost,
  replyGeneratedAudio,
  runWithAudioPlatform,
} from './media.a.create.sfx';


export const COMMAND_ID = 'media.a.create.music';

export interface CommandArgs {
  duration?: number,
  instrumental?: boolean,
  platform?: null | SFXPlatforms,
  prompt: string,
  seed?: number,
  steps?: number,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const duration = args.duration ?? 15;
  return runWithAudioPlatform(context, {
    cost: musicCreditCost(duration),
    duration,
    explicitPlatform: args.platform,
    kind: 'music',
    ratePerSecond: CREDITS_PER_MUSIC_SECOND,
    runGenerate: async (platform, replyContext) => {
      const response = await mediaACreateMusic(context, {
        duration: args.duration,
        instrumental: args.instrumental,
        platform,
        prompt: args.prompt,
        safe: DefaultParameters.safe(context),
        seed: args.seed,
        steps: args.steps,
      });
      return replyGeneratedAudio(replyContext, context, response);
    },
  });
}
