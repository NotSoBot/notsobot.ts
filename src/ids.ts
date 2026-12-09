declare const __brand: unique symbol;

export type Brand<T, B extends string> = T & { readonly [__brand]: B };

export type UserId = Brand<string, 'UserId'>;
export type DiscordUserId = Brand<string, 'DiscordUserId'>;
export type TelegramUserId = Brand<string, 'TelegramUserId'>;
export type CommunityId = Brand<string, 'CommunityId'>;
export type DiscordGuildId = Brand<string, 'DiscordGuildId'>;
export type TelegramChatId = Brand<string, 'TelegramChatId'>;

export type Platform = 'discord' | 'telegram';

export const NOTSOBOT_EPOCH_MS = 1564790400000;
export const DISCORD_EPOCH_MS = 1420070400000;

export const SNOWFLAKE_RE = /^\d{15,21}$/;
const SHIFT_22 = BigInt(22);

export function isSnowflakeString(value: unknown): value is string {
  return typeof value === 'string' && SNOWFLAKE_RE.test(value);
}

export function asUserId(id: string): UserId {
  return id as UserId;
}

export function asDiscordUserId(id: string): DiscordUserId {
  return id as DiscordUserId;
}

export function asTelegramUserId(id: string): TelegramUserId {
  return id as TelegramUserId;
}

export function asCommunityId(id: string): CommunityId {
  return id as CommunityId;
}

export function asDiscordGuildId(id: string): DiscordGuildId {
  return id as DiscordGuildId;
}

export function asTelegramChatId(id: string): TelegramChatId {
  return id as TelegramChatId;
}

export function asOptionalUserId(id: string | null | undefined): UserId | null {
  return (id) ? (id as UserId) : null;
}

export function asOptionalDiscordUserId(id: string | null | undefined): DiscordUserId | null {
  return (id) ? (id as DiscordUserId) : null;
}

export function asOptionalCommunityId(id: string | null | undefined): CommunityId | null {
  return (id) ? (id as CommunityId) : null;
}

export function asOptionalDiscordGuildId(id: string | null | undefined): DiscordGuildId | null {
  return (id) ? (id as DiscordGuildId) : null;
}

function decodeSnowflakeTimestamp(id: string, epochMs: number): number | null {
  if (!SNOWFLAKE_RE.test(id)) {
    return null;
  }
  return Number(BigInt(id) >> SHIFT_22) + epochMs;
}

export function notsoSnowflakeTimestamp(id: UserId | CommunityId | string): number | null {
  return decodeSnowflakeTimestamp(id, NOTSOBOT_EPOCH_MS);
}

export function discordSnowflakeTimestamp(id: DiscordUserId | DiscordGuildId | string): number | null {
  return decodeSnowflakeTimestamp(id, DISCORD_EPOCH_MS);
}
