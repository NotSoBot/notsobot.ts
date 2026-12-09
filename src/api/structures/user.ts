import { Collections, Structures } from 'detritus-client';

import {
  UserFlags,
  UserPremiumTypes,
  NotSoApiKeys,
} from '../../constants';

import { BaseStructure } from './basestructure';


export interface UserWarningPending {
  // made by blocking them, shown once a timed block lifts
  block: boolean,
  created: string,
  id: string,
  // only a block's can be empty
  reason: string | null,
}


export function isBlockExpired(blockedUntil: string | null): boolean {
  return !!blockedUntil && Date.parse(blockedUntil) <= Date.now();
}


const keysUser = new Collections.BaseSet<string>([
  NotSoApiKeys.AVATAR,
  NotSoApiKeys.AVATAR_URL,
  NotSoApiKeys.BLOCKED,
  NotSoApiKeys.BLOCKED_REASON,
  NotSoApiKeys.BLOCKED_UNTIL,
  NotSoApiKeys.BOT,
  NotSoApiKeys.CREATED_AT,
  NotSoApiKeys.DISCORD_ID,
  NotSoApiKeys.DISCRIMINATOR,
  NotSoApiKeys.DISPLAY_NAME,
  NotSoApiKeys.FLAGS,
  NotSoApiKeys.GLOBAL_NAME,
  NotSoApiKeys.ID,
  NotSoApiKeys.PRIMARY_PLATFORM,
  NotSoApiKeys.USERNAME,
]);

export class User extends BaseStructure {
  readonly _keys = keysUser;

  avatar: string | null = null;
  avatarUrl: string | null = null;
  blocked: boolean = false;
  blockedReason: string | null = null;
  blockedUntil: string | null = null;
  bot: boolean = false;
  createdAt: string | null = null;
  discordId: string | null = null;
  discriminator: string = '0000';
  displayName: string | null = null;
  flags: number = 0;
  globalName: string | null = null;
  id: string = '';
  primaryPlatform: string = 'discord';
  username: string = '';

  constructor(data?: Structures.BaseStructureData) {
    super();
    if (data) {
      this.merge(data);
    }
  }

  // a timed block is over once its time passes, even before the api's cleaner lifts it (it runs every minute)
  get isBlocked(): boolean {
    return this.blocked && !isBlockExpired(this.blockedUntil);
  }

  get isPremium(): boolean {
    return this.hasOwner();
  }

  hasOwner(): boolean {
    return this.hasFlag(UserFlags.OWNER);
  }

  hasFlag(flag: number): boolean {
    return (this.flags & flag) === flag;
  }
}


const keysUserFull = new Collections.BaseSet<string>([
  NotSoApiKeys.AVATAR,
  NotSoApiKeys.AVATAR_URL,
  NotSoApiKeys.BLOCKED,
  NotSoApiKeys.BLOCKED_REASON,
  NotSoApiKeys.BLOCKED_UNTIL,
  NotSoApiKeys.BOT,
  NotSoApiKeys.CREATED_AT,
  NotSoApiKeys.DISCORD_ID,
  NotSoApiKeys.DISCRIMINATOR,
  NotSoApiKeys.DISPLAY_NAME,
  NotSoApiKeys.DM_CHANNEL_ID,
  NotSoApiKeys.FLAGS,
  NotSoApiKeys.GLOBAL_NAME,
  NotSoApiKeys.ID,
  NotSoApiKeys.PREMIUM_BADGE_HIDDEN,
  NotSoApiKeys.PREMIUM_TYPE,
  NotSoApiKeys.PRIMARY_PLATFORM,
  NotSoApiKeys.USERNAME,
  NotSoApiKeys.WARNINGS_PENDING,
]);

export class UserFull extends User {
  readonly _keys = keysUserFull;

  avatar: string | null = null;
  avatarUrl: string | null = null;
  blocked: boolean = false;
  blockedReason: string | null = null;
  blockedUntil: string | null = null;
  bot: boolean = false;
  createdAt: string | null = null;
  discordId: string | null = null;
  discriminator: string = '0000';
  displayName: string | null = null;
  dmChannelId: string | null = null;
  flags: number = 0;
  globalName: string | null = null;
  id: string = '';
  premiumBadgeHidden: boolean = false;
  premiumType: UserPremiumTypes = UserPremiumTypes.NONE;
  primaryPlatform: string = 'discord';
  // warnings from NotSoBot staff they haven't seen yet, shown in place of their next command
  warningsPending: Array<UserWarningPending> = [];

  get channelId(): string | null {
    return this.dmChannelId;
  }

  constructor(data: Structures.BaseStructureData) {
    super();
    this.merge(data);
  }

  get isPremium(): boolean {
    return this.premiumType === UserPremiumTypes.PREMIUM || this.isPremiumPlus;
  }

  // MAX is the tier above PLUS and includes it, same as the api's `has_premium_plus`
  get isPremiumPlus(): boolean {
    return (
      (this.premiumType === UserPremiumTypes.PREMIUM_FREE) ||
      (this.premiumType === UserPremiumTypes.PREMIUM_PLUS) ||
      (this.premiumType === UserPremiumTypes.PREMIUM_MAX) ||
      this.hasOwner()
    );
  }

  get isPremiumMax(): boolean {
    return (
      (this.premiumType === UserPremiumTypes.PREMIUM_FREE) ||
      (this.premiumType === UserPremiumTypes.PREMIUM_MAX) ||
      this.hasOwner()
    );
  }
}
