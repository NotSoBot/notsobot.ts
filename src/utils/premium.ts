import { Collections, Command, Interaction } from 'detritus-client';
import { Endpoints } from 'detritus-client-rest';
import { Markup } from 'detritus-client/lib/utils';

import { UserFull } from '../api/structures/user';
import { getContextCommandId } from '../sentry';
import UserStore from '../stores/users';
import { UpsellFeatures, recordUpsell } from '../usageevents';
import { DiscordEmojis, DiscordSkuIds, UserFlags, UserPremiumTypes } from '../constants';


export type PremiumTier = 'max' | 'plus' | 'premium';


// upsells for when a free (or lower tier) user hits something premium raises: the tier's name in the text becomes a link
// to its page in our store tab. not discord's premium button style, it doesn't render on mobile

// what each tier is called on its store page, the same in every language
const PREMIUM_SKU_NAMES: Record<DiscordSkuIds, string> = Object.freeze({
  [DiscordSkuIds.USER_NOTSOPREMIUM]: 'NotSoPremium',
  [DiscordSkuIds.USER_NOTSOPREMIUM_PLUS]: 'NotSoPremium Plus',
  [DiscordSkuIds.USER_NOTSOPREMIUM_MAX]: 'NotSoPremium Max',
});

export function getPremiumSkuName(skuId: DiscordSkuIds): string {
  return PREMIUM_SKU_NAMES[skuId];
}

// the api names tiers like this in error metadata (`premium_tier`, a PREMIUM_REQUIRED's `tier`)
const PREMIUM_TIER_SKUS: Record<string, DiscordSkuIds> = Object.freeze({
  max: DiscordSkuIds.USER_NOTSOPREMIUM_MAX,
  plus: DiscordSkuIds.USER_NOTSOPREMIUM_PLUS,
  premium: DiscordSkuIds.USER_NOTSOPREMIUM,
  premium_plus: DiscordSkuIds.USER_NOTSOPREMIUM_PLUS,
  premium_max: DiscordSkuIds.USER_NOTSOPREMIUM_MAX,
  // what an api from before the 2026-11-12 rename to Max sends, kept while the two are deployed apart
  premium_plus_ai: DiscordSkuIds.USER_NOTSOPREMIUM_MAX,
});

export function getPremiumSkuFromTier(tier: unknown): DiscordSkuIds | null {
  return (typeof(tier) === 'string' && Object.prototype.hasOwnProperty.call(PREMIUM_TIER_SKUS, tier)) ? PREMIUM_TIER_SKUS[tier] : null;
}

export function getPremiumTierFromType(premiumType: UserPremiumTypes, flags: number = 0): PremiumTier | null {
  if (
    ((flags & UserFlags.OWNER) === UserFlags.OWNER) ||
    (premiumType === UserPremiumTypes.PREMIUM_FREE) ||
    (premiumType === UserPremiumTypes.PREMIUM_MAX)
  ) {
    return 'max';
  }
  if (premiumType === UserPremiumTypes.PREMIUM_PLUS) {
    return 'plus';
  }
  if (premiumType === UserPremiumTypes.PREMIUM) {
    return 'premium';
  }
  return null;
}

export function normalizePremiumTier(tier: unknown): PremiumTier | null {
  switch (tier) {
    case 'max':
    case 'premium_max':
    case 'premium_plus_ai':
      return 'max';
    case 'plus':
    case 'premium_plus':
      return 'plus';
    case 'premium':
      return 'premium';
  }
  return null;
}

export function getPremiumEmojiFromTier(tier: unknown): string {
  switch (normalizePremiumTier(tier)) {
    case 'max': return DiscordEmojis.NOTSOPREMIUM.MAX;
    case 'plus': return DiscordEmojis.NOTSOPREMIUM.PLUS;
    case 'premium': return DiscordEmojis.NOTSOPREMIUM.PREMIUM;
  }
  return '';
}

export function formatPremiumBadge(tier: unknown): string {
  return getPremiumEmojiFromTier(tier);
}

export function formatPremiumTierLink(context: {applicationId: string}, tier: unknown): string {
  const skuId = getPremiumSkuFromTier(tier);
  if (!skuId) {
    return '';
  }
  const emoji = getPremiumEmojiFromTier(tier);
  const link = Markup.url(getPremiumSkuName(skuId), `<${getPremiumStoreUrl(context, skuId)}>`);
  return (emoji) ? `${emoji} ${link}` : link;
}

export function getServerPremiumTier(users: Array<UserFull>): 'max' | 'plus' | null {
  let hasPlus = false;
  for (let user of users) {
    if (user.isPremiumMax) {
      return 'max';
    }
    if (user.isPremiumPlus) {
      hasPlus = true;
    }
  }
  return (hasPlus) ? 'plus' : null;
}

// the tier a user's premium type is sold as, null without any. PREMIUM_FREE is given by hand and has every perk, so it's
// the top one
export function getPremiumSkuFromType(premiumType: UserPremiumTypes): DiscordSkuIds | null {
  switch (premiumType) {
    case UserPremiumTypes.PREMIUM: return DiscordSkuIds.USER_NOTSOPREMIUM;
    case UserPremiumTypes.PREMIUM_PLUS: return DiscordSkuIds.USER_NOTSOPREMIUM_PLUS;
    case UserPremiumTypes.PREMIUM_FREE:
    case UserPremiumTypes.PREMIUM_MAX: return DiscordSkuIds.USER_NOTSOPREMIUM_MAX;
  }
  return null;
}

// the tier's name on its own, not the start of a longer one ('NotSoPremium' in 'NotSoPremium Plus'). every language keeps
// the names in english, so this finds them in any translation
const PREMIUM_SKU_NAME_REGEXES: Record<DiscordSkuIds, RegExp> = Object.freeze({
  [DiscordSkuIds.USER_NOTSOPREMIUM]: /NotSoPremium(?! Plus| Max)/,
  [DiscordSkuIds.USER_NOTSOPREMIUM_PLUS]: /NotSoPremium Plus/,
  [DiscordSkuIds.USER_NOTSOPREMIUM_MAX]: /NotSoPremium Max/,
});


function hasPremiumSku(user: UserFull, skuId: DiscordSkuIds): boolean {
  switch (skuId) {
    case DiscordSkuIds.USER_NOTSOPREMIUM: return user.isPremium;
    case DiscordSkuIds.USER_NOTSOPREMIUM_PLUS: return user.isPremiumPlus;
    case DiscordSkuIds.USER_NOTSOPREMIUM_MAX: return user.isPremiumMax;
  }
}

// the sku back when the user doesn't have that tier (or one that includes it), null when they do or we can't tell, so
// nobody gets told to buy what they already pay for
export async function getPremiumUpsellSku(
  context: Command.Context | Interaction.InteractionContext,
  skuId: DiscordSkuIds,
): Promise<DiscordSkuIds | null> {
  try {
    const user = await UserStore.getOrFetch(context, context.userId);
    return (user && !hasPremiumSku(user, skuId)) ? skuId : null;
  } catch(error) {
    return null;
  }
}


export function getPremiumStoreUrl(context: {applicationId: string}, skuId: DiscordSkuIds): string {
  return Endpoints.Routes.URL + Endpoints.Routes.APPLICATION_DIRECTORY_STORE(context.applicationId, skuId);
}

// the first time the text names the tier, as a masked link to its store page (in <> so plain text replies don't embed
// it). unchanged when the tier isn't named
export function linkPremiumSkuName(
  context: {applicationId: string},
  text: string,
  skuId: DiscordSkuIds,
): string {
  return text.replace(PREMIUM_SKU_NAME_REGEXES[skuId], (name) => `[${name}](<${getPremiumStoreUrl(context, skuId)}>)`);
}

// `.refresh`-safe global stores for contextual upsell cooldowns and daily `.dl` counts
const CONTEXTUAL_UPSELL_COOLDOWNS = Symbol.for('notsobot.contextualUpsellCooldowns');
const contextualUpsellCooldowns: Collections.BaseCollection<string, number> = (globalThis as any)[CONTEXTUAL_UPSELL_COOLDOWNS] = (
  (globalThis as any)[CONTEXTUAL_UPSELL_COOLDOWNS] || new Collections.BaseCollection<string, number>({expire: 7 * 24 * 60 * 60 * 1000})
);

const DOWNLOAD_DAILY_TIMESTAMPS = Symbol.for('notsobot.downloadDailyTimestamps');
const downloadDailyTimestamps: Collections.BaseCollection<string, Array<number>> = (globalThis as any)[DOWNLOAD_DAILY_TIMESTAMPS] = (
  (globalThis as any)[DOWNLOAD_DAILY_TIMESTAMPS] || new Collections.BaseCollection<string, Array<number>>({expire: 24 * 60 * 60 * 1000})
);

// `tools.ml.*` uses Klein 9B (non-commercial license) and must never show or trigger any upsell
export function isNoUpsellCommand(context: Command.Context | Interaction.InteractionContext): boolean {
  const commandId = getContextCommandId(context);
  return !!commandId && commandId.startsWith('tools.ml.');
}

// checks command exclusion, per-(user, feature) cooldown, and free eligibility before recording an impression
export async function claimContextualUpsell(
  context: Command.Context | Interaction.InteractionContext,
  feature: UpsellFeatures,
  cooldownMs: number,
): Promise<boolean> {
  if (isNoUpsellCommand(context)) {
    return false;
  }
  const key = `${context.userId}:${feature}`;
  const now = Date.now();
  const until = contextualUpsellCooldowns.get(key);
  if (until && now < until) {
    return false;
  }
  const skuId = await getPremiumUpsellSku(context, DiscordSkuIds.USER_NOTSOPREMIUM);
  if (!skuId) {
    return false;
  }
  contextualUpsellCooldowns.set(key, now + cooldownMs);
  recordUpsell(context, feature);
  return true;
}

export function recordUserDownloadCount(userId: string): number {
  const now = Date.now();
  const cutoff = now - 24 * 60 * 60 * 1000;
  const recent = (downloadDailyTimestamps.get(userId) || []).filter((ts) => cutoff < ts);
  recent.push(now);
  downloadDailyTimestamps.set(userId, recent);
  return recent.length;
}
