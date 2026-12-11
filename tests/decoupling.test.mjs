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
const { editGuildSettings } = require('../lib/api/index.js');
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
      community_id: id,
      disabled_logger_events: 0,
      guild_id: discordGuildId,
      icon: null,
      icon_url: null,
      kind: 'guild',
      loggers: [],
      music: null,
      name,
      prefixes: [],
      rules: [],
      settings: {
        ban_clean: 0,
        moderation_dm_disabled: 0,
        music_dj_role_id: null,
        prefix_command_permissions: 0,
        rules_admin_bypass: true,
        warnings_actions: [],
        warnings_auto: [],
        warnings_auto_exempt: null,
        warnings_expire: 0,
        warnings_window: 0,
      },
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

test('prefix and slash tag edit and rename recognize the linked owner', () => {
  const commands = [
    require('../lib/commands/prefixed/fun/tag.edit.js').default,
    require('../lib/commands/prefixed/fun/tag.rename.js').default,
    require('../lib/commands/interactions/slash/tag/edit.js').TagEditCommand,
    require('../lib/commands/interactions/slash/tag/rename.js').TagRenameCommand,
  ];
  const args = {name: 'renamed', content: 'edited', tag: {user: makeUserPayload('101', '202', 'owner')}};
  for (const command of commands) {
    assert.equal(command.prototype.onBeforeRun({userId: '202'}, args), true);
    assert.equal(command.prototype.onBeforeRun({userId: '101'}, args), false);
  }
});

test('music requester vote exemption requires a linked Discord identity', () => {
  const {canControlMusicItem, MusicVoteKinds} = require('../lib/utils/formatter/commands/music.shared.js');
  const member = {id: '202', guildId: '77', client: {userId: '999'}, roles: new Map(), can: () => false};
  const channel = {voiceStates: new Map(['202', '303', '404'].map(id => [id, {userId: id}]))};
  const control = (item) => canControlMusicItem(member, channel, item, MusicVoteKinds.SKIP, {vote_skip: true});
  assert.equal(control({user_id: '101', discord_id: '202'}), true);
  assert.equal(control({user_id: '202', discord_id: null}), false);
});

test('missing command identities do not become bot-only or personal requests', async () => {
  resetStores();
  const requests = [];
  const client = makeMockRestClient(({route}) => {
    requests.push(route.path);
    if (route.path === '/communities/:communityId') return makeCommunityPayload('222', '333', 'other');
    throw Object.assign(new Error('missing identity'), {response: {statusCode: 404}});
  });
  try {
    const query = {route: {method: 'GET', path: '/tags'}};
    await assert.rejects(rawRequest({client, userId: '111'}, query), /resolve the Discord command user/);
    await assert.rejects(rawRequest({client, guildId: '222'}, query), /resolve community/);
    await assert.rejects(CommunitySettingsStore.resolveContextCommunity({client, guildId: '222'}), /resolve community/);
    assert.equal(await CommunitySettingsStore.resolveContextCommunity({client, channelId: '99'}), null);
    assert.deepEqual(getDiscordCommunityTarget({channel: {id: '88', isDmGroup: true}}),
      {kind: 'context', serverId: '88', ownerDiscordId: null});
    assert.ok(!requests.includes('/tags'));
    assert.equal((await CommunitySettingsStore.getOrFetchById({client}, '222')).discordGuildId, '333');
  } finally {
    resetStores();
  }
});

test('server history and font uploads stop at the first missing scope', async (t) => {
  const i18n = require('../lib/utils/i18n/index.js');
  const history = require('../lib/utils/formatter/commands/moderation.commands.usage.js');
  const fonts = require('../lib/utils/formatter/commands/fonts.add.js');
  t.mock.method(i18n, 'getTranslator', async () => ({language: 'en', translate: key => key}));
  const context = {guildId: '333', user: {isClientOwner: true}, client: makeMockRestClient(() => {
    assert.fail('must not issue a request when the community lookup failed');
  })};
  const lookup = t.mock.method(CommunitySettingsStore, 'getOrFetch', async () => null);
  for (const [command, args] of [[history, {}], [fonts, {server: true, name: 'poster', url: 'font.ttf'}]]) {
    lookup.mock.resetCalls();
    await assert.rejects(command.createMessage(context, args), /resolve community/);
    assert.equal(lookup.mock.callCount(), 1);
  }
});

test('a slow community sync stays shared and member-count changes do not trigger new writes', async (t) => {
  resetStores();
  t.after(resetStores);
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const started = Promise.withResolvers();
  const response = Promise.withResolvers();
  const requests = t.mock.fn(() => {
    started.resolve();
    return response.promise;
  });
  const client = makeMockRestClient(requests);
  const guild = {id: '222', name: 'Guild', memberCount: 10, channels: new Map(), roles: new Map()};
  client.guilds = new Map([[guild.id, guild]]);
  const lookup = () => CommunitySettingsStore.getOrFetch({client}, guild.id);
  const first = lookup();
  await started.promise;
  t.mock.timers.tick(CommunitySettingsStoreModule.FETCH_TIMEOUT);
  assert.equal(await first, null);
  t.mock.timers.tick(CommunitySettingsStoreModule.FAILED_FETCH_RETRY_AFTER + 1);
  assert.equal(await lookup(), null);
  assert.equal(requests.mock.callCount(), 1);

  response.resolve(makeCommunityPayload('111', guild.id, guild.name));
  await new Promise(resolve => setImmediate(resolve));
  guild.memberCount++;
  assert.equal((await lookup()).id, '111');
  assert.equal(requests.mock.callCount(), 1);
  guild.name = 'New name';
  await lookup();
  assert.equal(requests.mock.callCount(), 2);
});

test('a gateway timeout on community sync uses cached settings and backs off before the next PUT', async (t) => {
  resetStores();
  t.after(resetStores);
  t.mock.timers.enable({apis: ['Date'], now: Date.now()});
  const settings = new CommunitySettings(makeCommunityPayload('111', '222', 'Old name'));
  CommunitySettingsStore.insert(settings);
  let healthy = false;
  const request = t.mock.fn(async (options) => {
    assert.equal(options.route.method, 'PUT');
    if (!healthy) throw Object.assign(new Error('Gateway timeout'), {response: {statusCode: 504}});
    return makeCommunityPayload('111', '222', 'New name');
  });
  const client = makeMockRestClient(request);
  const guild = {id: '222', name: 'New name', channels: new Map(), roles: new Map()};
  client.guilds = new Map([[guild.id, guild]]);
  const lookup = () => CommunitySettingsStore.getOrFetch({client}, guild.id);
  assert.equal(await lookup(), settings);
  assert.equal(request.mock.callCount(), 1);
  healthy = true;
  assert.equal(await lookup(), settings);
  assert.equal(request.mock.callCount(), 1);
  t.mock.timers.tick(CommunitySettingsStoreModule.FAILED_FETCH_RETRY_AFTER + 1);
  assert.equal((await lookup()).discord.name, 'New name');
  assert.equal(request.mock.callCount(), 2);
  await lookup();
  assert.equal(request.mock.callCount(), 2);
});

test('cold community reads discard snapshots superseded by a rule event', async () => {
  resetStores();
  const { EventSpewer } = require('detritus-utils');
  const events = new EventSpewer();
  const subscriptions = CommunitySettingsStore.create(new EventSpewer(), events);
  try {
    for (const byId of [false, true]) {
      const started = Promise.withResolvers();
      const response = Promise.withResolvers();
      const client = makeMockRestClient(() => {
        started.resolve();
        return response.promise;
      });
      const pending = byId
        ? CommunitySettingsStore.getOrFetchById({client}, '111')
        : CommunitySettingsStore.getOrFetch({client}, '222', {readOnly: true});
      await started.promise;
      events.emit('GUILD_RULES_UPDATE', {id: '222', community_id: '111', rules: []});
      response.resolve(makeCommunityPayload('111', '222', 'Stale'));
      assert.equal(await pending, null);
      assert.equal(CommunitySettingsStore.getById('111'), null);
    }
  } finally {
    for (const subscription of subscriptions) subscription.remove();
    resetStores();
  }
});

test('unlink invalidates the Discord identity, settings and in-flight profile', async () => {
  resetStores();
  const { EventSpewer } = require('detritus-utils');
  const events = new EventSpewer();
  const subscriptions = UserStore.create(new EventSpewer(), events);
  try {
    const user = {...makeUserPayload('111', '222', 'former'), settings: makeUserSettings('en-US')};
    UserStore.insert(user);
    const started = Promise.withResolvers();
    const response = Promise.withResolvers();
    const client = makeMockRestClient(() => {
      started.resolve();
      return response.promise;
    });
    const pending = UserStore.getOrFetch({client, user: {id: '222', username: 'former'}}, '222', {forceSync: true});
    await started.promise;
    events.emit('USER_UPDATE', {...user, discord_id: null, previous_discord_id: '222'});
    response.resolve(user);
    assert.equal(await pending, null);
    assert.equal(UserStore.getByDiscordId('222'), null);
    assert.equal(UserSettingsStore.getByDiscordId('222'), undefined);
  } finally {
    for (const subscription of subscriptions) subscription.remove();
    resetStores();
  }
});


test('ids & epoch: NotSoBot epoch 1564790400000 and snowflake timestamp extraction', () => {
  assert.equal(NOTSOBOT_EPOCH_MS, 1564790400000);
  assert.equal(SNOWFLAKE_EPOCH, 1564790400000);
  assert.equal(DISCORD_EPOCH_MS, 1420070400000);

  const offsetMs = 6_000_000_000n;
  const validSnowflake = String(offsetMs << 22n);
  assert.equal(notsoSnowflakeTimestamp(validSnowflake), NOTSOBOT_EPOCH_MS + Number(offsetMs));
  assert.equal(discordSnowflakeTimestamp(validSnowflake), DISCORD_EPOCH_MS + Number(offsetMs));
});

test('Discord reminders ignore other platforms in scans, scheduling and delivery', async () => {
  const worker = require('../lib/listeners/reminders.js').default;
  const telegram = {id: '701', platform: 'telegram'};
  const discord = {id: '702', platform: 'discord'};
  const client = makeMockRestClient(options => {
    assert.equal(options.route.method, 'GET');
    assert.equal(options.query.platform, 'discord');
    return {reminders: [telegram, discord]};
  });
  assert.deepEqual(Array.from((await worker.fetchReminders(client, 0, 100)).keys()), ['702']);
  worker.insertReminder({clusterId: 0}, telegram);
  await worker.executeReminder(client, telegram, '');
  assert.equal(worker.isKnown('701'), false);
});

test('logging updates select the guild webhook when Discord and community keys collide', async () => {
  resetStores();
  const {EventSpewer} = require('detritus-utils');
  const events = new EventSpewer();
  const subscriptions = CommunitySettingsStore.create(new EventSpewer(), events);
  const logs = require('../lib/listeners/guildlogging.js').default;
  try {
    const target = new CommunitySettings(makeCommunityPayload('101', '202', 'target'));
    const other = new CommunitySettings(makeCommunityPayload('202', '101', 'other'));
    CommunitySettingsStore.insert(target);
    CommunitySettingsStore.insert(other);
    const logger = {guild_id: '202', channel_id: '303', user_id: '404', webhook_id: '505', webhook_token: 'test-token',
      added: '2026-12-10T00:00:00Z', type: 0, disabled_events: 0, ignored_ids: []};
    events.emit('GUILD_LOGGER_UPDATE', {id: '202', community_id: '101', loggers: [logger]});
    const deliveries = [];
    const shard = {rest: {executeWebhook: (...args) => deliveries.push(args)}};
    assert.equal(await logs.hasLogger(shard, '202', 0), true);
    assert.equal(other.loggers.size, 0);
    const configured = target.loggers.get('0.303');
    assert.equal(configured.channelId, '303');
    await logs.execute(shard, configured, {content: 'test'});
    assert.deepEqual(deliveries.map(([id, token, , guild]) => [id, token, guild]), [['505', 'test-token', '202']]);
    events.emit('GUILD_LOGGER_UPDATE', {id: '202', community_id: '999', loggers: []});
    assert.equal(await logs.hasLogger(shard, '202', 0), true);
    const prefix = {added: logger.added, guild_id: '202', prefix: '!', user_id: '404'};
    const rule = {action: 1, id: '707', target_id: '808', target_type: 2, value: {allow: false}};
    for (const community_id of ['999', '101']) {
      events.emit('GUILD_PREFIX_UPDATE', {id: '202', community_id, prefixes: [prefix]});
      events.emit('GUILD_RULES_UPDATE', {id: '202', community_id, rules: [rule]});
      assert.equal(target.prefixes.size, community_id === '101' ? 1 : 0);
      assert.equal(target.rules.size, community_id === '101' ? 1 : 0);
    }
    events.emit('GUILD_LOGGER_UPDATE', {id: '202', community_id: '101', loggers: []});
    assert.equal(await logs.hasLogger(shard, '202', 0), false);
    events.emit('COMMUNITY_SETTINGS_UPDATE', makeCommunityPayload('101', '909', 'relinked'));
    assert.equal(CommunitySettingsStore.getByDiscordId('202'), null);
    assert.equal(CommunitySettingsStore.getByDiscordId('909'), target);
  } finally {
    for (const subscription of subscriptions) subscription.remove();
    resetStores();
  }
});

test('Discord premium uses NotSoBot sponsor IDs on load, then drops detached guild slots', async () => {
  resetStores();
  const store = require('../lib/stores/premiumservers.js').default;
  const { EventSpewer } = require('detritus-utils');
  const events = new EventSpewer();
  const subscriptions = store.create(new EventSpewer(), events);
  store.loader.reset();
  try {
    const slot = {community_id: '333', discord_guild_id: '222', user_ids: ['111'], discord_user_ids: []};
    let activeSponsors = ['111'];
    const client = makeMockRestClient(({route}) => route.path.endsWith('/sponsors')
      ? {user_ids: activeSponsors} : {communities: [slot], discord_user_ids: []});
    const { UserPremiumTypes } = require('../lib/constants.js');
    UserStore.insert({...makeUserPayload('111', null, 'sponsor'), premium_type: UserPremiumTypes.PREMIUM_PLUS});
    assert.deepEqual((await store.getUsers({client}, '222')).map(user => user.id), ['111']);
    UserStore.insert(makeUserPayload('111', null, 'standalone slot'));
    assert.deepEqual((await store.getUsers({client}, '222')).map(user => user.id), ['111']);
    activeSponsors = [];
    assert.deepEqual(await store.getUsers({client}, '222'), []);
    events.emit('PREMIUM_COMMUNITIES_UPDATE', {...slot, community_id: '444', user_ids: []});
    assert.deepEqual(await store.getUsers({client}, '222'), []);
  } finally {
    for (const subscription of subscriptions) subscription.remove();
    store.clear();
    store.loader.reset();
    resetStores();
  }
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


test('TagScript resolves NotSoSpace IDs for personal DMs, group DMs and guilds', async t => {
  const userId = '900000000000000017';
  const group = '800000000000000011';
  const guild = '800000000000000022';
  const variables = [
    '{platform}', '{isdm}', '{tagownerid}', '{notsospace.user.id}', '{notsospace.community.id}', '{guildid}',
    '{notsospace.user.name}', '{notsospace.user.handle}', '{notsospace.user.url}',
    '{notsospace.community.name}', '{notsospace.community.url}',
  ].join('|');
  let calls = 0;
  const client = makeMockRestClient(async ({route, headers}) => {
    assert.equal(route.path, '/tags/context/space');
    assert.equal(headers.get('x-user-id'), userId);
    const community = headers.get('x-community-id');
    calls++;
    return {
      user_name: 'Alice', user_handle: 'alice', user_url: 'https://notso.space/@alice',
      community_name: community ? 'Tag Club' : '', community_url: community ? `https://notso.space/s/${community}` : '',
    };
  });
  t.mock.method(UserStore, 'getOrFetch', async (_, discordId) => {
    if (discordId === '222') return {id: '800000000000000099'};
    assert.equal(discordId, '111111111111111111');
    return {id: userId};
  });
  t.mock.method(CommunitySettingsStore, 'getOrFetch', async (_, id) => {
    if (id === '30') return {id: guild};
    if (id === '20') return {id: group};
    throw new Error('Community lookup failed');
  });
  const tagMeta = {
    tag: {
      id: '1',
      user: makeUserPayload('900000000000000001', '111111111111111111', 'alice'),
    },
  };

  const dmCtx = {
    channel: { id: '10', isDmGroup: false, ownerId: null },
    channelId: '10',
    client,
    metadata: tagMeta,
    user: { id: '111111111111111111', isClientOwner: false },
    userId: '111111111111111111',
  };
  const dmRes = await parseTag(dmCtx, variables);
  assert.equal(dmRes.text, `discord|true|111111111111111111|${userId}||0|Alice|alice|https://notso.space/@alice||`);

  const groupDmCtx = {
    channel: { id: '20', isDmGroup: true, ownerId: '222' },
    channelId: '20',
    client,
    metadata: tagMeta,
    user: { id: '111111111111111111', isClientOwner: false },
    userId: '111111111111111111',
  };
  const groupDmRes = await parseTag(groupDmCtx, variables);
  assert.equal(groupDmRes.text, `discord|false|111111111111111111|${userId}|${group}|0|Alice|alice|https://notso.space/@alice|Tag Club|https://notso.space/s/${group}`);

  const guildCtx = {
    channel: { id: '40', isDmGroup: false, ownerId: null },
    channelId: '40',
    client,
    guild: { id: '30', ownerId: '222' },
    guildId: '30',
    metadata: tagMeta,
    user: { id: '111111111111111111', isClientOwner: false },
    userId: '111111111111111111',
  };
  const guildRes = await parseTag(guildCtx, variables);
  assert.equal(guildRes.text, `discord|false|111111111111111111|${userId}|${guild}|30|Alice|alice|https://notso.space/@alice|Tag Club|https://notso.space/s/${guild}`);
  assert.equal(calls, 3);
  await assert.rejects(parseTag({...guildCtx, guildId: '99'}, '{notsospace.community.id}'), /Community lookup failed/);
});


test('CommunitySettings: warningsAuto nested under discord.settings, editGuildSettings preserves rules/warningsAuto, and lastKnown fallback stays accessible', async () => {
  resetStores();
  try {
    const communityId = '600000000000000001';
    const guildId = '700000000000000001';
    const basePayload = makeCommunityPayload(communityId, guildId, 'Rule Server');
    const rule = {
      action: 1,
      added: '2026-12-10T00:00:00Z',
      admin_bypass: null,
      category: null,
      command: null,
      id: '910000000000000001',
      target_id: '800000000000000001',
      target_type: 2,
      user_id: '111111111111111111',
      value: { allow: false, message: null },
    };
    const autoWarnRule = {
      automod_rule_id: null,
      channel_id: null,
      delete_message: true,
      exempt: null,
      limit: null,
      trigger: 'blocked_command',
      warnings: 1,
    };
    basePayload.discord.rules = [rule];
    basePayload.discord.prefixes = [{ added: '2026-12-10T00:00:00Z', guild_id: guildId, prefix: '!', user_id: '1' }];
    basePayload.discord.loggers = [{ added: '2026-12-10T00:00:00Z', channel_id: '800000000000000002', guild_id: guildId, ignored_ids: [], type: 1, user_id: '1' }];
    basePayload.discord.settings.warnings_auto = [autoWarnRule];

    const settings = new CommunitySettings(basePayload);
    assert.equal(settings.warningsAuto.length, 1);
    assert.equal(settings.warningsAuto[0].trigger, 'blocked_command');
    assert.equal(settings.rules.size, 1);

    CommunitySettingsStore.insert(settings);

    const updatedAutoWarn = { ...autoWarnRule, warnings: 2 };
    const calls = [];
    const client = makeMockRestClient(async (opts) => {
      calls.push({ method: opts.route?.method, path: opts.route?.path, body: opts.body });
      return {
        ...basePayload.discord,
        settings: {
          ...basePayload.discord.settings,
          warnings_auto: [updatedAutoWarn],
        },
      };
    });

    const updated = await editGuildSettings({ client }, guildId, { warningsAuto: [updatedAutoWarn] });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'PATCH');
    assert.equal(calls[0].path, '/communities/:communityId/discord');
    assert.equal(updated.warningsAuto.length, 1);
    assert.equal(updated.warningsAuto[0].warnings, 2);
    assert.equal(updated.rules.size, 1);
    assert.equal(updated.prefixes.size, 1);
    assert.equal(updated.loggers.size, 1);

    // Simulate primary 2-hour cache expiry leaving only `lastKnown`
    CommunitySettingsStore.lastUsed.set(communityId, 0);
    assert.equal(CommunitySettingsStore.getByDiscordId(guildId), null);
    CommunitySettingsStore.failedFetches.set(guildId, Date.now());
    assert.equal(await CommunitySettingsStore.getOrFetch({client}, guildId), updated);
    const fallback = CommunitySettingsStore.getForUpdateByDiscordId(guildId);
    assert.ok(fallback);
    assert.equal(fallback.warningsAuto.length, 1);
    assert.equal(fallback.warningsAuto[0].warnings, 2);
    assert.equal(fallback.rules.size, 1);
    assert.equal(CommunitySettingsStore.discordServerIds.get(guildId), communityId);
  } finally {
    resetStores();
  }
});
