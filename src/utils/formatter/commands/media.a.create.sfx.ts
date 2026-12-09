import { Command, Interaction, Structures } from 'detritus-client';
import { InteractionCallbackTypes, MessageComponentButtonStyles } from 'detritus-client/lib/constants';
import { ComponentContext, Components } from 'detritus-client/lib/utils';

import { editUserSettings, fetchPremiumCredits, mediaACreateSFX } from '../../../api';
import { RestResponsesRaw } from '../../../api/types';
import { DiscordEmojis, StatusEmojis } from '../../../constants';
import UserSettingsStore from '../../../stores/usersettings';
import { DefaultParameters, displayReply, mediaReply } from '../../../utils';
import { Confirmer } from '../../confirmer';
import { getTranslator } from '../../i18n';

import { CREDITS_PER_MUSIC_SECOND, CREDITS_PER_SFX_SECOND, formatCreditsAlert } from './credits';


export const COMMAND_ID = 'media.a.create.sfx';
export const AUDIO_PLATFORM_CONFIRM_TIMEOUT = 60 * 1000;

export enum SFXPlatforms {
  STABLE_AUDIO = 'stable_audio',
  ELEVENLABS = 'elevenlabs',
}

export const SFXPlatformsToText: Record<SFXPlatforms, string> = Object.freeze({
  [SFXPlatforms.STABLE_AUDIO]: 'Stable Audio',
  [SFXPlatforms.ELEVENLABS]: 'ElevenLabs',
});

export const SFX_PLATFORM_CHOICES = [
  {name: 'Stable Audio (free)', value: SFXPlatforms.STABLE_AUDIO},
  {name: 'ElevenLabs (uses NotSoCredits)', value: SFXPlatforms.ELEVENLABS},
];

export function sfxCreditCost(duration: number): number {
  return Math.max(1, Math.ceil(Math.round(duration * CREDITS_PER_SFX_SECOND * 1e6) / 1e6));
}

export function musicCreditCost(duration: number): number {
  return Math.max(1, Math.ceil(Math.round(duration * CREDITS_PER_MUSIC_SECOND * 1e6) / 1e6));
}

function hasEnoughUserCredits(credits: RestResponsesRaw.FetchPremiumCredits | null, cost: number): boolean {
  if (!credits) {
    return false;
  }
  // owners have `user: null` (unlimited credits)
  if (!credits.user) {
    return true;
  }
  const available = (credits.user.weekly_left || 0) + (credits.user.rollover_left || 0) + (credits.user.refill_left || 0);
  return available >= cost;
}

export async function replyGeneratedAudio(
  replyContext: Command.Context | Interaction.InteractionContext | ComponentContext,
  commandContext: Command.Context | Interaction.InteractionContext,
  response: RestResponsesRaw.FileResponse,
) {
  if (response.credits_alert) {
    const { language, translate } = await getTranslator(commandContext);
    return mediaReply(replyContext, response, {content: formatCreditsAlert(response.credits_alert, language, translate)});
  }
  return mediaReply(replyContext, response);
}

export async function runWithAudioPlatform(
  context: Command.Context | Interaction.InteractionContext,
  options: {
    cost: number,
    duration: number,
    explicitPlatform?: null | SFXPlatforms,
    kind: 'sfx' | 'music',
    ratePerSecond: number,
    runGenerate: (
      platform: SFXPlatforms,
      replyContext: Command.Context | Interaction.InteractionContext | ComponentContext,
    ) => Promise<Structures.Message | void>,
  },
): Promise<Structures.Message | void> {
  if (options.explicitPlatform) {
    return options.runGenerate(options.explicitPlatform, context);
  }

  const [settings, credits] = await Promise.all([
    UserSettingsStore.getOrFetchByDiscordId(context, context.userId).catch(() => null),
    fetchPremiumCredits(context).catch(() => null),
  ]);

  if (!hasEnoughUserCredits(credits, options.cost)) {
    return options.runGenerate(SFXPlatforms.STABLE_AUDIO, context);
  }

  const preference = settings?.ml_audio_elevenlabs;
  if (preference === true) {
    return options.runGenerate(SFXPlatforms.ELEVENLABS, context);
  }
  if (preference === false) {
    return options.runGenerate(SFXPlatforms.STABLE_AUDIO, context);
  }

  const { language, translate } = await getTranslator(context);
  const confirmer = new Confirmer(context);
  const components = new Components({
    timeout: AUDIO_PLATFORM_CONFIRM_TIMEOUT,
    onTimeout: () => confirmer.expire(async () => {
      try {
        await displayReply(context, {description: translate('audio_gen.timed_out')});
      } catch {

      }
    }),
  });

  components.createButton({
    label: translate('audio_gen.use_elevenlabs'),
    style: MessageComponentButtonStyles.PRIMARY,
    run: async (ctx: ComponentContext) => {
      if (ctx.userId !== context.userId) {
        return ctx.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
      }
      return confirmer.run(ctx, async () => {
        await displayReply(context, {description: `${translate('audio_gen.generating_elevenlabs')} ${DiscordEmojis.TYPING}`}, {replyTo: ctx});
        await editUserSettings(context, context.userId, {mlAudioElevenlabs: true}).catch(() => null);
        return options.runGenerate(SFXPlatforms.ELEVENLABS, ctx);
      });
    },
  });

  components.createButton({
    label: translate('audio_gen.keep_stable_audio'),
    style: MessageComponentButtonStyles.SECONDARY,
    run: async (ctx: ComponentContext) => {
      if (ctx.userId !== context.userId) {
        return ctx.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
      }
      return confirmer.run(ctx, async () => {
        await displayReply(context, {description: `${translate('audio_gen.generating_stable')} ${DiscordEmojis.TYPING}`}, {replyTo: ctx});
        await editUserSettings(context, context.userId, {mlAudioElevenlabs: false}).catch(() => null);
        return options.runGenerate(SFXPlatforms.STABLE_AUDIO, ctx);
      });
    },
  });

  components.createButton({
    label: translate('common.cancel'),
    style: MessageComponentButtonStyles.SECONDARY,
    run: async (ctx: ComponentContext) => {
      if (ctx.userId !== context.userId) {
        return ctx.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
      }
      return confirmer.cancel(ctx, async () => {
        await displayReply(context, {description: translate('audio_gen.canceled')}, {replyTo: ctx});
      });
    },
  });

  const confirmKey = (options.kind === 'music') ? 'audio_gen.confirm_music' : 'audio_gen.confirm_sfx';
  const description = `${StatusEmojis.WARNING} ${translate(confirmKey, {
    cost: options.cost.toLocaleString(language),
    duration: options.duration.toLocaleString(language),
    rate: options.ratePerSecond.toLocaleString(language),
  })}`;
  await displayReply(context, {components, description});
}

export interface CommandArgs {
  duration?: number,
  loop?: boolean,
  platform?: null | SFXPlatforms,
  prompt: string,
  seed?: number,
  steps?: number,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const duration = args.duration ?? 5;
  return runWithAudioPlatform(context, {
    cost: sfxCreditCost(duration),
    duration,
    explicitPlatform: args.platform,
    kind: 'sfx',
    ratePerSecond: CREDITS_PER_SFX_SECOND,
    runGenerate: async (platform, replyContext) => {
      const response = await mediaACreateSFX(context, {
        duration: args.duration,
        loop: args.loop,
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
