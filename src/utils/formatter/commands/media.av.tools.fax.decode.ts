import { Command, Interaction } from 'detritus-client';

import { mediaAVToolsAudioToImage } from '../../../api';
import type { RestOptions } from '../../../api/types';
import { MediaAudioToImageModes } from '../../../constants';
import { DefaultParameters, jobReply } from '../../../utils';
import * as Mediascript from '../mediascript';


export const COMMAND_ID = 'media.av.tools.fax.decode';
export const IS_PIPEABLE = true;

// the commands page's before/after preview (see `owner.upload.commands`)
export const PREVIEW: RestOptions.CommandPreview = {
  example: 'fax decode',
  inputs: ['voice'],
  script: [
    'load FILE_1 img',
    'audiotoimage img mode=fax',
    'render img',
  ].join('\n'),
};

export interface CommandArgs {
  url: string,
}

export function createJob(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  return mediaAVToolsAudioToImage(context, {
    mode: MediaAudioToImageModes.FAX,
    safe: DefaultParameters.safe(context),
    url: args.url,
  });
}

export function createMediascript(_args: CommandArgs, chain: Mediascript.MediascriptChain) {
  return Mediascript.line('audiotoimage', chain.key, {mode: MediaAudioToImageModes.FAX});
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const response = await createJob(context, args);
  return jobReply(context, response);
}
