import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const { DISCORD_EPOCH_MS, NOTSOBOT_EPOCH_MS, discordSnowflakeTimestamp, notsoSnowflakeTimestamp } = require('../lib/ids.js');
const { SNOWFLAKE_EPOCH } = require('../lib/constants.js');
const UserStore = require('../lib/stores/users.js').default;
const UserSettingsStore = require('../lib/stores/usersettings.js').default;
const CommunitySettingsStoreModule = require('../lib/stores/communitysettings.js');
const CommunitySettingsStore = CommunitySettingsStoreModule.default;
const { getDiscordCommunityTarget } = CommunitySettingsStoreModule;
const TagCustomCommandsModule = require('../lib/stores/tagcustomcommands.js');
const TagCustomCommandsStore = TagCustomCommandsModule.default;
const { TagCustomCommandCollection } = TagCustomCommandsModule;
const { CommunitySettings } = require('../lib/api/structures/communitysettings.js');
const { request: rawRequest } = require('../lib/api/raw.js');
const { parse: parseTag } = require('../lib/utils/tags/index.js');


function resetStores() {
  UserStore.clear();
  UserStore.lastSynced.clear();
  UserSettingsStore.clear();
  CommunitySettingsStore.clear();
  CommunitySettingsStore.lastKnown.clear();
  CommunitySettingsStore.failedFetches.clear();
  TagCustomCommandsStore.clear();
}

function makeUserPayload(id, discordId, username) {
  return {
    avatar: null,
    avatar_url: null,
    blocked: false,
    blocked_reason: null,
    blocked_until: null,
    bot: false,
    channel_id: null,
    discord_id: discordId,
    discriminator: '0',
    display_name: username,
    flags: 0,
    id,
    premium_type: 0,
    username,
  };
}

function makeUserSettings(locale) {
  return {
    discord_id: null,
    fallbacks_media_image: 0,
    file_upload_threshold: 0,
    file_upload_type: 0,
    file_vanity: null,
    locale,
    media_font: null,
    ml_diffusion_model: null,
    ml_llm_memory_disabled: false,
    ml_llm_model: null,
    ml_llm_personality: null,
    post_gallery: 0,
    response_display: 0,
    search_provider_images: null,
    search_provider_web: null,
    timezone: null,
    tts_voice: null,
    units: 0,
    user_id: '',
  };
}

function makeCommunityPayload(id, discordGuildId, name) {
  return {
    blocked: false,
    blocked_reason: null,
    blocked_until: null,
    custom_name: name,
    discord: {
      ban_clean: 0,
      features: [],
      guild_id: discordGuildId,
      icon: null,
      loggers: [],
      moderation_dm_disabled: 0,
      music_dj_role_id: null,
      name,
      prefix_command_permissions: 0,
      prefixes: [],
      rules: [],
      rules_admin_bypass: 0,
      warnings_actions: [],
      warnings_auto: [],
      warnings_auto_exempt: null,
      warnings_expire: 0,
      warnings_window: 0,
    },
    discord_guild_id: discordGuildId,
    features: [],
    icon: null,
    icon_url: null,
    id,
    locale: 'en-US',
    name,
    primary_platform: 'discord',
    settings: {
      auto_embed: [],
      auto_embed_gallery: 0,
      auto_embed_members: false,
      auto_embed_screenshot: false,
      auto_embed_text: false,
      media_font: null,
      ml_diffusion_model: null,
      ml_llm_model: null,
      ml_llm_personality: null,
      post_gallery: 0,
      response_display: 0,
      search_provider_images: null,
      search_provider_web: null,
    },
    timezone: null,
  };
}

function makeMockRestClient(handler) {
  return {
    rest: {
      raw: {
        on() {},
        removeListener() {},
      },
      request: handler,
    },
  };
}


test('ids & epoch: NotSoBot epoch 1564790400000 and snowflake timestamp extraction', () => {
  assert.equal(NOTSOBOT_EPOCH_MS, 1564790400000);
  assert.equal(SNOWFLAKE_EPOCH, 1564790400000);
  assert.equal(DISCORD_EPOCH_MS, 1420070400000);

  const offsetMs = 6_000_000_000n;
  const validSnowflake = String(offsetMs << 22n);
  assert.equal(notsoSnowflakeTimestamp(validSnowflake), NOTSOBOT_EPOCH_MS + Number(offsetMs));
  assert.equal(discordSnowflakeTimestamp(validSnowflake), DISCORD_EPOCH_MS + Number(offsetMs));
});


test('UserStore & UserSettingsStore: colliding ID spaces remain isolated and readOnly uses GET without stubbing on 404', async () => {
  resetStores();
  try {
    const idA = '100000000000000001';
    const idB = '200000000000000002';
    const userA = makeUserPayload(idA, idB, 'alice');
    const userB = makeUserPayload(idB, idA, 'bob');

    UserStore.insert({ ...userA, settings: { ...makeUserSettings('en-US'), user_id: idA } });
    UserStore.insert({ ...userB, settings: { ...makeUserSettings('es-ES'), user_id: idB } });

    assert.equal(UserStore.getById(idA).username, 'alice');
    assert.equal(UserStore.getByDiscordId(idA).username, 'bob');
    assert.equal(UserStore.getById(idB).username, 'bob');
    assert.equal(UserStore.getByDiscordId(idB).username, 'alice');

    assert.equal(UserSettingsStore.getByUserId(idA).locale, 'en-US');
    assert.equal(UserSettingsStore.getByDiscordId(idA).locale, 'es-ES');

    const calls = [];
    const client = makeMockRestClient(async (opts) => {
      calls.push({ method: opts.route?.method, path: opts.route?.path, params: opts.route?.params });
      throw Object.assign(new Error('Unknown User'), { response: { statusCode: 404 } });
    });

    const missing = await UserStore.getOrFetch({ client }, '999999999999999999', { readOnly: true });
    assert.equal(missing, null);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[0].path, '/users/platforms/:platform/:platformUserId');
    assert.equal(calls[0].params.platformUserId, '999999999999999999');
    assert.equal(UserStore.getByDiscordId('999999999999999999'), null);
  } finally {
    resetStores();
  }
});


test('CommunitySettingsStore & TagCustomCommandsStore: colliding IDs and getDiscordCommunityTarget', () => {
  resetStores();
  try {
    assert.deepEqual(
      getDiscordCommunityTarget({ guildId: '555', guild: { ownerId: '777' } }),
      { kind: 'guild', serverId: '555', ownerDiscordId: '777' },
    );
    assert.deepEqual(
      getDiscordCommunityTarget({ channelId: '666', channel: { id: '666', ownerId: '888' } }),
      { kind: 'context', serverId: '666', ownerDiscordId: '888' },
    );
    assert.equal(
      getDiscordCommunityTarget({ channelId: '999', channel: { id: '999', ownerId: null } }),
      null,
    );

    const id1 = '300000000000000001';
    const id2 = '400000000000000002';
    CommunitySettingsStore.insert(new CommunitySettings(makeCommunityPayload(id1, id2, 'Community One')));
    CommunitySettingsStore.insert(new CommunitySettings(makeCommunityPayload(id2, id1, 'Community Two')));

    assert.equal(CommunitySettingsStore.getById(id1).name, 'Community One');
    assert.equal(CommunitySettingsStore.getByDiscordId(id1).name, 'Community Two');
    assert.equal(CommunitySettingsStore.getById(id2).name, 'Community Two');
    assert.equal(CommunitySettingsStore.getByDiscordId(id2).name, 'Community One');

    const sharedNumericId = '500000000000000005';
    TagCustomCommandsStore.insertCommunity(sharedNumericId, new TagCustomCommandCollection());
    TagCustomCommandsStore.insertUser(sharedNumericId, new TagCustomCommandCollection());
    TagCustomCommandsStore.insertCommunitySingle(sharedNumericId, {
      community_id: sharedNumericId,
      content: 'community tag',
      created: new Date().toISOString(),
      edited: null,
      id: '11',
      is_command: true,
      is_on_directory: false,
      last_used: null,
      locked: false,
      name: 'comm-cmd',
      nsfw: false,
      reference_tag: null,
      user: makeUserPayload('12', '22', 'alice'),
      uses: 0,
    });
    TagCustomCommandsStore.insertUserSingle(sharedNumericId, {
      community_id: null,
      content: 'user tag',
      created: new Date().toISOString(),
      edited: null,
      id: '12',
      is_command: true,
      is_on_directory: false,
      last_used: null,
      locked: false,
      name: 'user-cmd',
      nsfw: false,
      reference_tag: null,
      user: makeUserPayload(sharedNumericId, '33', 'carol'),
      uses: 0,
    });

    const commCmds = TagCustomCommandsStore.getCommunityCommands(sharedNumericId);
    const userCmds = TagCustomCommandsStore.getUserCommands(sharedNumericId);
    assert.equal(commCmds.get('11').name, 'comm-cmd');
    assert.equal(commCmds.get('12'), undefined);
    assert.equal(userCmds.get('12').name, 'user-cmd');
    assert.equal(userCmds.get('11'), undefined);
  } finally {
    resetStores();
  }
});


test('raw.js headers: sets x-user-id/x-community-id, x-community-owner-id only for group DMs, and bypasses /platforms/ routes', async () => {
  resetStores();
  try {
    const userDiscordId = '111111111111111111';
    const userNotsoId = '900000000000000001';
    const ownerDiscordId = '222222222222222222';
    const ownerNotsoId = '900000000000000002';
    const guildDiscordId = '333333333333333333';
    const guildCommunityId = '800000000000000001';
    const groupDmChannelId = '444444444444444444';
    const groupDmCommunityId = '800000000000000002';

    const recordedHeaders = [];
    const client = makeMockRestClient(async (opts) => {
      const hdrs = {};
      for (const [k, v] of opts.headers.entries()) {
        hdrs[k.toLowerCase()] = v;
      }
      recordedHeaders.push({ path: opts.route?.path, headers: hdrs });
      return { ok: true };
    });

    UserStore.insert(makeUserPayload(userNotsoId, userDiscordId, 'caller'));
    UserStore.lastSynced.set(userDiscordId, 'caller|0|||0||');
    UserStore.insert(makeUserPayload(ownerNotsoId, ownerDiscordId, 'owner'));
    UserStore.lastSynced.set(ownerDiscordId, 'owner|0|||0||');

    CommunitySettingsStore.insert(new CommunitySettings(makeCommunityPayload(guildCommunityId, guildDiscordId, 'Guild')));
    CommunitySettingsStore.insert(new CommunitySettings({
      ...makeCommunityPayload(groupDmCommunityId, groupDmChannelId, 'Group DM'),
      discord: null,
    }));
    CommunitySettingsStore.lastSynced.set(groupDmChannelId, `context|||${ownerDiscordId}`);

    // Guild request: x-user-id + x-community-id, NO x-community-owner-id
    await rawRequest(
      {
        channelId: '555',
        client,
        guild: { ownerId: ownerDiscordId },
        guildId: guildDiscordId,
        user: { avatar: null, bot: false, discriminator: '0', globalName: null, id: userDiscordId, username: 'caller' },
      },
      { route: { method: 'GET', path: '/tags' } },
    );

    // Group DM request: x-community-id AND x-community-owner-id
    await rawRequest(
      {
        channel: { id: groupDmChannelId, ownerId: ownerDiscordId },
        channelId: groupDmChannelId,
        client,
        user: { avatar: null, bot: false, discriminator: '0', globalName: null, id: userDiscordId, username: 'caller' },
      },
      { route: { method: 'GET', path: '/tags' } },
    );

    // Platform bypass with empty stores: must NOT call UserStore/CommunitySettingsStore or set x-user-id / x-community-id
    resetStores();
    await rawRequest(
      {
        channelId: '555',
        client,
        guildId: guildDiscordId,
        user: { id: userDiscordId },
      },
      { route: { method: 'GET', path: '/platforms/discord/decoys' } },
    );

    assert.equal(recordedHeaders.length, 3);

    assert.equal(recordedHeaders[0].headers['x-platform'], 'discord');
    assert.equal(recordedHeaders[0].headers['x-user-id'], userNotsoId);
    assert.equal(recordedHeaders[0].headers['x-community-id'], guildCommunityId);
    assert.equal(recordedHeaders[0].headers['x-community-owner-id'], undefined);

    assert.equal(recordedHeaders[1].headers['x-platform'], 'discord');
    assert.equal(recordedHeaders[1].headers['x-user-id'], userNotsoId);
    assert.equal(recordedHeaders[1].headers['x-community-id'], groupDmCommunityId);
    assert.equal(recordedHeaders[1].headers['x-community-owner-id'], ownerNotsoId);

    assert.equal(recordedHeaders[2].headers['x-platform'], 'discord');
    assert.equal(recordedHeaders[2].headers['x-user-id'], undefined);
    assert.equal(recordedHeaders[2].headers['x-community-id'], undefined);
  } finally {
    resetStores();
  }
});


test('TagScript: {platform}, {isdm}, and {tagownerid} evaluate properly across DM, Group DM, and Guild', async () => {
  const tagMeta = {
    tag: {
      id: '1',
      user: makeUserPayload('900000000000000001', '111111111111111111', 'alice'),
    },
  };

  const dmCtx = {
    channel: { id: '10', isDmGroup: false, ownerId: null },
    channelId: '10',
    client: {},
    metadata: tagMeta,
    user: { id: '111111111111111111', isClientOwner: false },
    userId: '111111111111111111',
  };
  const dmRes = await parseTag(dmCtx, '{platform}|{isdm}|{tagownerid}');
  assert.equal(dmRes.text, 'discord|true|111111111111111111');

  const groupDmCtx = {
    channel: { id: '20', isDmGroup: true, ownerId: '222' },
    channelId: '20',
    client: {},
    metadata: tagMeta,
    user: { id: '111111111111111111', isClientOwner: false },
    userId: '111111111111111111',
  };
  const groupDmRes = await parseTag(groupDmCtx, '{platform}|{isdm}|{tagownerid}');
  assert.equal(groupDmRes.text, 'discord|false|111111111111111111');

  const guildCtx = {
    channel: { id: '40', isDmGroup: false, ownerId: null },
    channelId: '40',
    client: {},
    guild: { id: '30', ownerId: '222' },
    guildId: '30',
    metadata: tagMeta,
    user: { id: '111111111111111111', isClientOwner: false },
    userId: '111111111111111111',
  };
  const guildRes = await parseTag(guildCtx, '{platform}|{isdm}|{tagownerid}');
  assert.equal(guildRes.text, 'discord|false|111111111111111111');
});
