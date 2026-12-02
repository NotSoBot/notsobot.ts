import { Command, Interaction } from 'detritus-client';

import { mediaIVToolsFax } from '../../../api';
import type { RestOptions } from '../../../api/types';
import { MediaFaxModes } from '../../../constants';
import { DefaultParameters, jobReply } from '../../../utils';
import * as Mediascript from '../mediascript';


export const COMMAND_ID = 'media.iv.tools.fax';
export const IS_PIPEABLE = true;

// the commands page's before/after preview (see `owner.upload.commands`)
export const PREVIEW: RestOptions.CommandPreview = {
  example: 'fax',
  inputs: ['photo'],
  script: [
    'load FILE_1 img',
    'fax img',
    'render img',
  ].join('\n'),
};

export interface CommandArgs {
  mode?: MediaFaxModes,
  url: string,
}

export function createJob(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  return mediaIVToolsFax(context, {
    safe: DefaultParameters.safe(context),
    ...args,
  });
}

export function createMediascript(args: CommandArgs, chain: Mediascript.MediascriptChain) {
  return Mediascript.line('fax', chain.key, {mode: args.mode});
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const response = await createJob(context, args);
  return jobReply(context, response);
}
