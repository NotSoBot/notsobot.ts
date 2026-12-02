import { Command, Interaction } from 'detritus-client';

import { mediaACreateFSK } from '../../../api';
import type { RestOptions } from '../../../api/types';
import { MediaFSKModes } from '../../../constants';
import { DefaultParameters, jobReply } from '../../../utils';


export const COMMAND_ID = 'media.a.create.fsk';

// the commands page's before/after preview (see `owner.upload.commands`)
export const PREVIEW: RestOptions.CommandPreview = {
  example: 'fsk hello world',
  inputs: [],
  script: [
    'fsk audio hello world',
    'render audio',
  ].join('\n'),
};

export interface CommandArgs {
  mode?: MediaFSKModes,
  text: string,
}

export function createJob(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  return mediaACreateFSK(context, {
    mode: args.mode,
    safe: DefaultParameters.safe(context),
    text: args.text,
  });
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const job = await createJob(context, args);
  return jobReply(context, job);
}
