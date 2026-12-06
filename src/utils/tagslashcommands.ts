import { Interaction, InteractionCommandClient, Structures } from 'detritus-client';
import {
  ApplicationCommandOptionTypes,
  ApplicationCommandTypes,
} from 'detritus-client/lib/constants';
import { RequestTypes } from 'detritus-client-rest';

import { RestResponsesRaw } from '../api/types';
import { CommandCategories } from '../constants';
import TagCustomCommandStore from '../stores/tagcustomcommands';
import { BaseSlashCommand } from '../commands/interactions/basecommand';
import { replyWarning as replyErrorWarning, warning } from '../commands/errors';
import * as Formatter from './formatter';
import * as I18n from './i18n';


// discord allows up to 100 guild CHAT_INPUT commands per guild, 25 options per command/group, and 8000 chars per command
export const MAX_GUILD_TAG_SLASH_COMMANDS = 100;
export const MAX_APPLICATION_COMMAND_OPTIONS = 25;
export const MAX_APPLICATION_COMMAND_SIZE = 8000;

// discord's application command name pattern (`^[-_\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$`)
export const SLASH_NAME_VALID_REGEX = /^[-_\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;
const SLASH_NAME_INVALID_RUN_REGEX = /[^-_\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]+/gu;
const BAD_DISCORD_TEXT_REGEX = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\u0000-\u001F\u007F]/g;
const PROMOTION_CHILD_NAMES = ['run', 'default', 'show', 'main'] as const;

export type SlashPath = [string] | [string, string] | [string, string, string];

export interface GuildTagSlashOption {
  description: string,
  descriptionLocalizations?: Record<string, string>,
  name: string,
  nameLocalizations?: Record<string, string>,
  options?: Array<GuildTagSlashOption>,
  required?: boolean,
  type: ApplicationCommandOptionTypes,
}

export interface GuildTagSlashLeaf {
  description: string,
  fullName: string,
  nsfw: boolean,
  path: SlashPath,
  tag: RestResponsesRaw.Tag,
}

export interface DesiredGuildTagSlashCommand {
  description: string,
  leaves: Array<GuildTagSlashLeaf>,
  name: string,
  nsfw: boolean,
  options: Array<GuildTagSlashOption>,
}

export interface GuildTagSlashPlan {
  changes: number,
  create: Array<DesiredGuildTagSlashCommand>,
  delete: Array<Structures.ApplicationCommand>,
  edit: Array<{
    desired: DesiredGuildTagSlashCommand,
    remote: Structures.ApplicationCommand,
  }>,
  keep: Array<Structures.ApplicationCommand>,
  unchanged: Array<{
    desired: DesiredGuildTagSlashCommand,
    remote: Structures.ApplicationCommand,
  }>,
}

export interface GuildTagSlashArgsBefore extends Formatter.Commands.TagShowCustomCommand.CommandArgsBefore {
  nsfwBlocked?: boolean,
}


function longestText(x: Record<string, any>, key: 'description' | 'name'): number {
  let length = String(x[key] || '').length;
  const localized = x[`${key}_localizations`] || x[`${key}Localizations`];
  if (localized) {
    for (const locale in localized) {
      length = Math.max(length, String(localized[locale] || '').length);
    }
  }
  return length;
}


// a command's size, counted the way discord counts it
export function getApplicationCommandSize(raw: Record<string, any>): number {
  let size = longestText(raw, 'name') + longestText(raw, 'description');
  if (raw.value !== undefined) {
    size += String(raw.value).length;
  }
  for (const child of [...(raw.options || []), ...(raw.choices || [])]) {
    size += getApplicationCommandSize(child);
  }
  return size;
}


export function compareSnowflakes(a: string, b: string): number {
  if (a.length !== b.length) {
    return a.length - b.length;
  }
  return (a < b) ? -1 : (a > b) ? 1 : 0;
}


export function sliceByCodePointsToUtf16Limit(text: string, maxUtf16Units: number): string {
  if (text.length <= maxUtf16Units) {
    return text;
  }
  let out = '';
  for (const ch of text) {
    if (out.length + ch.length > maxUtf16Units) {
      break;
    }
    out += ch;
  }
  return out;
}


export function tagNameToSlashName(tagName: string): string | null {
  const normalized = tagName.trim().normalize('NFC').toLowerCase();
  if (!normalized) {
    return null;
  }
  const slug = normalized
    .replace(SLASH_NAME_INVALID_RUN_REGEX, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) {
    return null;
  }
  const truncated = sliceByCodePointsToUtf16Limit(slug, 32).replace(/-+$/g, '');
  if (!truncated || truncated.length > 32) {
    return null;
  }
  if (truncated !== truncated.toLowerCase() || !SLASH_NAME_VALID_REGEX.test(truncated)) {
    return null;
  }
  return truncated;
}


export function tagNameToSlashPath(
  tagName: string,
  reservedNames?: ReadonlySet<string>,
): SlashPath | null {
  const tokens = tagName
    .trim()
    .split(/\s+/)
    .map((word) => tagNameToSlashName(word))
    .filter((token): token is string => !!token);

  if (!tokens.length) {
    return null;
  }

  if (reservedNames && reservedNames.has(tokens[0])) {
    if (tokens.length === 1) {
      return null;
    }
    const folded = tagNameToSlashName(`${tokens[0]}-${tokens[1]}`);
    if (!folded || reservedNames.has(folded)) {
      return null;
    }
    tokens.splice(0, 2, folded);
  }

  if (tokens.length === 1) {
    return [tokens[0]];
  }
  if (tokens.length === 2) {
    return [tokens[0], tokens[1]];
  }
  if (tokens.length === 3) {
    return [tokens[0], tokens[1], tokens[2]];
  }
  const tail = tagNameToSlashName(tokens.slice(2).join('-'));
  if (!tail) {
    return null;
  }
  return [tokens[0], tokens[1], tail];
}


function suffixSlashName(base: string, index: number): string | null {
  const suffix = `-${index}`;
  const maxBaseUnits = 32 - suffix.length;
  if (maxBaseUnits <= 0) {
    return null;
  }
  const prefix = sliceByCodePointsToUtf16Limit(base, maxBaseUnits).replace(/-+$/g, '');
  return tagNameToSlashName(prefix ? `${prefix}${suffix}` : String(index));
}


export function buildGuildTagSlashDescription(tagName: string): string {
  const cleaned = tagName.replace(BAD_DISCORD_TEXT_REGEX, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return 'Run custom command tag';
  }
  return sliceByCodePointsToUtf16Limit(`Custom command: ${cleaned}`, 100);
}


export function buildGuildTagSlashGroupDescription(label: string): string {
  const cleaned = label.replace(BAD_DISCORD_TEXT_REGEX, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return 'Custom commands';
  }
  return sliceByCodePointsToUtf16Limit(`Custom commands: ${cleaned}`, 100);
}


export function buildGuildTagSlashOptions(): Array<GuildTagSlashOption> {
  return [
    {
      name: 'arguments',
      description: 'Tag\'s Arguments',
      ...I18n.optionLocalizations('commands.tag.commands.show.arguments'),
      required: false,
      type: ApplicationCommandOptionTypes.STRING,
    },
    {
      name: 'attachment',
      description: 'Media File',
      ...I18n.optionLocalizations('commands.tag.commands.show.attachment'),
      required: false,
      type: ApplicationCommandOptionTypes.ATTACHMENT,
    },
  ];
}


export function getReservedGlobalSlashNames(interactionClient?: InteractionCommandClient | null): Set<string> {
  const names = new Set<string>();
  if (!interactionClient) {
    return names;
  }
  for (const command of interactionClient.commands) {
    if (command.type === ApplicationCommandTypes.CHAT_INPUT && command.global) {
      names.add(command.name.toLowerCase());
    }
  }
  return names;
}


export function getLocalGuildSlashInfo(
  interactionClient: InteractionCommandClient | null | undefined,
  guildId: string,
): {count: number, names: Set<string>} {
  const names = new Set<string>();
  let count = 0;
  const localCommands = interactionClient && interactionClient.commandsById.get(guildId);
  if (localCommands) {
    for (const command of localCommands) {
      if (!command.isEntryPoint && command.type === ApplicationCommandTypes.CHAT_INPUT) {
        count++;
        names.add(command.name.toLowerCase());
      }
    }
  }
  return {count, names};
}


interface TagPathCandidate {
  description: string,
  exact: boolean,
  nsfw: boolean,
  path: SlashPath,
  tag: RestResponsesRaw.Tag,
}

function isBetterTagCandidate(candidate: TagPathCandidate, current: TagPathCandidate): boolean {
  if (candidate.exact !== current.exact) {
    return candidate.exact;
  }
  return compareSnowflakes(candidate.tag.id, current.tag.id) < 0;
}


function pickUnusedChildName(parentName: string, used: ReadonlySet<string>): string {
  for (const name of [...PROMOTION_CHILD_NAMES, parentName]) {
    if (!used.has(name)) {
      return name;
    }
  }
  for (let i = 2; ; i++) {
    const candidate = suffixSlashName('run', i);
    if (candidate && !used.has(candidate)) {
      return candidate;
    }
  }
}


interface GroupBucketSubcommand {
  description: string,
  name: string,
  nsfw: boolean,
  tag: RestResponsesRaw.Tag,
}

interface GroupBucketSubgroup {
  name: string,
  subcommands: Array<GroupBucketSubcommand>,
}

type RootBucket =
  | {
      kind: 'standalone',
      name: string,
      leaf: TagPathCandidate,
    }
  | {
      kind: 'group',
      name: string,
      order: Array<{kind: 'subcommand', item: GroupBucketSubcommand} | {kind: 'subgroup', item: GroupBucketSubgroup}>,
      subcommands: Map<string, GroupBucketSubcommand>,
      subgroups: Map<string, GroupBucketSubgroup>,
    };


function buildRootCommandFromBucket(
  bucket: RootBucket,
  leafOptions: Array<GuildTagSlashOption>,
): DesiredGuildTagSlashCommand {
  if (bucket.kind === 'standalone') {
    const { leaf } = bucket;
    const path: SlashPath = [bucket.name];
    return {
      description: leaf.description,
      leaves: [{
        description: leaf.description,
        fullName: bucket.name,
        nsfw: leaf.nsfw,
        path,
        tag: leaf.tag,
      }],
      name: bucket.name,
      nsfw: leaf.nsfw,
      options: leafOptions,
    };
  }

  const leaves: Array<GuildTagSlashLeaf> = [];
  const options: Array<GuildTagSlashOption> = [];
  for (const entry of bucket.order) {
    if (entry.kind === 'subcommand') {
      const sub = entry.item;
      const path: SlashPath = [bucket.name, sub.name];
      leaves.push({
        description: sub.description,
        fullName: `${bucket.name} ${sub.name}`,
        nsfw: sub.nsfw,
        path,
        tag: sub.tag,
      });
      options.push({
        description: sub.description,
        name: sub.name,
        options: leafOptions,
        type: ApplicationCommandOptionTypes.SUB_COMMAND,
      });
    } else {
      const group = entry.item;
      const groupOptions: Array<GuildTagSlashOption> = [];
      for (const sub of group.subcommands) {
        const path: SlashPath = [bucket.name, group.name, sub.name];
        leaves.push({
          description: sub.description,
          fullName: `${bucket.name} ${group.name} ${sub.name}`,
          nsfw: sub.nsfw,
          path,
          tag: sub.tag,
        });
        groupOptions.push({
          description: sub.description,
          name: sub.name,
          options: leafOptions,
          type: ApplicationCommandOptionTypes.SUB_COMMAND,
        });
      }
      options.push({
        description: buildGuildTagSlashGroupDescription(`${bucket.name} ${group.name}`),
        name: group.name,
        options: groupOptions,
        type: ApplicationCommandOptionTypes.SUB_COMMAND_GROUP,
      });
    }
  }

  return {
    description: buildGuildTagSlashGroupDescription(bucket.name),
    leaves,
    name: bucket.name,
    nsfw: leaves.length > 0 && leaves.every((leaf) => leaf.nsfw),
    options,
  };
}


function createGroupBucket(name: string): Extract<RootBucket, {kind: 'group'}> {
  return {
    kind: 'group',
    name,
    order: [],
    subcommands: new Map(),
    subgroups: new Map(),
  };
}


function tryAddTwoLevelToGroup(
  bucket: Extract<RootBucket, {kind: 'group'}>,
  subName: string,
  candidate: TagPathCandidate,
  leafOptions: Array<GuildTagSlashOption>,
): boolean {
  if (bucket.subcommands.has(subName) || bucket.subgroups.has(subName)) {
    return false;
  }
  if (MAX_APPLICATION_COMMAND_OPTIONS <= bucket.order.length) {
    return false;
  }
  const sub: GroupBucketSubcommand = {
    description: candidate.description,
    name: subName,
    nsfw: candidate.nsfw,
    tag: candidate.tag,
  };
  const entry = {item: sub, kind: 'subcommand' as const};
  bucket.order.push(entry);
  bucket.subcommands.set(subName, sub);

  const preview = buildRootCommandFromBucket(bucket, leafOptions);
  if (MAX_APPLICATION_COMMAND_SIZE < getApplicationCommandSize(preview)) {
    bucket.order.pop();
    bucket.subcommands.delete(subName);
    return false;
  }
  return true;
}


function tryAddThreeLevelToGroup(
  bucket: Extract<RootBucket, {kind: 'group'}>,
  baseGroupName: string,
  subName: string,
  candidate: TagPathCandidate,
  leafOptions: Array<GuildTagSlashOption>,
): boolean {
  for (let groupAttempt = 1; ; groupAttempt++) {
    const groupName = (groupAttempt === 1) ? baseGroupName : suffixSlashName(baseGroupName, groupAttempt);
    if (!groupName) {
      return false;
    }
    if (bucket.subcommands.has(groupName)) {
      continue;
    }

    const existingGroup = bucket.subgroups.get(groupName);
    if (existingGroup) {
      if (existingGroup.subcommands.some((s) => s.name === subName)) {
        continue;
      }
      if (MAX_APPLICATION_COMMAND_OPTIONS <= existingGroup.subcommands.length) {
        continue;
      }
      const sub: GroupBucketSubcommand = {
        description: candidate.description,
        name: subName,
        nsfw: candidate.nsfw,
        tag: candidate.tag,
      };
      existingGroup.subcommands.push(sub);
      const preview = buildRootCommandFromBucket(bucket, leafOptions);
      if (MAX_APPLICATION_COMMAND_SIZE < getApplicationCommandSize(preview)) {
        existingGroup.subcommands.pop();
        return false;
      }
      return true;
    }

    if (MAX_APPLICATION_COMMAND_OPTIONS <= bucket.order.length) {
      return false;
    }
    const newGroup: GroupBucketSubgroup = {
      name: groupName,
      subcommands: [{
        description: candidate.description,
        name: subName,
        nsfw: candidate.nsfw,
        tag: candidate.tag,
      }],
    };
    const entry = {item: newGroup, kind: 'subgroup' as const};
    bucket.order.push(entry);
    bucket.subgroups.set(groupName, newGroup);

    const preview = buildRootCommandFromBucket(bucket, leafOptions);
    if (MAX_APPLICATION_COMMAND_SIZE < getApplicationCommandSize(preview)) {
      bucket.order.pop();
      bucket.subgroups.delete(groupName);
      return false;
    }
    return true;
  }
}


export function planDesiredGuildTagSlashCommands(
  tags: Iterable<RestResponsesRaw.Tag>,
  options: {
    maxCommands?: number,
    preservedGuildNames?: ReadonlySet<string>,
    reservedNames?: ReadonlySet<string>,
  } = {},
): Array<DesiredGuildTagSlashCommand> {
  const maxCommands = Math.max(0, options.maxCommands ?? MAX_GUILD_TAG_SLASH_COMMANDS);
  if (maxCommands === 0) {
    return [];
  }

  const disallowedRoots = new Set<string>();
  if (options.reservedNames) {
    for (const name of options.reservedNames) {
      disallowedRoots.add(name.toLowerCase());
    }
  }
  if (options.preservedGuildNames) {
    for (const name of options.preservedGuildNames) {
      disallowedRoots.add(name.toLowerCase());
    }
  }

  // 1) Tokenize and deduplicate exact slash paths
  const byFullPath = new Map<string, TagPathCandidate>();
  for (const tag of tags) {
    if (!tag.is_command) {
      continue;
    }
    const path = tagNameToSlashPath(tag.name, disallowedRoots);
    if (!path) {
      continue;
    }
    const fullName = path.join(' ');
    const normalizedInput = tag.name.trim().normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
    const candidate: TagPathCandidate = {
      description: buildGuildTagSlashDescription(tag.name),
      exact: normalizedInput === fullName,
      nsfw: Boolean(tag.nsfw || tag.reference_tag?.nsfw),
      path,
      tag,
    };
    const existing = byFullPath.get(fullName);
    if (!existing || isBetterTagCandidate(candidate, existing)) {
      byFullPath.set(fullName, candidate);
    }
  }

  // 2) Level 2 prefix promotion: [root, mid] -> [root, mid, sub] when [root, mid, *] exists
  const usedThirdsByPrefix = new Map<string, Set<string>>();
  for (const candidate of byFullPath.values()) {
    if (candidate.path.length === 3) {
      const prefixKey = `${candidate.path[0]} ${candidate.path[1]}`;
      let set = usedThirdsByPrefix.get(prefixKey);
      if (!set) {
        set = new Set();
        usedThirdsByPrefix.set(prefixKey, set);
      }
      set.add(candidate.path[2]);
    }
  }
  for (const [prefixKey, usedThirds] of usedThirdsByPrefix) {
    const colliding = byFullPath.get(prefixKey);
    if (!colliding) {
      continue;
    }
    byFullPath.delete(prefixKey);
    const [root, mid] = colliding.path as [string, string];
    const chosen = pickUnusedChildName(mid, usedThirds);
    usedThirds.add(chosen);
    colliding.path = [root, mid, chosen];
    byFullPath.set(`${root} ${mid} ${chosen}`, colliding);
  }

  // 3) Level 1 prefix promotion: [root] -> [root, sub] when [root, *] exists
  const usedSecondsByRoot = new Map<string, Set<string>>();
  for (const candidate of byFullPath.values()) {
    if (candidate.path.length === 2 || candidate.path.length === 3) {
      const root = candidate.path[0];
      let set = usedSecondsByRoot.get(root);
      if (!set) {
        set = new Set();
        usedSecondsByRoot.set(root, set);
      }
      set.add(candidate.path[1]);
    }
  }
  for (const [root, usedSeconds] of usedSecondsByRoot) {
    const colliding = byFullPath.get(root);
    if (!colliding) {
      continue;
    }
    byFullPath.delete(root);
    const chosen = pickUnusedChildName(root, usedSeconds);
    usedSeconds.add(chosen);
    colliding.path = [root, chosen];
    byFullPath.set(`${root} ${chosen}`, colliding);
  }

  // 4) Sort oldest-first and pack deterministically within 100 commands / 25 options / 8000 chars
  const ordered = Array.from(byFullPath.values()).sort((a, b) => compareSnowflakes(a.tag.id, b.tag.id));
  const ownRoots = new Set<string>();
  for (const candidate of ordered) {
    ownRoots.add(candidate.path[0]);
  }

  const leafOptions = buildGuildTagSlashOptions();
  const buckets = new Map<string, RootBucket>();

  for (const candidate of ordered) {
    if (candidate.path.length === 1) {
      const root = candidate.path[0];
      if (buckets.has(root) || maxCommands <= buckets.size) {
        continue;
      }
      buckets.set(root, {
        kind: 'standalone',
        leaf: candidate,
        name: root,
      });
      continue;
    }

    const baseRoot = candidate.path[0];
    for (let rootAttempt = 1; ; rootAttempt++) {
      const rootName = (rootAttempt === 1) ? baseRoot : suffixSlashName(baseRoot, rootAttempt);
      if (!rootName) {
        break;
      }
      if (disallowedRoots.has(rootName)) {
        continue;
      }
      // don't let an overflow bucket steal another tag's primary root name
      if (1 < rootAttempt && ownRoots.has(rootName)) {
        continue;
      }

      const existing = buckets.get(rootName);
      if (existing && existing.kind === 'standalone') {
        continue;
      }

      let targetBucket: Extract<RootBucket, {kind: 'group'}>;
      let isNewBucket = false;
      if (existing) {
        targetBucket = existing;
      } else {
        if (maxCommands <= buckets.size) {
          break;
        }
        targetBucket = createGroupBucket(rootName);
        isNewBucket = true;
      }

      const added = (candidate.path.length === 2)
        ? tryAddTwoLevelToGroup(targetBucket, candidate.path[1], candidate, leafOptions)
        : tryAddThreeLevelToGroup(targetBucket, candidate.path[1], candidate.path[2], candidate, leafOptions);

      if (added) {
        if (isNewBucket) {
          buckets.set(rootName, targetBucket);
        }
        break;
      }
    }
  }

  return Array.from(buckets.values()).map((bucket) => buildRootCommandFromBucket(bucket, leafOptions));
}


export function resolveTagForSlashName(
  tags: Iterable<RestResponsesRaw.Tag>,
  slashFullName: string,
  options: {
    maxCommands?: number,
    preservedGuildNames?: ReadonlySet<string>,
    reservedNames?: ReadonlySet<string>,
  } = {},
): RestResponsesRaw.Tag | null {
  const target = slashFullName.trim().normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  const desired = planDesiredGuildTagSlashCommands(tags, options);
  for (const command of desired) {
    const match = command.leaves.find((leaf) => leaf.fullName === target);
    if (match) {
      return match.tag;
    }
  }
  return null;
}


function normalizeLocalizations(map?: Record<string, string | undefined> | null): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (!map) {
    return normalized;
  }
  for (const key of Object.keys(map).sort()) {
    const value = map[key];
    if (value) {
      normalized[key] = value;
    }
  }
  return normalized;
}


function recordsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) {
    return false;
  }
  for (const key of keysA) {
    if (a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}


function areSlashOptionsEqual(
  localOptions: ReadonlyArray<GuildTagSlashOption>,
  remoteOptions?: Iterable<Structures.ApplicationCommandOption> | {values: () => Iterable<Structures.ApplicationCommandOption>} | null,
): boolean {
  const remoteList: Array<Structures.ApplicationCommandOption> = remoteOptions
    ? Array.from(
        typeof (remoteOptions as any).values === 'function'
          ? ((remoteOptions as {values: () => Iterable<Structures.ApplicationCommandOption>}).values())
          : (remoteOptions as Iterable<Structures.ApplicationCommandOption>),
      )
    : [];
  if (localOptions.length !== remoteList.length) {
    return false;
  }
  for (let i = 0; i < localOptions.length; i++) {
    const local = localOptions[i];
    const remote = remoteList[i];
    if (!remote) {
      return false;
    }
    if (
      local.name !== remote.name ||
      (local.description || '') !== (remote.description || '') ||
      (local.type ?? ApplicationCommandOptionTypes.STRING) !== remote.type ||
      Boolean(local.required) !== Boolean(remote.required)
    ) {
      return false;
    }
    if (
      !recordsEqual(normalizeLocalizations(local.nameLocalizations), normalizeLocalizations(remote.nameLocalizations)) ||
      !recordsEqual(normalizeLocalizations(local.descriptionLocalizations), normalizeLocalizations(remote.descriptionLocalizations))
    ) {
      return false;
    }
    if (!areSlashOptionsEqual(local.options || [], remote.options)) {
      return false;
    }
  }
  return true;
}


export function diffGuildTagSlashCommands(
  desired: ReadonlyArray<DesiredGuildTagSlashCommand>,
  remote: Iterable<Structures.ApplicationCommand>,
  preservedChatInputNames: ReadonlySet<string> = new Set(),
): GuildTagSlashPlan {
  const create: Array<DesiredGuildTagSlashCommand> = [];
  const del: Array<Structures.ApplicationCommand> = [];
  const edit: Array<{desired: DesiredGuildTagSlashCommand, remote: Structures.ApplicationCommand}> = [];
  const keep: Array<Structures.ApplicationCommand> = [];
  const unchanged: Array<{desired: DesiredGuildTagSlashCommand, remote: Structures.ApplicationCommand}> = [];

  const remoteByName = new Map<string, Structures.ApplicationCommand>();
  for (const command of remote) {
    if (command.type !== ApplicationCommandTypes.CHAT_INPUT || preservedChatInputNames.has(command.name.toLowerCase())) {
      keep.push(command);
      continue;
    }
    if (remoteByName.has(command.name)) {
      del.push(command);
    } else {
      remoteByName.set(command.name, command);
    }
  }

  for (const item of desired) {
    const existing = remoteByName.get(item.name);
    if (!existing) {
      create.push(item);
      continue;
    }
    remoteByName.delete(item.name);

    const same = (
      (existing.description || '') === item.description &&
      Boolean(existing.nsfw) === item.nsfw &&
      areSlashOptionsEqual(item.options, existing.options)
    );
    if (same) {
      unchanged.push({desired: item, remote: existing});
    } else {
      edit.push({desired: item, remote: existing});
    }
  }

  for (const leftover of remoteByName.values()) {
    del.push(leftover);
  }

  return {
    changes: create.length + del.length + edit.length,
    create,
    delete: del,
    edit,
    keep,
    unchanged,
  };
}


function toCreateGuildCommandOptionPayload(option: GuildTagSlashOption): RequestTypes.CreateApplicationCommandOption {
  const payload: RequestTypes.CreateApplicationCommandOption = {
    description: option.description,
    name: option.name,
    type: option.type,
  };
  if (option.descriptionLocalizations) {
    payload.descriptionLocalizations = option.descriptionLocalizations;
  }
  if (option.nameLocalizations) {
    payload.nameLocalizations = option.nameLocalizations;
  }
  if (option.required !== undefined && option.type !== ApplicationCommandOptionTypes.SUB_COMMAND && option.type !== ApplicationCommandOptionTypes.SUB_COMMAND_GROUP) {
    payload.required = option.required;
  }
  if (option.options) {
    payload.options = option.options.map((child) => toCreateGuildCommandOptionPayload(child));
  }
  return payload;
}


export function toCreateGuildCommandPayload(
  desired: DesiredGuildTagSlashCommand,
  id?: string,
): RequestTypes.CreateApplicationGuildCommand {
  const payload: RequestTypes.CreateApplicationGuildCommand = {
    description: desired.description,
    name: desired.name,
    nsfw: desired.nsfw,
    options: desired.options.map((option) => toCreateGuildCommandOptionPayload(option)),
    type: ApplicationCommandTypes.CHAT_INPUT,
  };
  if (id) {
    payload.id = id;
  }
  return payload;
}


export function toKeepGuildCommandPayload(remote: Structures.ApplicationCommand): RequestTypes.CreateApplicationGuildCommand {
  const optionsSource = (remote.options && typeof (remote.options as any).values === 'function')
    ? Array.from((remote.options as any).values())
    : Array.isArray(remote.options)
      ? remote.options
      : undefined;
  const serializedOptions = optionsSource?.map((opt: any) => (
    typeof opt?.toJSON === 'function' ? {toJSON: () => opt.toJSON()} : opt
  ));

  const payload: RequestTypes.CreateApplicationGuildCommand = {
    description: remote.description || '',
    id: remote.id,
    name: remote.name,
    type: remote.type,
  };
  if (remote.contexts !== undefined && remote.contexts !== null) {
    payload.contexts = remote.contexts;
  }
  if (remote.defaultMemberPermissions !== undefined) {
    payload.defaultMemberPermissions = remote.defaultMemberPermissions as any;
  }
  if (remote.descriptionLocalizations) {
    payload.descriptionLocalizations = remote.descriptionLocalizations;
  }
  if (remote.handler !== undefined) {
    payload.handler = remote.handler;
  }
  if (remote.integrationTypes !== undefined) {
    payload.integrationTypes = remote.integrationTypes;
  }
  if (remote.nameLocalizations) {
    payload.nameLocalizations = remote.nameLocalizations;
  }
  if (remote.nsfw !== undefined) {
    payload.nsfw = remote.nsfw;
  }
  if (serializedOptions !== undefined) {
    payload.options = serializedOptions;
  }
  return payload;
}


function scheduleStaleGuildSlashCleanup(context: Interaction.InteractionContext, guildId: string): void {
  try {
    // lazy require prevents a circular dependency with listeners/tagcustomslash.ts
    const listener = (require('../listeners/tagcustomslash') as typeof import('../listeners/tagcustomslash')).default;
    const cluster = context.client.cluster;
    if (cluster && listener && typeof listener.scheduleSync === 'function') {
      listener.scheduleSync(cluster, guildId, 0, {forceRemoteCheck: true});
    }
  } catch (error) {

  }
}


export class GuildTagSlashCommand extends BaseSlashCommand {
  description = 'Run a custom command tag';
  disableDm = true;
  metadata = {
    category: CommandCategories.TAGS,
    id: Formatter.Commands.TagShowCustomCommand.COMMAND_ID,
  };
  name = 'custom-tag-command';

  constructor() {
    super({
      options: buildGuildTagSlashOptions(),
    });
    this._transferValuesToChildren();
  }

  override getInvoker(data: Structures.InteractionDataApplicationCommand) {
    if (data.type === ApplicationCommandTypes.CHAT_INPUT && data.guildId) {
      return this;
    }
    return null;
  }

  async onBeforeRun(context: Interaction.InteractionContext, args: GuildTagSlashArgsBefore) {
    const invokedName = context.data.fullName || context.data.name;
    args.tag = null;
    args.text = invokedName;

    if (!context.guildId) {
      return false;
    }

    const tags = await TagCustomCommandStore.maybeGetOrFetchGuildCommands(context, context.guildId);
    if (!tags) {
      scheduleStaleGuildSlashCleanup(context, context.guildId);
      return false;
    }

    const reservedNames = getReservedGlobalSlashNames(context.interactionCommandClient);
    const localGuild = getLocalGuildSlashInfo(context.interactionCommandClient, context.guildId);
    const tag = resolveTagForSlashName(tags.values(), invokedName, {
      maxCommands: MAX_GUILD_TAG_SLASH_COMMANDS - localGuild.count,
      preservedGuildNames: localGuild.names,
      reservedNames,
    });
    if (!tag) {
      scheduleStaleGuildSlashCleanup(context, context.guildId);
      return false;
    }

    const isNsfw = Boolean(tag.nsfw || tag.reference_tag?.nsfw);
    if (isNsfw && !(context.channel && context.channel.nsfw)) {
      args.nsfwBlocked = true;
      return false;
    }

    args.tag = tag;
    args.text = tag.name;
    return true;
  }

  async onCancelRun(context: Interaction.InteractionContext, args: GuildTagSlashArgsBefore) {
    const { translate } = await I18n.getTranslator(context);
    if (args.nsfwBlocked) {
      return replyErrorWarning(context, warning(translate('errors.not_nsfw_channel')), {ephemeral: true});
    }
    return replyErrorWarning(context, translate('tag.unknown'), {ephemeral: true});
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.TagShowCustomCommand.CommandArgs) {
    return Formatter.Commands.TagShowCustomCommand.createMessage(context, args);
  }
}
