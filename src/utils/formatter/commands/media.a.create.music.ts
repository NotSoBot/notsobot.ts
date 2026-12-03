import { Command, Interaction } from 'detritus-client';

import { mediaACreateMusic } from '../../../api';
import { DefaultParameters, mediaReply } from '../../../utils';


export const COMMAND_ID = 'media.a.create.music';

export interface CommandArgs {
  duration?: number,
  prompt: string,
  seed?: number,
  steps?: number,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const response = await mediaACreateMusic(context, {
    duration: args.duration,
    prompt: args.prompt,
    safe: DefaultParameters.safe(context),
    seed: args.seed,
    steps: args.steps,
  });
  return mediaReply(context, response);
}
