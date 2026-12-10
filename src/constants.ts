import {
  ChannelTypes,
  DetritusKeys,
  DiscordKeys,
  GuildExplicitContentFilterTypes,
  Locales as DiscordLocales,
  Permissions,
  PresenceStatuses as Statuses,
  UserFlags as DiscordUserFlags,
  VerificationLevels,
} from 'detritus-client/lib/constants';
import { CommandRatelimitOptions } from 'detritus-client/lib/commandratelimit';


export const MAX_MEMBERS_SAFE = 10000;
// guilds above this many members are never loaded in full (`requestAllGuildMembers`), the members stay cached for good
// and Blox Fruits (3.8m members, shard 628) alone would be more than a cluster's whole heap. name lookups search
// discord instead (`requestGuildMembersByName`), the rest use the members already cached
export const MAX_MEMBERS_FULL_REQUEST = 100000;

// first stderr line of ffmpeg's banner in notsocode (BtbN builds: `ffmpeg version n8.1.1-...`), any major version
export const CODE_EXECUTION_FFMPEG_STDERR_BANNER = /^ffmpeg version n\d+\./;
export const MOMENT_FORMAT = 'y [years], w [weeks], d [days], h [hours], m [minutes], s [seconds]';
export const SNOWFLAKE_EPOCH = 1564790400000;
export const ZERO_WIDTH_SPACE = '\u200b';

export const ONE_DAY = 24 * 60 * 60 * 1000;

// how long an edited trigger reruns its command (and we remember its reply in memory)
export const COMMAND_EDIT_DURATION = 15 * 60 * 1000;

// how many of the channel's latest messages (cached, then fetched) are searched for media
export const MEDIA_HISTORY_LIMIT = 25;


// application emojis (`status-icons/` in the workspace has their svgs and render-icons.js). only for text that renders
// custom emojis (content, descriptions, titles, field values), never button/select labels, footers or audit log reasons
export enum StatusEmojis {
  NO = '<:no:1571271465448378570>',
  // a server rule blocks it, the same stop sign a rule-blocked prefixed command gets reacted with
  NOT_ALLOWED = '<:not_allowed:1571271466404544654>',
  WARNING = '<:warning:1571271469319717024>',
  YES = '<:yes:1571271470292664370>',
}


// `code` of every notsobot api error response, mirrors notsobot.api's ApiErrorCodes
export enum ApiErrorCodes {
  UNKNOWN = 0,

  UNKNOWN_APPLICATION = 10001,
  UNKNOWN_FILE = 10002,
  UNKNOWN_VOICE = 10003,
  NO_CLONED_VOICES = 10004,
  UNKNOWN_COMMAND = 10005,
  UNKNOWN_JOB = 10006,
  UNKNOWN_REMINDER = 10007,
  UNKNOWN_USER = 10008,
  UNKNOWN_TAG = 10009,
  UNKNOWN_TAG_VARIABLE = 10010,
  UNKNOWN_TAG_DIRECTORY_ITEM = 10011,
  UNKNOWN_SERVER = 10012,
  UNKNOWN_TTS_VOICE = 10013,
  UNKNOWN_LOCATION = 10014,
  NO_TAGS_FOUND = 10015,
  UNKNOWN_CONTENT_FLAG = 10016,
  UNKNOWN_REPORT = 10017,
  UNKNOWN_LLM_RESPONSE = 10018,
  UNKNOWN_TAG_DIRECTORY_ASSET = 10020,
  UNKNOWN_TAG_DIRECTORY_EDIT_REQUEST = 10021,
  UNKNOWN_GUILD_LIST_ITEM = 10022,
  UNKNOWN_LLM_MEMORY = 10023,
  UNKNOWN_TIMED_BAN = 10024,
  UNKNOWN_PREMIUM_SERVER = 10025,
  UNKNOWN_GUILD_RULE = 10026,
  UNKNOWN_IDENTITY = 10027,
  UNKNOWN_VOICE_CLIP = 10028,
  UNKNOWN_GUILD_LLM_KNOWLEDGE = 10029,
  UNKNOWN_MUSIC_QUEUE_ITEM = 10030,
  UNKNOWN_VOICE_NODE = 10031,
  UNKNOWN_GUILD_WARNING = 10033,
  UNKNOWN_GUILD_REPORT = 10034,
  UNKNOWN_USER_WARNING = 10035,
  UNKNOWN_GUILD_LOGGER = 10036,

  UNAUTHORIZED = 20001,
  BOTS_CANNOT_USE_ENDPOINT = 20002,
  USERS_CANNOT_USE_ENDPOINT = 20003,
  MISSING_ACCESS = 20004,
  PREMIUM_REQUIRED = 20005,
  NSFW_CHANNEL_REQUIRED = 20006,

  MAX_APPLICATIONS = 30001,
  MAX_GUILD_ALLOWLIST = 30002,
  MAX_GUILD_BLOCKLIST = 30003,
  MAX_GUILD_COMMANDS_ALLOWLIST = 30004,
  MAX_GUILD_COMMANDS_BLOCKLIST = 30005,
  MAX_GUILD_PREFIXES = 30006,
  MAX_GUILD_LOGGERS = 30007,
  MAX_REMINDERS = 30008,
  MAX_TAG_BLOBS = 30009,
  MAX_TAG_VARIABLES = 30010,
  MAX_TAGS = 30011,
  MAX_CUSTOM_COMMANDS = 30012,
  MAX_TAG_DIRECTORY = 30013,
  MAX_VOICE_CLONES = 30014,
  MAX_REPORTS = 30015,
  RATELIMITED = 30016,
  MAX_REPORT_MESSAGES = 30019,
  MAX_TAG_DIRECTORY_ASSETS = 30018,
  MAX_LLM_MEMORIES = 30020,
  MAX_TIMED_BANS = 30021,
  MAX_PREMIUM_SERVERS = 30022,
  PREMIUM_SERVER_COOLDOWN = 30023,
  MAX_GUILD_RULES = 30024,
  SERVER_AI_LIMIT = 30025,
  MAX_VOICE_CLIPS = 30026,
  MAX_GUILD_LLM_KNOWLEDGE = 30027,
  MAX_MUSIC_QUEUE_ITEMS = 30028,
  MAX_GUILD_WARNINGS = 30029,
  MAX_GUILD_REPORTS = 30030,
  MAX_GUILD_REPORT_MESSAGES = 30031,
  CREDITS_LIMIT = 30033,
  MAX_GUILD_DECOYS = 30034,
  RENDER_LIMIT = 30046,

  INVALID_FILE_TYPE = 40001,
  NOT_ENOUGH_FILES = 40002,
  UNSUPPORTED_MIMETYPE = 40003,
  FILE_TOO_LARGE = 40004,
  UNSUPPORTED_UPLOAD_TYPE = 40005,
  MEDIA_DOWNLOAD_TIMEOUT = 40006,
  MEDIA_DOWNLOAD_FAILED = 40007,
  MEDIA_NOT_FOUND_IN_URL = 40008,
  MEDIA_EMPTY_RESPONSE = 40009,
  MEDIA_BLOCKED_NSFW = 40010,
  MEDIA_BLOCKED_GUIDELINES = 40011,
  MEDIA_NOT_HOSTED_NSFW = 40012,
  MEDIA_NOT_HOSTED_GUIDELINES = 40013,
  MEDIA_TOO_LARGE_NOT_HOSTED_NSFW = 40014,
  MEDIA_TOO_LARGE_NOT_HOSTED_GUIDELINES = 40015,
  MEDIA_RESPONSE_TOO_LARGE = 40016,
  MISSING_AUDIO_SOURCE = 40017,
  INVALID_CONVERSION = 40018,
  MEDIA_TOO_LONG = 40019,
  URL_FETCH_FAILED = 40020,
  MEDIA_TOO_SHORT = 40021,
  NO_FACES_DETECTED = 40022,
  NO_LABELS_DETECTED = 40023,
  MEDIA_TOO_MANY_FRAMES = 40024,
  MEDIA_DIMENSIONS_TOO_LARGE = 40025,
  MEDIA_NO_STREAMS = 40026,
  MEDIA_NO_FRAMES = 40027,
  MEDIA_REDIRECT_LOOP = 40028,
  MEDIA_NOT_EMBEDDABLE = 40029,
  TEXT_BLOCKED_GUIDELINES = 40030,
  MEDIA_CORRUPTED = 40031,
  MEDIA_PROCESSING_FAILED = 40032,
  PROJECT_TOO_COMPLEX = 40033,
  NO_TEXT_DETECTED = 40034,

  INVALID_FORM_BODY = 50001,
  INVALID_HEADER = 50002,
  OAUTH_CODE_MISSING = 50003,
  INVALID_GUILD_LIST_TYPE = 50004,
  GUILD_LIST_TYPE_REQUIRES_GUILD_ID = 50005,
  GUILD_LOGGER_TYPE_CONFLICT = 50006,
  REMINDER_TIMESTAMP_IN_PAST = 50007,
  TAG_STORAGE_ID_MISMATCH = 50008,
  INVALID_TAG_STORAGE_TYPE = 50009,
  TAG_BLOB_TOO_LARGE = 50010,
  TAG_LOCKED = 50011,
  TAG_CANNOT_REFERENCE_ITSELF = 50012,
  TAG_REFERENCE_UNKNOWN = 50013,
  TAG_CANNOT_REFERENCE_ALIAS = 50014,
  TAG_NAME_TAKEN = 50015,
  TAG_DIRECTORY_CANNOT_PUBLISH_ALIAS = 50016,
  TAG_DIRECTORY_PENDING_VERIFICATION = 50017,
  TAG_DIRECTORY_NAME_TAKEN = 50018,
  TAG_DIRECTORY_ALREADY_PENDING = 50019,
  TAG_DIRECTORY_ALREADY_VERIFIED = 50020,
  TAG_DIRECTORY_ALREADY_UNVERIFIED = 50021,
  TAG_DIRECTORY_CANNOT_UNVERIFY_VERIFIED = 50022,
  VOICE_CLONE_TYPE_NOT_SUPPORTED = 50023,
  TEXT_UNSUPPORTED_CHARACTERS = 50024,
  MEDIASCRIPT_ERROR = 50025,
  INVALID_AI_MODEL_SETTING = 50026,
  TTS_VOICE_DEPRECATED = 50027,
  TTS_TEXT_TOO_LONG = 50028,
  TTS_LANGUAGE_NOT_SUPPORTED = 50029,
  INVALID_VANITY = 50030,
  TAG_IMPORT_INVALID = 50031,
  TAG_DIRECTORY_VERIFICATION_REQUIRES_DESCRIPTION = 50032,
  TAG_DIRECTORY_VERIFICATION_REQUIRES_CATEGORY = 50033,
  TAG_DIRECTORY_ASSETS_REQUIRE_PENDING = 50034,
  TAG_DIRECTORY_EDIT_REQUEST_REQUIRES_VERIFIED = 50035,
  TAG_DIRECTORY_EDIT_REQUEST_NOT_DRAFT = 50036,
  TAG_DIRECTORY_EDIT_REQUEST_NOT_PENDING = 50037,
  TAG_DIRECTORY_EDIT_REQUEST_NO_CHANGES = 50038,
  TIMED_BAN_TIMESTAMP_IN_PAST = 50039,
  VOICE_CLIP_LAST = 50042,
  VOICE_HAS_NO_CLIPS = 50043,
  MUSIC_COLLECTION_NOT_SUPPORTED = 50044,
  MUSIC_URL_NOT_SUPPORTED = 50045,
  MUSIC_TRACK_TOO_LONG = 50046,
  MUSIC_TRACK_ALREADY_QUEUED = 50047,
  MUSIC_PREMIUM_REQUIRED = 50048,
  GUILD_REPORTS_DISABLED = 50049,

  DISCORD_OAUTH_ERROR = 60001,
  DISCORD_OAUTH_SCOPE_MISMATCH = 60002,
  DISCORD_FETCH_FAILED = 60003,
  SAFETY_SCAN_FAILED = 60004,
  SEARCH_FAILED = 60005,
  CONTENT_VISION_FAILED = 60006,
  EXTERNAL_SERVICE_FAILED = 60007,
  EXTERNAL_SERVICE_TIMEOUT = 60008,
  CODE_EXECUTION_FAILED = 60009,
  TTS_FAILED = 60010,
  DISCORD_RATELIMITED = 60011,
  DISCORD_API_ERROR = 60012,
  CODE_EXECUTION_TIMEOUT = 60013,

  SERVER_MISCONFIGURED = 90001,
  DISCORD_INFO_UNAVAILABLE = 90002,
  VANITY_GENERATION_FAILED = 90003,
  JOB_TIMEOUT = 90004,
  JOB_TERMINATED = 90005,
  JOB_EXPIRED = 90006,
  NOT_IMPLEMENTED = 90007,
}


export enum CodeLanguages {
//  ADA = 'ADA',
  BASH = 'BASH',
//  BEFUNGE_93 = 'BEFUNGE_93',
//  BQN = 'BQN',
  BRAINFUCK = 'BRAINFUCK',
  BUN = 'BUN',
////  BRACHYLOG = 'BRACHYLOG',
  C = 'C',
//  C_CLANG = 'C_CLANG',
//  C_OBJECTIVE = 'C_OBJECTIVE',
  C_PLUS_PLUS = 'C_PLUS_PLUS',
//  C_PLUS_PLUS_CLANG = 'C_PLUS_PLUS_CLANG',
//  C_PLUS_PLUS_VC_PLUS_PLUS = 'C_PLUS_PLUS_VC_PLUS_PLUS',
  C_SHARP = 'C_SHARP',
//  C_VC = 'C_VC',
//  CJAM = 'CJAM',
//  CLOJURE = 'CLOJURE',
////  COBOL = 'COBOL',
  COFFEESCRIPT = 'COFFEESCRIPT',
  COW = 'COW',
//  CRYSTAL = 'CRYSTAL',
  D = 'D',
  DART = 'DART',
  DENO = 'DENO',
//  DRAGON = 'DRAGON',
  ELIXIR = 'ELIXIR',
////  EMACS = 'EMACS',
  EMOJICODE = 'EMOJICODE',
  ERLANG = 'ERLANG',
////  FORTE = 'FORTE',
//  FORTH = 'FORTH',
  FORTRAN = 'FORTRAN',
//  FREEBASIC = 'FREEBASIC',
//  F_SHARP = 'F_SHARP',
//  GAWK = 'GAWK',
  GOJQ = 'GOJQ',
  GOLANG = 'GOLANG',
////  GOLFSCRIPT = 'GOLFSCRIPT',
////  GROOVY = 'GROOVY',
//  HASKELL = 'HASKELL',
//  HAXE = 'HAXE',
//  HUSK = 'HUSK',
//  IVERILOG = 'IVERILOG',
////  JAPT = 'JAPT',
  JAVA = 'JAVA',
////  JELLY = 'JELLY',
  KOTLIN = 'KOTLIN',
//  LISP = 'LISP',
  LOLCODE = 'LOLCODE',
  LUA = 'LUA',
////  MATLAB = 'MATLAB',
  NASM = 'NASM',
  NASM_64 = 'NASM_64',
  NODE = 'NODE',
//  OCAML = 'OCAML',
//  OCTAVE = 'OCTAVE',
//  ORACLE = 'ORACLE',
//  PASCAL = 'PASCAL',
  PERL = 'PERL',
  PHP = 'PHP',
//// PONYLANG = 'PONYLANG',
  PROLOG = 'PROLOG',
  PYTHON = 'PYTHON',
  PYTHON_2 = 'PYTHON_2',
//  R = 'R',
  RUBY = 'RUBY',
  RUST = 'RUST',
//  SCALA = 'SCALA',
////  SMALLTALK = 'SMALLTALK',
  SQLITE_3 = 'SQLITE_3',
  SWIFT = 'SWIFT',
//  TCL = 'TCL',
  TYPESCRIPT = 'TYPESCRIPT',
//  V_LANG = 'V_LANG',
//  VB_NET = 'VB_NET',
//  VYXAL = 'VYXAL',
//  YEETHON = 'YEETHON',
//  ZIG = 'ZIG',
}

export const CodeLanguagesToName = Object.freeze({
//  [CodeLanguages.ADA]: ['ada'],
  [CodeLanguages.BASH]: ['bash', 'sh', 'zsh'],
//  [CodeLanguages.BEFUNGE_93]: ['befunge93'],
//  [CodeLanguages.BQN]: ['bqn'],
  [CodeLanguages.BRAINFUCK]: ['brainfuck', 'bf'],
  [CodeLanguages.BUN]: ['bun'],
////  [CodeLanguages.BRACHYLOG]: ['brachylog'],
  [CodeLanguages.C]: ['c', 'c(gcc)', 'h'],
//  [CodeLanguages.C_CLANG]: ['c(clang)'],
//  [CodeLanguages.C_OBJECTIVE]: ['objectivec', 'mm', 'objc', 'obj-c', 'obj-c++', 'objective-c++', 'objective-c', 'oc'],
  [CodeLanguages.C_PLUS_PLUS]: ['c++', 'cpp', 'c++(gcc)', 'h++', 'hpp', 'cxx', 'hxx', 'cc', 'hh'],
//  [CodeLanguages.C_PLUS_PLUS_CLANG]: ['c++(clang)'],
//  [CodeLanguages.C_PLUS_PLUS_VC_PLUS_PLUS]: ['c++(vc++)'],
  [CodeLanguages.C_SHARP]: ['c#', 'cs', 'csharp'],
//  [CodeLanguages.C_VC]: ['c(vc)'],
//  [CodeLanguages.CJAM]: ['cjam'],
//  [CodeLanguages.CLOJURE]: ['clojure', 'clj'],
////  [CodeLanguages.COBOL]: ['cobol'],
  [CodeLanguages.COFFEESCRIPT]: ['coffeescript', 'coffee', 'cson', 'iced'],
  [CodeLanguages.COW]: ['cow'],
//  [CodeLanguages.CRYSTAL]: ['crystal'],
  [CodeLanguages.D]: ['d'],
  [CodeLanguages.DART]: ['dart'],
  [CodeLanguages.DENO]: ['deno'],
//  [CodeLanguages.DRAGON]: ['dragon'],
  [CodeLanguages.ELIXIR]: ['elixir', 'ex'],
////  [CodeLanguages.EMACS]: ['emacs'],
  [CodeLanguages.EMOJICODE]: ['emojicode', 'emoji'],
  [CodeLanguages.ERLANG]: ['erlang', 'erl'],
//  [CodeLanguages.F_SHARP]: ['f#', 'fs', 'fsharp'],
////  [CodeLanguages.FORTE]: ['forte'],
//  [CodeLanguages.FORTH]: ['forth'],
  [CodeLanguages.FORTRAN]: ['fortran', 'fort', 'f90', 'f95'],
//  [CodeLanguages.FREEBASIC]: ['freebasic'],
//  [CodeLanguages.GAWK]: ['gawk'],
  [CodeLanguages.GOJQ]: ['gojq'],
  [CodeLanguages.GOLANG]: ['go', 'golang'],
////  [CodeLanguages.GOLFSCRIPT]: ['golfscript', 'golf'],
////  [CodeLanguages.GROOVY]: ['groovy'],
//  [CodeLanguages.HASKELL]: ['haskell', 'hs'],
//  [CodeLanguages.HAXE]: ['haxe', 'hx'],
//  [CodeLanguages.HUSK]: ['husk'],
//  [CodeLanguages.IVERILOG]: ['iverilog'],
////  [CodeLanguages.JAPT]: ['japt'],
  [CodeLanguages.JAVA]: ['java', 'jsp'],
////  [CodeLanguages.JELLY]: ['jelly'],
  [CodeLanguages.KOTLIN]: ['kotlin', 'kot', 'kt'],
//  [CodeLanguages.LISP]: ['commonlisp', 'lisp'],
  [CodeLanguages.LOLCODE]: ['lolcode', 'lol'],
  [CodeLanguages.LUA]: ['lua'],
//  [CodeLanguages.MATLAB]: ['matlab', 'matl'],
//  [CodeLanguages.MYSQL]: ['mysql'],
  [CodeLanguages.NASM]: ['nasm', 'nasm32', 'asm', 'assembly'],
  [CodeLanguages.NASM_64]: ['nasm64', 'asm64', 'assembly64'],
  [CodeLanguages.NODE]: ['javascript', 'js', 'node.js', 'node', 'jsx'],
//  [CodeLanguages.OCAML]: ['ocaml', 'ml'],
//  [CodeLanguages.OCTAVE]: ['octave'],
//  [CodeLanguages.ORACLE]: ['oracle'],
//  [CodeLanguages.PASCAL]: ['pascal'],
  [CodeLanguages.PERL]: ['perl', 'pl', 'pm'],
  [CodeLanguages.PHP]: ['php'],
////  [CodeLanguages.PONYLANG]: ['pony'],
////  [CodeLanguages.POSTGRES_SQL]: ['postgresql', 'psql', 'postgres'],
  [CodeLanguages.PROLOG]: ['prolog', 'pro'],
  [CodeLanguages.PYTHON]: ['python', 'python3', 'py', 'py3'],
  [CodeLanguages.PYTHON_2]: ['python2', 'python2.7', 'py2.7', 'py2'],
//  [CodeLanguages.R]: ['r'],
  [CodeLanguages.RUBY]: ['ruby', 'rb'],
  [CodeLanguages.RUST]: ['rust', 'rs'],
//  [CodeLanguages.SCALA]: ['scala'],
////  [CodeLanguages.SCHEME]: ['scheme'],
////  [CodeLanguages.SMALLTALK]: ['smalltalk'],
////  [CodeLanguages.SQL_SERVER]: ['sqlserver'],
  [CodeLanguages.SQLITE_3]: ['sqlite3', 'sqlite'],
  [CodeLanguages.SWIFT]: ['swift'],
//  [CodeLanguages.TCL]: ['tcl', 'tk'],
  [CodeLanguages.TYPESCRIPT]: ['typescript', 'ts'],
//  [CodeLanguages.V_LANG]: ['vlang'],
//  [CodeLanguages.VB_NET]: ['vbnet', 'visualbasic', 'vb'],
//  [CodeLanguages.VYXAL]: ['vyxal'],
//  [CodeLanguages.YEETHON]: ['yeethon'],
//  [CodeLanguages.ZIG]: ['zig'],
});


// Uploaded with every command (`PUT /commands`) and shown on notsobot.com and in `help`.
export enum CommandCategories {
  AI = 'AI',
  AUDIO = 'AUDIO',
  CONVERSION = 'CONVERSION',
  EFFECTS = 'EFFECTS',
  // images made to look like a screenshot of a message, post, comment or review (`quote`, `tweet`, ...)
  FAKE = 'FAKE',
  FUN = 'FUN',
  GAMES = 'GAMES',
  INFO = 'INFO',
  MODERATION = 'MODERATION',
  MUSIC = 'MUSIC',
  OWNER = 'OWNER',
  PERSONAL = 'PERSONAL',
  SEARCH = 'SEARCH',
  SERVER = 'SERVER',
  TAGS = 'TAGS',
  UTILITY = 'UTILITY',
}

export const CommandCategoryNames: Record<CommandCategories, string> = Object.freeze({
  [CommandCategories.AI]: 'AI',
  [CommandCategories.AUDIO]: 'Audio',
  [CommandCategories.CONVERSION]: 'Downloads & Media Tools',
  [CommandCategories.EFFECTS]: 'Image & Video Effects',
  [CommandCategories.FAKE]: 'Fake Screenshots',
  [CommandCategories.FUN]: 'Fun',
  [CommandCategories.GAMES]: 'Games',
  [CommandCategories.INFO]: 'Info',
  [CommandCategories.MODERATION]: 'Moderation',
  [CommandCategories.MUSIC]: 'Music',
  [CommandCategories.OWNER]: 'Bot Owner',
  [CommandCategories.PERSONAL]: 'Personal Settings',
  [CommandCategories.SEARCH]: 'Search',
  [CommandCategories.SERVER]: 'Server Setup',
  [CommandCategories.TAGS]: 'Tags',
  [CommandCategories.UTILITY]: 'Utility',
});

// `.pipe` accepts commands from these categories, unless a command sets `pipeable` explicitly
// a pipe that runs as one mediascript job takes up to `MAX_PIPE_COMMANDS`, one that runs a job per step (a command
// without a mediascript version in it) `MAX_PIPE_COMMANDS_STEPS`, every step there is a whole job and a round trip
export const MAX_PIPE_COMMANDS = 10;
export const MAX_PIPE_COMMANDS_STEPS = 5;

export const PIPEABLE_COMMAND_CATEGORIES: ReadonlyArray<CommandCategories> = Object.freeze([
  CommandCategories.AI,
  CommandCategories.AUDIO,
  CommandCategories.CONVERSION,
  CommandCategories.EFFECTS,
]);

// Slash-only commands have no prefixed twin to inherit a category from; matched by id prefix,
// first match wins (so the more specific prefixes come first).
export const SLASH_COMMAND_CATEGORY_FALLBACKS: ReadonlyArray<[string, CommandCategories]> = Object.freeze([
  ['server.', CommandCategories.SERVER],
  ['settings.', CommandCategories.PERSONAL],
  ['media.', CommandCategories.CONVERSION],
  ['tag.', CommandCategories.TAGS],
  ['moderation.', CommandCategories.MODERATION],
  ['reminder.', CommandCategories.UTILITY],
  ['music.', CommandCategories.MUSIC],
  ['game.', CommandCategories.GAMES],
  ['owner.', CommandCategories.OWNER],
  ['help', CommandCategories.UTILITY],
  // `/editor`, beside Edit Media/Edit Avatar (`media.aiv.edit`)
  ['editor', CommandCategories.CONVERSION],
  // `/mess-around`, the Mess Around activity (editor-or-games choice)
  ['mess-around', CommandCategories.FUN],
  // `/games play`, the activity's game rooms (the in-chat games under `/games` kept their `game.` ids)
  ['games', CommandCategories.GAMES],
] as Array<[string, CommandCategories]>);


export enum CommandTypes {
  PREFIXED = 0,
  APPLICATION_SLASH = 1,
  APPLICATION_MENU_USER = 2,
  APPLICATION_MENU_MESSAGE = 3,
  // a prefixed command run with `@NotSoBot` as its prefix, only for usage stats (the api names it like PREFIXED and stores
  // its response's `message_trigger_type` as PREFIXED)
  MENTION = 4,
}


export const DateMomentLogFormat = 'MM/DD/YY, h:mm:ss a z';

export const DateMomentOptions = Object.freeze({
  trim: 'both mid',
});

export const DateOptions = Object.freeze({
  timeZone: 'America/New_York',
});


export const DiscordEmojis = Object.freeze({
  CHAN: {
    BADGE_MOD: '<:4chan_mod:1561507810787860531>',
    CLOSED: '<:4chan_closed:1561507808749420565>',
    STICKIED: '<:4chan_stickied:1561507807063179344>',
  },
  DISCORD_BADGES: {
    [DiscordUserFlags.STAFF]: '<:d_staff:1561507805972930652> ',
    [DiscordUserFlags.PARTNER]: '<:d_partner:1561507804693663846>',
    [DiscordUserFlags.HYPESQUAD]: '<:d_hypesquad:1561510289189380207>',
    [DiscordUserFlags.BUG_HUNTER_LEVEL_1]: '<:d_bug_hunter_level_1:1561507801908383754>',
    [DiscordUserFlags.HYPESQUAD_ONLINE_HOUSE_1]: '<:d_hypesquad_bravery:1561507802936119460>',
    [DiscordUserFlags.HYPESQUAD_ONLINE_HOUSE_2]: '<:d_hypesquad_brilliance:1561508431523745804>',
    [DiscordUserFlags.HYPESQUAD_ONLINE_HOUSE_3]: '<:d_hypesquad_balance:1561508429812731986>',
    [DiscordUserFlags.PREMIUM_EARLY_SUPPORTER]: '<:d_early_supporter:1561508437009891398>',
    [DiscordUserFlags.BUG_HUNTER_LEVEL_2]: '<:d_bug_hunter_level_2:1561508428516687932>',
    [DiscordUserFlags.VERIFIED_DEVELOPER]: '<:d_verified_developer:1561508435403608125>',
    [DiscordUserFlags.DISCORD_CERTIFIED_MODERATOR]: '<:d_certified_moderator:1561508446325444680>',
  },
  DISCORD_TAG_BOT: '<:d_tag_bot_1:1561508421164081243><:d_tag_bot_2:1561508422266912849>',
  DISCORD_TAG_SYSTEM: '<:d_tag_system_1:1561508423638589450><:d_tag_system_2:1561508425517768714>',
  // the music controls' buttons (`music-icons/` in the workspace has their svgs)
  MUSIC: {
    PAUSE: '<:music_pause:1563424004654633000>',
    PLAY: '<:music_play:1563424005787230279>',
    RESTART: '<:music_restart:1563424006944591953>',
    SKIP: '<:music_skip:1563424008681164842>',
  },
  // each site's icon before a post's site under `.embed`/auto-embed media, by provider (`site-icons/` in the workspace has
  // them as provider.png). empty until they're uploaded as application emojis, `formatPost` leaves an empty one out
  POST_SITES: {
    bluesky: '<:bluesky:1571255991662682173>',
    facebook: '<:facebook:1571255992593817671>',
    instagram: '<:instagram:1571255993575411922>',
    pinterest: '<:pinterest:1571255994603020409>',
    reddit: '<:reddit:1571255995152339037>',
    streamable: '<:streamable:1571255996569882704>',
    threads: '<:threads:1571255997803003934>',
    tiktok: '<:tiktok:1571255998608449556>',
    tumblr: '<:tumblr:1571255999329865828>',
    x: '<:x_:1571256000563126413>',
    youtube: '<:youtube:1571256001695326278>',
  } as Record<string, string>,
  // NotSoPremium tier Polaris star badges (`notsoart/premium-icons/badge-notsopremium{,-plus,-max}.png`).
  NOTSOPREMIUM: {
    MAX: '<:badge_notsopremium_max:1578156692888096919>',
    PLUS: '<:badge_notsopremium_plus:1578156694704361613>',
    PREMIUM: '<:badge_notsopremium:1578156696969154600>',
  },
  TYPING: '<a:typingdown:1561506806667149412>',
});


// application emojis used as reactions (`status-icons/` in the workspace), `message.react` takes them as `name:id`
export const DiscordReactionEmojis = Object.freeze({
  // the red thinking stop sign that took over from stopthonk, on prefixed commands a server's rules block
  NOT_ALLOWED: {id: '1571271466404544654', name: 'not_allowed'},
  WAIT: {id: '1571271467323101416', name: 'ratelimited'},
  // a post in the decoy channel, until they press "I'm not a bot" or get removed
  WARNING: {id: '1571271469319717024', name: 'warning'},
});


export enum DiscordSkuIds {
  USER_NOTSOPREMIUM = '1182569865735831582',
  USER_NOTSOPREMIUM_PLUS = '1318864356179710044',
  USER_NOTSOPREMIUM_MAX = '1492322196146618429',
}


export enum DownloadQualities {
  QUALITY_1440 = '1440p',
  QUALITY_1080 = '1080p',
  QUALITY_720 = '720p',
  QUALITY_480 = '480p',
  QUALITY_360 = '360p',
  QUALITY_240 = '240p',
  QUALITY_144 = '144p',
}


export const DOWNLOAD_QUALITIES_PREMIUM = Object.freeze([
  DownloadQualities.QUALITY_1440,
  DownloadQualities.QUALITY_1080,
]);


// the tier is in the name so people know what they need before picking it
export const DownloadQualitiesToTextWithTier = Object.freeze(Object.fromEntries(Object.entries(DownloadQualities).map(([key, value]) => {
  const name = key.replace('QUALITY_', 'Quality ');
  if (DOWNLOAD_QUALITIES_PREMIUM.includes(value)) {
    return [value, `${name} (Premium)`];
  }
  return [value, name];
})) as Record<DownloadQualities, string>);


export enum E621Rating {
  EXPLICIT = 'e',
  QUESTIONABLE = 'q',
  SAFE = 's',
}


export enum EmbedBrands {
  // no bing.png on the cdn yet, yandex's favicon service
  BING = 'https://favicon.yandex.net/favicon/v2/bing.com?size=32',
  DUCK_DUCK_GO = 'https://cdn.nsb.gg/assets/brands/duck-duck-go.png',
  GOOGLE_CONTENT_VISION_SAFETY = 'https://cdn.nsb.gg/assets/brands/google-content-vision-safety.png',
  GOOGLE_GO = 'https://cdn.nsb.gg/assets/brands/google-go.png',
  NOTSOBOT = 'https://cdn.nsb.gg/assets/brands/notsobot.png',
  OPENAI_WHISPER = 'https://cdn.nsb.gg/assets/brands/openai-whisper.png',
  OPEN_WEATHER_MAP = 'https://cdn.nsb.gg/assets/brands/open-weather-map.png',
  // no openverse.png on the cdn yet, yandex's favicon service
  OPENVERSE = 'https://favicon.yandex.net/favicon/v2/openverse.org?size=32',
  REDDIT = 'https://cdn.nsb.gg/assets/brands/reddit.png',
  STEAM = 'https://cdn.nsb.gg/assets/brands/steam.png',
  URBAN = 'https://cdn.nsb.gg/assets/brands/urban-dictionary.png',
  // no yandex.png on the cdn yet, yandex's own favicon service
  YANDEX = 'https://favicon.yandex.net/favicon/v2/yandex.com?size=32',
  WIKIHOW = 'https://cdn.nsb.gg/assets/brands/wikihow.png',
  WOLFRAM_ALPHA = 'https://cdn.nsb.gg/assets/brands/wolfram-alpha.png',
  YOUTUBE = 'https://cdn.nsb.gg/assets/brands/youtube.png',
}



export enum EmbedColors {
  DARK_MESSAGE_BACKGROUND = 3092790,
  DEFAULT = 8684933,
  ERROR = 15746887,
  LOG_CREATION = 4437377,
  LOG_DELETION = 15746887,
  LOG_UPDATE = 16426522,
  STEAM_IN_GAME = 9484860,
  STEAM_OFFLINE = 9013641,
  STEAM_ONLINE = 5753822,
  TAG_ERROR = 16426522,
}



export enum EmojiTypes {
  APPLE = 'apple',
  EMOJI_ONE = 'emojione',
  FACEBOOK = 'facebook',
  GOOGLE = 'google',
  MICROSOFT = 'microsoft',
  STEAM = 'steam',
  TWEMOJI = 'twemoji',
  TWITCH = 'twitch',
}


export const EmojiTypesToText: Record<EmojiTypes, string> = Object.freeze({
  [EmojiTypes.APPLE]: 'Apple',
  [EmojiTypes.EMOJI_ONE]: 'Emoji One',
  [EmojiTypes.FACEBOOK]: 'Facebook',
  [EmojiTypes.GOOGLE]: 'Google',
  [EmojiTypes.MICROSOFT]: 'Microsoft',
  [EmojiTypes.STEAM]: 'Steam',
  [EmojiTypes.TWEMOJI]: 'Twemoji',
  [EmojiTypes.TWITCH]: 'Twitch',
});


// 4chan's boards by id with their titles, the same boards as notsobot.api's `BOARDS_TO_CHOOSE` (apis/chan.py), keep them
// in sync. The api still checks the board, these are for the autocomplete and a short error before asking it
export const FourChanBoards: Readonly<Record<string, string>> = Object.freeze({
  '3': '3DCG',
  a: 'Anime & Manga',
  adv: 'Advice',
  an: 'Animals & Nature',
  biz: 'Business & Finance',
  c: 'Anime/Cute',
  cgl: 'Cosplay & EGL',
  ck: 'Food & Cooking',
  cm: 'Cute/Male',
  co: 'Comics & Cartoons',
  diy: 'Do It Yourself',
  f: 'Flash',
  fa: 'Fashion',
  fit: 'Fitness',
  g: 'Technology',
  gd: 'Graphic Design',
  his: 'History & Humanities',
  i: 'Oekaki',
  ic: 'Artwork/Critique',
  int: 'International',
  jp: 'Otaku Culture',
  k: 'Weapons',
  lgbt: 'LGBT',
  lit: 'Literature',
  m: 'Mecha',
  mlp: 'Pony',
  mu: 'Music',
  n: 'Transportation',
  news: 'Current News',
  o: 'Auto',
  out: 'Outdoors',
  p: 'Photography',
  po: 'Papercraft & Origami',
  pw: 'Professional Wrestling',
  qst: 'Quests',
  sci: 'Science & Math',
  sp: 'Sports',
  tg: 'Traditional Games',
  toy: 'Toys',
  trv: 'Travel',
  tv: 'Television & Film',
  v: 'Video Games',
  vg: 'Video Game Generals',
  vip: 'Very Important Posts',
  vm: 'Video Games/Multiplayer',
  vmg: 'Video Games/Mobile',
  vp: 'Pokémon',
  vr: 'Retro Games',
  vrpg: 'Video Games/RPG',
  vst: 'Video Games/Strategy',
  vt: 'Virtual YouTubers',
  w: 'Anime/Wallpapers',
  wg: 'Wallpapers/General',
  wsg: 'Worksafe GIF',
  wsr: 'Worksafe Requests',
  x: 'Paranormal',
  xs: 'Extreme Sports',
});

// notsobot.api's `BOARDS_NSFW`, never shown or suggested (adult content isn't allowed anywhere, `DefaultParameters.safe`)
// but still passed on so the command answers with its own nsfw error instead of saying the board doesn't exist
export const FOUR_CHAN_BOARDS_NSFW: ReadonlySet<string> = Object.freeze(new Set([
  'aco', 'b', 'bant', 'd', 'e', 'gif', 'h', 'hc', 'hm', 'hr', 'pol', 'r', 'r9k', 's', 's4s', 'soc', 't', 'u', 'y',
]));



export enum GoogleCardTypes {
  CALCULATOR = 'CALCULATOR',
  COMPLEMENTARY_RESULTS = 'COMPLEMENTARY_RESULTS',
  CURRENCY = 'CURRENCY',
  DEFINITION = 'DEFINITION',
  FINANCE = 'FINANCE',
  KNOWLEDGE_RESULT = 'KNOWLEDGE_RESULT',
  PEOPLE_ALSO_ASK = 'PEOPLE_ALSO_ASK',
  TIME = 'TIME',
  TRANSLATION = 'TRANSLATION',
  UNITS = 'UNITS',
  UNKNOWN = 'UNKNOWN',
  WEATHER = 'WEATHER',
  WEB_SNIPPET = 'WEB_SNIPPET',
}

export const GOOGLE_CARD_TYPES_SUPPORTED = Object.freeze([
  GoogleCardTypes.CALCULATOR,
  GoogleCardTypes.CURRENCY,
  GoogleCardTypes.DEFINITION,
  GoogleCardTypes.FINANCE,
  GoogleCardTypes.KNOWLEDGE_RESULT,
  GoogleCardTypes.TIME,
  GoogleCardTypes.TRANSLATION,
  GoogleCardTypes.UNITS,
  GoogleCardTypes.WEATHER,
  GoogleCardTypes.WEB_SNIPPET,
]);



export enum GoogleContentVisionSafeSearchAttributes {
  UNKNOWN = 'UNKNOWN',
  VERY_UNLIKELY = 'VERY_UNLIKELY',
  UNLIKELY = 'UNLIKELY',
  POSSIBLE = 'POSSIBLE',
  LIKELY = 'LIKELY',
  VERY_LIKELY = 'VERY_LIKELY',
}

export const GoogleContentVisionSafeSearchAttributeValues = Object.freeze({
  [GoogleContentVisionSafeSearchAttributes.UNKNOWN]:       0,
  [GoogleContentVisionSafeSearchAttributes.VERY_UNLIKELY]: 0,
  [GoogleContentVisionSafeSearchAttributes.UNLIKELY]:    0.25,
  [GoogleContentVisionSafeSearchAttributes.POSSIBLE]:    0.50,
  [GoogleContentVisionSafeSearchAttributes.LIKELY]:      0.75,
  [GoogleContentVisionSafeSearchAttributes.VERY_LIKELY]: 1.00,
});



export enum GoogleImageVideoTypes {
  OTHER = 'other',
  YOUTUBE = 'youtube',
}



export enum GoogleLocales {
  ABKHAZ = 'ab',
  ACEHNESE = 'ace',
  ACHOLI = 'ach',
  AFRIKAANS = 'af',
  ALBANIAN = 'sq',
  ALUR = 'alz',
  AMHARIC = 'am',
  ARABIC = 'ar',
  ARMENIAN = 'hy',
  ASSAMESE = 'as',
  AWADHI = 'awa',
  AYMARA = 'ay',
  AZERBAIJANI = 'az',
  BALINESE = 'ban',
  BAMBARA = 'bm',
  BASHKIR = 'ba',
  BASQUE = 'eu',
  BATAK_KARO = 'btx',
  BATAK_SIMALUNGUN = 'bts',
  BATAK_TOBA = 'bbc',
  BELARUSIAN = 'be',
  BEMBA = 'bem',
  BENGALI = 'bn',
  BETAWI = 'bew',
  BHOJPURI = 'bho',
  BIKOL = 'bik',
  BOSNIAN = 'bs',
  BRETON = 'br',
  BULGARIAN = 'bg',
  BURYAT = 'bua',
  CANTONESE = 'yue',
  CATALAN = 'ca',
  CEBUANO = 'ceb',
  CHINESE_SIMPLIFIED = 'zh-CN',
  CHINESE_TRADITIONAL = 'zh-TW',
  CHUVASH = 'cv',
  CORSICAN = 'co',
  CRIMEAN_TATAR = 'crh',
  CROATIAN = 'hr',
  CZECH = 'cs',
  DANISH = 'da',
  DINKA = 'din',
  DIVEHI = 'dv',
  DOGRI = 'doi',
  DOMBE = 'dov',
  DUTCH = 'nl',
  DZONGKHA = 'dz',
  ENGLISH = 'en',
  ESPERANTO = 'eo',
  ESTONIAN = 'et',
  EWE = 'ee',
  FIJIAN = 'fj',
  FILIPINO = 'fil',
  FINNISH = 'fi',
  FRENCH = 'fr',
  FRENCH_FRENCH = 'fr-FR',
  FRENCH_CANADIAN = 'fr-CA',
  FRISIAN = 'fy',
  FULFULDE = 'ff',
  GA = 'gaa',
  GALICIAN = 'gl',
  GANDA = 'lg',
  GEORGIAN = 'ka',
  GERMAN = 'de',
  GREEK = 'el',
  GUARANI = 'gn',
  GUJARATI = 'gu',
  HAITIAN_CREOLE = 'ht',
  HAKHA_CHIN = 'cnh',
  HAUSA = 'ha',
  HAWAIIAN = 'haw',
  HEBREW = 'iw',
  HEBREW_ALTERNATIVE = 'he',
  HILIGAYNON = 'hil',
  HINDI = 'hi',
  HMONG = 'hmn',
  HUNGARIAN = 'hu',
  HUNSRIK = 'hrx',
  ICELANDIC = 'is',
  IGBO = 'ig',
  ILOKO = 'ilo',
  INDONESIAN = 'id',
  IRISH = 'ga',
  ITALIAN = 'it',
  JAPANESE = 'ja',
  JAVANESE = 'jw',
  JAVANESE_ALTERNATIVE = 'jv',
  KANNADA = 'kn',
  KAPAMPANGAN = 'pam',
  KAZAKH = 'kk',
  KHMER = 'km',
  KIGA = 'cgg',
  KINYARWANDA = 'rw',
  KITUBA = 'ktu',
  KONKANI = 'gom',
  KOREAN = 'ko',
  KRIO = 'kri',
  KURDISH = 'ku',
  KURDISH_SORANI = 'ckb',
  KYRGYZ = 'ky',
  LAO = 'lo',
  LATGALIAN = 'ltg',
  LATIN = 'la',
  LATVIAN = 'lv',
  LIGURIAN = 'lij',
  LIMBURGAN = 'li',
  LINGALA = 'ln',
  LITHUANIAN = 'lt',
  LOMBARD = 'lmo',
  LUXEMBOURGISH = 'lb',
  LUO = 'luo',
  MACEDONIAN = 'mk',
  MAITHILI = 'mai',
  MAKASSAR = 'mak',
  MALAGASY = 'mg',
  MALAY = 'ms',
  MALAY_JAWI = 'ms-Arab',
  MALAYALAM = 'ml',
  MALTESE = 'mt',
  MAORI = 'mi',
  MARATHI = 'mr',
  MEADOW_MARI = 'chm',
  MEITEILON = 'mni-Mtei',
  MINANG = 'min',
  MIZO = 'lus',
  MONGOLIAN = 'mn',
  MYANMAR_BURMESE = 'my',
  NDEBELE_SOUTH = 'nr',
  NEPALBHASA = 'new',
  NEPALI = 'ne',
  NORTHERN_SOTHO = 'nso',
  NORWEGIAN = 'no',
  NUER = 'nus',
  NYANJA_CHICHEWA = 'ny',
  OCCITAN = 'oc',
  ODIA = 'or',
  OROMO = 'om',
  PANGASINAN = 'pag',
  PAPIAMENTO = 'pap',
  PASHTO = 'ps',
  PERSIAN = 'fa',
  POLISH = 'pl',
  PORTUGUESE_BRAZIL = 'pt-BR',
  PORTUGUESE_PORTUGAL = 'pt-PT',
  PUNJABI = 'pa',
  PUNJABI_SHAHMUKHI = 'pa-Arab',
  QUECHUA = 'qu',
  ROMANI = 'rom',
  ROMANIAN = 'ro',
  RUNDI = 'rn',
  RUSSIAN = 'ru',
  SAMOAN = 'sm',
  SANGO = 'sg',
  SANSKRIT = 'sa',
  SCOTS_GAELIC = 'gd',
  SERBIAN = 'sr',
  SESOTHO = 'st',
  SEYCHELLOIS_CREOLE = 'crs',
  SHAN = 'shn',
  SHONA = 'sn',
  SICILIAN = 'scn',
  SILESIAN = 'szl',
  SINDHI = 'sd',
  SINHALA_SINHALESE = 'si',
  SLOVAK = 'sk',
  SLOVENIAN = 'sl',
  SOMALI = 'so',
  SPANISH = 'es',
  SUNDANESE = 'su',
  SWAHILI = 'sw',
  SWATI = 'ss',
  SWEDISH = 'sv',
  TAGALOG_FILIPINO = 'tl',
  TAJIK = 'tg',
  TAMIL = 'ta',
  TATAR = 'tt',
  TELUGU = 'te',
  TETUM = 'tet',
  THAI = 'th',
  TIGRINYA = 'ti',
  TSONGA = 'ts',
  TSWANA = 'tn',
  TURKISH = 'tr',
  TURKMEN = 'tk',
  TWI = 'ak',
  UKRAINIAN = 'uk',
  URDU = 'ur',
  UYGHUR = 'ug',
  UZBEK = 'uz',
  VIETNAMESE = 'vi',
  WELSH = 'cy',
  XHOSA = 'xh',
  YIDDISH = 'yi',
  YORUBA = 'yo',
  YUCATEC_MAYA = 'yua',
  ZULU = 'zu',
}

export const GOOGLE_LOCALES = Object.freeze(Object.values(GoogleLocales));

export const GoogleLocalesText: Record<GoogleLocales, string> = Object.freeze({
  [GoogleLocales.ABKHAZ]: 'Abkhaz',
  [GoogleLocales.ACEHNESE]: 'Acehnese',
  [GoogleLocales.ACHOLI]: 'Acholi',
  [GoogleLocales.AFRIKAANS]: 'Afrikaans',
  [GoogleLocales.ALBANIAN]: 'Albanian',
  [GoogleLocales.ALUR]: 'Alur',
  [GoogleLocales.AMHARIC]: 'Amharic',
  [GoogleLocales.ARABIC]: 'Arabic',
  [GoogleLocales.ARMENIAN]: 'Armenian',
  [GoogleLocales.ASSAMESE]: 'Assamese',
  [GoogleLocales.AWADHI]: 'Awadhi',
  [GoogleLocales.AYMARA]: 'Aymara',
  [GoogleLocales.AZERBAIJANI]: 'Azerbaijani',
  [GoogleLocales.BALINESE]: 'Balinese',
  [GoogleLocales.BAMBARA]: 'Bambara',
  [GoogleLocales.BASHKIR]: 'Bashkir',
  [GoogleLocales.BASQUE]: 'Basque',
  [GoogleLocales.BATAK_KARO]: 'Batak Karo',
  [GoogleLocales.BATAK_SIMALUNGUN]: 'Batak Simalungun',
  [GoogleLocales.BATAK_TOBA]: 'Batak Toba',
  [GoogleLocales.BELARUSIAN]: 'Belarusian',
  [GoogleLocales.BEMBA]: 'Bemba',
  [GoogleLocales.BENGALI]: 'Bengali',
  [GoogleLocales.BETAWI]: 'Betawi',
  [GoogleLocales.BHOJPURI]: 'Bhojpuri',
  [GoogleLocales.BIKOL]: 'Bikol',
  [GoogleLocales.BOSNIAN]: 'Bosnian',
  [GoogleLocales.BRETON]: 'Breton',
  [GoogleLocales.BULGARIAN]: 'Bulgarian',
  [GoogleLocales.BURYAT]: 'Buryat',
  [GoogleLocales.CANTONESE]: 'Cantonese',
  [GoogleLocales.CATALAN]: 'Catalan',
  [GoogleLocales.CEBUANO]: 'Cebuano',
  [GoogleLocales.CHINESE_SIMPLIFIED]: 'Chinese (Simplified)',
  [GoogleLocales.CHINESE_TRADITIONAL]: 'Chinese (Traditional)',
  [GoogleLocales.CHUVASH]: 'Chuvash',
  [GoogleLocales.CORSICAN]: 'Corsican',
  [GoogleLocales.CRIMEAN_TATAR]: 'Crimean Tatar',
  [GoogleLocales.CROATIAN]: 'Croatian',
  [GoogleLocales.CZECH]: 'Czech',
  [GoogleLocales.DANISH]: 'Danish',
  [GoogleLocales.DINKA]: 'Dinka',
  [GoogleLocales.DIVEHI]: 'Divehi',
  [GoogleLocales.DOGRI]: 'Dogri',
  [GoogleLocales.DOMBE]: 'Dombe',
  [GoogleLocales.DUTCH]: 'Dutch',
  [GoogleLocales.DZONGKHA]: 'Dzongkha',
  [GoogleLocales.ENGLISH]: 'English',
  [GoogleLocales.ESPERANTO]: 'Esperanto',
  [GoogleLocales.ESTONIAN]: 'Estonian',
  [GoogleLocales.EWE]: 'Ewe',
  [GoogleLocales.FIJIAN]: 'Fijian',
  [GoogleLocales.FILIPINO]: 'Filipino',
  [GoogleLocales.FINNISH]: 'Finnish',
  [GoogleLocales.FRENCH]: 'French',
  [GoogleLocales.FRENCH_FRENCH]: 'French (French)',
  [GoogleLocales.FRENCH_CANADIAN]: 'French (Canadian)',
  [GoogleLocales.FRISIAN]: 'Frisian',
  [GoogleLocales.FULFULDE]: 'Fulfulde',
  [GoogleLocales.GA]: 'Ga',
  [GoogleLocales.GALICIAN]: 'Galician',
  [GoogleLocales.GANDA]: 'Ganda (Luganda)',
  [GoogleLocales.GEORGIAN]: 'Georgian',
  [GoogleLocales.GERMAN]: 'German',
  [GoogleLocales.GREEK]: 'Greek',
  [GoogleLocales.GUARANI]: 'Guarani',
  [GoogleLocales.GUJARATI]: 'Gujarati',
  [GoogleLocales.HAITIAN_CREOLE]: 'Haitian Creole',
  [GoogleLocales.HAKHA_CHIN]: 'Hakha Chin',
  [GoogleLocales.HAUSA]: 'Hausa',
  [GoogleLocales.HAWAIIAN]: 'Hawaiian',
  [GoogleLocales.HEBREW]: 'Hebrew',
  [GoogleLocales.HEBREW_ALTERNATIVE]: 'Hebrew (Alternative)',
  [GoogleLocales.HILIGAYNON]: 'Hiligaynon',
  [GoogleLocales.HINDI]: 'Hindi',
  [GoogleLocales.HMONG]: 'Hmong',
  [GoogleLocales.HUNGARIAN]: 'Hungarian',
  [GoogleLocales.HUNSRIK]: 'Hunsrik',
  [GoogleLocales.ICELANDIC]: 'Icelandic',
  [GoogleLocales.IGBO]: 'Igbo',
  [GoogleLocales.ILOKO]: 'Iloko',
  [GoogleLocales.INDONESIAN]: 'Indonesian',
  [GoogleLocales.IRISH]: 'Irish',
  [GoogleLocales.ITALIAN]: 'Italian',
  [GoogleLocales.JAPANESE]: 'Japanese',
  [GoogleLocales.JAVANESE]: 'Javanese',
  [GoogleLocales.JAVANESE_ALTERNATIVE]: 'Javanese (Alternative)',
  [GoogleLocales.KANNADA]: 'Kannada',
  [GoogleLocales.KAPAMPANGAN]: 'Kapampangan',
  [GoogleLocales.KAZAKH]: 'Kazakh',
  [GoogleLocales.KHMER]: 'Khmer',
  [GoogleLocales.KIGA]: 'Kiga',
  [GoogleLocales.KINYARWANDA]: 'Kinyarwanda',
  [GoogleLocales.KITUBA]: 'Kituba',
  [GoogleLocales.KONKANI]: 'Konkani',
  [GoogleLocales.KOREAN]: 'Korean',
  [GoogleLocales.KRIO]: 'Krio',
  [GoogleLocales.KURDISH]: 'Kurdish',
  [GoogleLocales.KURDISH_SORANI]: 'Kurdish (Sorani)',
  [GoogleLocales.KYRGYZ]: 'Kyrgyz',
  [GoogleLocales.LAO]: 'Lao',
  [GoogleLocales.LATGALIAN]: 'Latgalian',
  [GoogleLocales.LATIN]: 'Latin',
  [GoogleLocales.LATVIAN]: 'Latvian',
  [GoogleLocales.LIGURIAN]: 'Ligurian',
  [GoogleLocales.LIMBURGAN]: 'Limburgan',
  [GoogleLocales.LINGALA]: 'Lingala',
  [GoogleLocales.LITHUANIAN]: 'Lithuanian',
  [GoogleLocales.LOMBARD]: 'Lombard',
  [GoogleLocales.LUXEMBOURGISH]: 'Luxembourgish',
  [GoogleLocales.LUO]: 'Luo',
  [GoogleLocales.MACEDONIAN]: 'Macedonian',
  [GoogleLocales.MAITHILI]: 'Maithili',
  [GoogleLocales.MAKASSAR]: 'Makassar',
  [GoogleLocales.MALAGASY]: 'Malagasy',
  [GoogleLocales.MALAY]: 'Malay',
  [GoogleLocales.MALAY_JAWI]: 'Malay (Jawi)',
  [GoogleLocales.MALAYALAM]: 'Malayalam',
  [GoogleLocales.MALTESE]: 'Maltese',
  [GoogleLocales.MAORI]: 'Maori',
  [GoogleLocales.MARATHI]: 'Marathi',
  [GoogleLocales.MEADOW_MARI]: 'Meadow Mari',
  [GoogleLocales.MEITEILON]: 'Meiteilon (Manipuri)',
  [GoogleLocales.MINANG]: 'Minang',
  [GoogleLocales.MIZO]: 'Mizo',
  [GoogleLocales.MONGOLIAN]: 'Mongolian',
  [GoogleLocales.MYANMAR_BURMESE]: 'Myanmar (Burmese)',
  [GoogleLocales.NDEBELE_SOUTH]: 'Ndebele (South)',
  [GoogleLocales.NEPALBHASA]: 'Nepalbhasa (Newari)',
  [GoogleLocales.NEPALI]: 'Nepali',
  [GoogleLocales.NORTHERN_SOTHO]: 'Northern Sotho (Sepedi)',
  [GoogleLocales.NORWEGIAN]: 'Norwegian',
  [GoogleLocales.NUER]: 'Nuer',
  [GoogleLocales.NYANJA_CHICHEWA]: 'Nyanja (Chichewa)',
  [GoogleLocales.OCCITAN]: 'Occitan',
  [GoogleLocales.ODIA]: 'Odia (Oriya)',
  [GoogleLocales.OROMO]: 'Oromo',
  [GoogleLocales.PANGASINAN]: 'Pangasinan',
  [GoogleLocales.PAPIAMENTO]: 'Papiamento',
  [GoogleLocales.PASHTO]: 'Pashto',
  [GoogleLocales.PERSIAN]: 'Persian',
  [GoogleLocales.POLISH]: 'Polish',
  [GoogleLocales.PORTUGUESE_BRAZIL]: 'Portuguese (Brazil)',
  [GoogleLocales.PORTUGUESE_PORTUGAL]: 'Portuguese (Portugal)',
  [GoogleLocales.PUNJABI]: 'Punjabi',
  [GoogleLocales.PUNJABI_SHAHMUKHI]: 'Punjabi (Shahmukhi)',
  [GoogleLocales.QUECHUA]: 'Quechua',
  [GoogleLocales.ROMANI]: 'Romani',
  [GoogleLocales.ROMANIAN]: 'Romanian',
  [GoogleLocales.RUNDI]: 'Rundi',
  [GoogleLocales.RUSSIAN]: 'Russian',
  [GoogleLocales.SAMOAN]: 'Samoan',
  [GoogleLocales.SANGO]: 'Sango',
  [GoogleLocales.SANSKRIT]: 'Sanskrit',
  [GoogleLocales.SCOTS_GAELIC]: 'Scots Gaelic',
  [GoogleLocales.SERBIAN]: 'Serbian',
  [GoogleLocales.SESOTHO]: 'Sesotho',
  [GoogleLocales.SEYCHELLOIS_CREOLE]: 'Seychellois Creole',
  [GoogleLocales.SHAN]: 'Shan',
  [GoogleLocales.SHONA]: 'Shona',
  [GoogleLocales.SICILIAN]: 'Sicilian',
  [GoogleLocales.SILESIAN]: 'Silesian',
  [GoogleLocales.SINDHI]: 'Sindhi',
  [GoogleLocales.SINHALA_SINHALESE]: 'Sinhala (Sinhalese)',
  [GoogleLocales.SLOVAK]: 'Slovak',
  [GoogleLocales.SLOVENIAN]: 'Slovenian',
  [GoogleLocales.SOMALI]: 'Somali',
  [GoogleLocales.SPANISH]: 'Spanish',
  [GoogleLocales.SUNDANESE]: 'Sundanese',
  [GoogleLocales.SWAHILI]: 'Swahili',
  [GoogleLocales.SWATI]: 'Swati',
  [GoogleLocales.SWEDISH]: 'Swedish',
  [GoogleLocales.TAGALOG_FILIPINO]: 'Tagalog (Filipino)',
  [GoogleLocales.TAJIK]: 'Tajik',
  [GoogleLocales.TAMIL]: 'Tamil',
  [GoogleLocales.TATAR]: 'Tatar',
  [GoogleLocales.TELUGU]: 'Telugu',
  [GoogleLocales.TETUM]: 'Tetum',
  [GoogleLocales.THAI]: 'Thai',
  [GoogleLocales.TIGRINYA]: 'Tigrinya',
  [GoogleLocales.TSONGA]: 'Tsonga',
  [GoogleLocales.TSWANA]: 'Tswana',
  [GoogleLocales.TURKISH]: 'Turkish',
  [GoogleLocales.TURKMEN]: 'Turkmen',
  [GoogleLocales.TWI]: 'Twi (Akan)',
  [GoogleLocales.UKRAINIAN]: 'Ukrainian',
  [GoogleLocales.URDU]: 'Urdu',
  [GoogleLocales.UYGHUR]: 'Uyghur',
  [GoogleLocales.UZBEK]: 'Uzbek',
  [GoogleLocales.VIETNAMESE]: 'Vietnamese',
  [GoogleLocales.WELSH]: 'Welsh',
  [GoogleLocales.XHOSA]: 'Xhosa',
  [GoogleLocales.YIDDISH]: 'Yiddish',
  [GoogleLocales.YORUBA]: 'Yoruba',
  [GoogleLocales.YUCATEC_MAYA]: 'Yucatec Maya',
  [GoogleLocales.ZULU]: 'Zulu',
});



export enum LanguageCodes {
  MULTIPLE_LANGUAGES = 'mul',
  PORTUGUESE_PORTUGAL_OTHER = 'pt',
  UNDEFINED = 'und',
}



export const GoogleLocaleFromDiscord = Object.freeze({
  [DiscordLocales.ENGLISH_US]: GoogleLocales.ENGLISH,
  [DiscordLocales.ENGLISH_GB]: GoogleLocales.ENGLISH,
  [DiscordLocales.SPANISH]: GoogleLocales.SPANISH,
  [DiscordLocales.SWEDISH]: GoogleLocales.SWEDISH,
  'es-419': GoogleLocales.SPANISH,
});



export enum GuildRuleActions {
  // value: `{allow: boolean, message: string | null}`
  ACCESS = 'access',
}

export enum GuildRuleTargetTypes {
  CHANNEL = 'channel',
  // the target id is the server's id
  GUILD = 'guild',
  ROLE = 'role',
  USER = 'user',
}

// which of the server's discord command permissions (Server Settings > Integrations) prefix commands follow, discord
// only applies them to slash commands
export enum GuildPrefixCommandPermissions {
  // none, only the rules decide
  OFF = 0,
  // the overwrites on a prefix command's own slash command, not the app-wide "All commands" ones (the default)
  COMMANDS = 1,
  // like slash commands: a command's own overwrites, or the app-wide ones (also for prefix-only commands like `ocr`)
  ALL = 2,
}

export const MAX_GUILD_RULE_MESSAGE_LENGTH = 200;
// rules one request can add or remove
export const MAX_GUILD_RULES_PER_REQUEST = 100;

// the api's warning limits: members one `warn` can take, the reason's length and a member's warnings in a server
export const MAX_GUILD_WARNING_USERS = 10;
export const MAX_GUILD_WARNING_REASON_LENGTH = 512;
export const MAX_GUILD_WARNING_USER_AMOUNT = 100;

// the api's limits for members' reports to their server's moderators: the reason, and how much of a reported message's
// text is kept with it
export const MAX_GUILD_REPORT_REASON_LENGTH = 1000;
export const MAX_GUILD_REPORT_MESSAGE_CONTENT_LENGTH = 2000;
// a reply on a member's report, from the Respond buttons. short enough that a whole one fits in the reporter's DM
export const MAX_GUILD_REPORT_MESSAGE_LENGTH = 1000;
// a reply on a report to the developers, from the Respond button on the bot's DMs about it
export const MAX_REPORT_MESSAGE_LENGTH = 2000;
// the server settings for warnings, in seconds: how long one counts as active, and how long until one gets deleted
// (never by default)
export const WARNINGS_WINDOW_DEFAULT = 30 * 24 * 60 * 60;
export const WARNINGS_WINDOW_MIN = 60 * 60;
export const WARNINGS_WINDOW_MAX = 365 * 24 * 60 * 60;
export const WARNINGS_EXPIRE_MIN = 24 * 60 * 60;
export const WARNINGS_EXPIRE_MAX = 5 * 365 * 24 * 60 * 60;
// seconds of messages `ban` deletes when the moderator doesn't pick (the server's `ban_clean`), up to discord's limit
export const BAN_CLEAN_DEFAULT = 24 * 60 * 60;
export const BAN_CLEAN_MAX = 7 * 24 * 60 * 60;
// whoever posts in a decoy channel gets this long (ms) to press "I'm not a bot" before they're removed: a person who
// posted by mistake can stay, a spam account doesn't press anything. Here (not the decoy formatter) so the listener can
// use it while loading, `utils` is still half-loaded then (listeners <-> utils import cycle)
export const DECOY_GRACE_TIME = 60 * 1000;
// after pressing "I'm not a bot", posting in the decoy again this soon is on purpose: removed with no minute to press it
export const DECOY_KEPT_REPEAT_TIME = 5 * 60 * 1000;
// a server's warning ladder: its steps, and how far back a kick/ban step can delete messages (discord's limit)
export const MAX_GUILD_WARNING_ACTIONS = 10;
export const WARNING_ACTION_CLEAN_MAX = 7 * 24 * 60 * 60;
// how many warnings one warning can count as (an auto-warn rule's cost)
export const MAX_GUILD_WARNING_WEIGHT = 10;
// a server's auto-warn rules, and the most mentions a mention limit can allow
export const MAX_GUILD_WARNINGS_AUTO = 20;
export const MAX_GUILD_WARNINGS_AUTO_MENTIONS = 50;
// roles an auto-warn exemption (the server-wide one, or a rule's own) can skip
export const MAX_GUILD_WARNINGS_AUTO_EXEMPT_ROLES = 25;

// what makes the bot warn a member itself, see `GuildWarningAuto`
export enum GuildWarningAutoTriggers {
  // setting off one of the server's discord AutoMod rules (the rule's `automod_rule_id`, null: any of them)
  AUTOMOD = 'automod',
  // running a command the server's rules block for them
  BLOCKED_COMMAND = 'blocked_command',
  // posting in the server's decoy channel, always server-wide
  DECOY = 'decoy',
  // a message mentioning more than the rule's `limit` users and roles
  MENTIONS = 'mentions',
}


// the sites a server can have the bot auto-embed (`settings.autoEmbed`, the api's `GuildAutoEmbedSites`): a message
// whose only link is to a post on one of them gets a download of it, like `.dl`. A premium server perk (and a premium user one for
// their own links, `UserSettings.auto_embed`), their links are matched by `utils/autoembed.ts`
export enum GuildAutoEmbedSites {
  BLUESKY = 'bluesky',
  FACEBOOK = 'facebook',
  INSTAGRAM = 'instagram',
  PINTEREST = 'pinterest',
  REDDIT = 'reddit',
  STREAMABLE = 'streamable',
  THREADS = 'threads',
  TIKTOK = 'tiktok',
  TUMBLR = 'tumblr',
  X = 'x',
}

// brand names, never translated
export const GuildAutoEmbedSitesToText: Record<GuildAutoEmbedSites, string> = Object.freeze({
  [GuildAutoEmbedSites.BLUESKY]: 'Bluesky',
  [GuildAutoEmbedSites.FACEBOOK]: 'Facebook',
  [GuildAutoEmbedSites.INSTAGRAM]: 'Instagram',
  [GuildAutoEmbedSites.PINTEREST]: 'Pinterest',
  [GuildAutoEmbedSites.REDDIT]: 'Reddit',
  [GuildAutoEmbedSites.STREAMABLE]: 'Streamable',
  [GuildAutoEmbedSites.THREADS]: 'Threads',
  [GuildAutoEmbedSites.TIKTOK]: 'TikTok',
  [GuildAutoEmbedSites.TUMBLR]: 'Tumblr',
  [GuildAutoEmbedSites.X]: 'X (Twitter)',
});

// what an auto-embed that didn't work reacts to the link with (`name:id` application emojis, `status-icons/` in the
// workspace), instead of replying. Ratelimits use `DiscordReactionEmojis.WAIT` like every other prefixed command
export const AutoEmbedReactions = Object.freeze({
  // the nsfw or guidelines filters blocked it (18+)
  BLOCKED: 'blocked:1571271464072511629',
  // anything else: no media there, the site failed, it timed out (the same ✕ as `StatusEmojis.NO`)
  FAILED: 'no:1571271465448378570',
  // it's on for the link but we're missing manage messages or attach files there (padlock)
  MISSING_PERMISSIONS: 'missing_permissions:1571353531254968380',
  // too big, too long, too many frames or too large dimensions (XL)
  TOO_LARGE: 'too_large:1571271468422013080',
});


export enum GuildFeatures {
  AI_ACCESS = 'AI_ACCESS',
  FREE_CUSTOM_COMMANDS = 'FREE_CUSTOM_COMMANDS',
  // music's premium perks (24/7, the bigger queue), like a premium server
  MUSIC_ACCESS = 'MUSIC_ACCESS',
  // its own cloned voices without a member's premium plus slot, and their tts spends no credits
  VOICE_CLONE_ACCESS = 'VOICE_CLONE_ACCESS',
}


// a server's `moderation_dm_disabled`, the dms about what moderators (or auto-warn) did that members don't get. Stored
// as the ones turned off so a kind added later is on for every server
export enum GuildModerationDmFlags {
  BAN = 1 << 0,
  KICK = 1 << 1,
  MUTE = 1 << 2,
  WARN = 1 << 3,
  // warnings from the server's auto-warn rules
  AUTOWARN = 1 << 4,
  // removed for posting in the server's decoy channel
  DECOY = 1 << 5,
}

export const GUILD_MODERATION_DM_ALL = (
  GuildModerationDmFlags.BAN |
  GuildModerationDmFlags.KICK |
  GuildModerationDmFlags.MUTE |
  GuildModerationDmFlags.WARN |
  GuildModerationDmFlags.AUTOWARN |
  GuildModerationDmFlags.DECOY
);


export enum GuildLoggerFlags {
  MESSAGE_CREATE = 1 << 0,
  MESSAGE_DELETE = 1 << 1,
  MESSAGE_DELETE_BULK = 1 << 2,
  MESSAGE_UPDATE = 1 << 3,
  USER_UPDATE = 1 << 4,
  GUILD_MEMBER_ADD = 1 << 5,
  GUILD_MEMBER_REMOVE = 1 << 6,
  GUILD_MEMBER_UPDATE = 1 << 7,
  VOICE_CHANNEL_CONNECTION = 1 << 8,
  VOICE_CHANNEL_MODIFY = 1 << 9,
  VOICE_CHANNEL_MOVE = 1 << 10,
  CHANNEL_CREATE = 1 << 11,
  CHANNEL_DELETE = 1 << 12,
  CHANNEL_UPDATE = 1 << 13,
  GUILD_BAN_ADD = 1 << 14,
  GUILD_BAN_REMOVE = 1 << 15,
  GUILD_ROLE_CREATE = 1 << 16,
  GUILD_ROLE_DELETE = 1 << 17,
  GUILD_ROLE_UPDATE = 1 << 18,
}


export enum GuildLoggerTypes {
  MESSAGES = 0,
  USERS = 1,
  MEMBERS = 2,
  VOICE = 3,
  CHANNELS = 4,
  BANS = 5,
  ROLES = 6,
  // warnings, the bot posts these itself since they aren't discord actions
  MODERATION = 7,
  // members' `report`s to the server's moderators, the bot posts these itself (one message each, with buttons)
  REPORTS = 8,
  // decoy channel catches and notice deletions, the bot posts these itself (the warnings still go to MODERATION)
  DECOY = 9,
}

// the logger types that can ignore channels (messages, voice, channels) or roles (roles), matches the api's
export const GUILD_LOGGER_IGNORE_TYPES: ReadonlyArray<GuildLoggerTypes> = [
  GuildLoggerTypes.MESSAGES,
  GuildLoggerTypes.VOICE,
  GuildLoggerTypes.CHANNELS,
  GuildLoggerTypes.ROLES,
];

// channels (or roles) one logger can ignore
export const MAX_GUILD_LOGGER_IGNORED_AMOUNT = 50;


// the music queue's loop, the api's `MusicLoopModes` by name
export enum MusicLoopModes {
  OFF = 'off',
  // the playing track plays again when it ends, skipping it goes on to the next one
  TRACK = 'track',
  // a track that ends (or is skipped) goes back to the end of the queue
  QUEUE = 'queue',
}

// which browser `screenshot` uses, the api's `browser`. firefox is camoufox, it only screenshots at 1920x1080
export enum ScreenshotBrowsers {
  CHROME = 'chrome',
  FIREFOX = 'firefox',
}

// how far back `music stats` counts, the api's `period`
export enum MusicStatsPeriods {
  WEEK = 'week',
  MONTH = 'month',
  YEAR = 'year',
  ALL = 'all',
}

// what `music stats` ranks its top lists by, the api's `sort`
export enum MusicStatsSorts {
  PLAYS = 'plays',
  TIME = 'time',
}

// `/games flag-guesser`'s pools, each one has the flags of the ones before it too
export enum GameFlagDifficulties {
  EASY = 'easy',
  MEDIUM = 'medium',
  HARD = 'hard',
}

// the api's `GAME_KEYS`, each game's points add to the same global total
export enum GamePointsGames {
  FLAG_GUESSER = 'flag_guesser',
  LETTER_TRAIL = 'letter_trail',
  DROP_FOUR = 'drop_four',
  MANCALA = 'mancala',
  SPILL = 'spill',
  DURAK = 'durak',
  WILD_EIGHTS = 'wild_eights',
  CLEAR_GROUND = 'clear_ground',
  CHECKERS = 'checkers',
  CHESS = 'chess',
  DOMINOES = 'dominoes',
  OKEY = 'okey',
  CUP_TOSS = 'cup_toss',
  DOTS_BOXES = 'dots_boxes',
  SEA_BATTLE = 'sea_battle',
  POOL = 'pool',
  POKER = 'poker',
  BLACKJACK = 'blackjack',
  DARTS = 'darts',
  ARCHERY = 'archery',
  BACKWATER = 'backwater',
  MAHJONG_HK = 'mahjong_hk',
  RIICHI = 'riichi',
  RUMMAGE = 'rummage',
  WORD_DUEL = 'word_duel',
  HANGMAN = 'hangman',
  TIC_TAC_TOE = 'tic_tac_toe',
  REVERSI = 'reversi',
  MARTIAL_GRID = 'martial_grid',
  WALL_MAZE = 'wall_maze',
  STAR_CLUSTER_BALL = 'star_cluster_ball',
  BOWLING = 'bowling',
  CORNHOLE = 'cornhole',
  LAWN_DARTS = 'lawn_darts',
  BOCCE = 'bocce',
  KUBB = 'kubb',
  BINGO = 'bingo',
  PIP_POND = 'pip_pond',
  REALM_TABLE = 'realm_table',
  LETTER_HEAP = 'letter_heap',
  CROSSINGS = 'crossings',
  // wave one and wave two (any still in `OWNERS_ONLY_GAMES` remain behind their `*_PUBLIC = False` gate)
  IMAGINE = 'imagine',
  CUE_CARDS = 'cue_cards',
  KONO = 'kono',
  GO_FISH = 'go_fish',
  SUNGKA = 'sungka',
  PRESIDENT = 'president',
  BIG_TWO = 'big_two',
  TIEN_LEN = 'tien_len',
  WHIST = 'whist',
  HEARTS = 'hearts',
  SPADES = 'spades',
  EUCHRE = 'euchre',
  TARNEEB = 'tarneeb',
  TRIX = 'trix',
  BRISCOLA = 'briscola',
  SUECA = 'sueca',
  TUTE = 'tute',
  TWENTY_NINE = 'twenty_nine',
  TRUCO = 'truco',
  BELOTE = 'belote',
  SKAT = 'skat',
  RUMMY = 'rummy',
  CHINCHON = 'chinchon',
  CANASTA = 'canasta',
  BURACO = 'buraco',
  SCOPA = 'scopa',
  CRIBBAGE = 'cribbage',
  STAR_HOP = 'star_hop',
  XIANGQI = 'xiangqi',
  PRESS_RUN = 'press_run',
  PAI_GOW = 'pai_gow',
  BACCARAT = 'baccarat',
  ANDAR_BAHAR = 'andar_bahar',
  TEEN_PATTI = 'teen_patti',
  STUMP = 'stump',
  CHEAT = 'cheat',
  PALACE = 'palace',
  DOU_DIZHU = 'dou_dizhu',
  SPOONS = 'spoons',
  SPEED = 'speed',
  GATE_RUSH = 'gate_rush',
  SLAP_STACK = 'slap_stack',
  WAR = 'war',
  OLD_MAID = 'old_maid',
  BACKGAMMON = 'backgammon',
  BADUK = 'baduk',
  BRIDGE = 'bridge',
  HANAFUDA = 'hanafuda',
  AIR_HOCKEY = 'air_hockey',
  DIE_TOSS = 'die_toss',
  FOUR_SQUARE = 'four_square',
  ROUNDNET = 'roundnet',
  TETHERBALL = 'tetherball',
}

// the api's `DAILY_POINTS_CAP`, the most points a user gets from one game in a utc day
export const GAME_POINTS_DAILY_CAP = 300;

export enum GamePointsPeriods {
  ALL = 'all',
  WEEK = 'week',
}

// `/games leaderboard where`, `server` is the api's `guild` scope
export enum GamePointsScopes {
  SERVER = 'server',
  GLOBAL = 'global',
}

// the voice node's live effects (notsobot.voice's `EFFECT_NAMES`), `music effect clear` takes them all off. By name, so
// the usage and the prefix command's error list them alphabetically
export enum MusicEffects {
  EIGHT_D = '8d',
  EIGHT_D_VERTICAL = '8dvertical',
  BASSBOOST = 'bassboost',
  CHIPMUNK = 'chipmunk',
  CONCERT_HALL = 'concerthall',
  CROSSFEED = 'crossfeed',
  DAYCORE = 'daycore',
  DEEP = 'deep',
  DISTORTION = 'distortion',
  DREAMY = 'dreamy',
  ECHO = 'echo',
  FILTER_SWEEP = 'filtersweep',
  KARAOKE = 'karaoke',
  LOFI = 'lofi',
  MONO = 'mono',
  NEXT_ROOM = 'nextroom',
  NIGHTCORE = 'nightcore',
  NORMALIZER = 'normalizer',
  OLD_RECORD = 'oldrecord',
  PHASER = 'phaser',
  RADIO = 'radio',
  ROBOT = 'robot',
  SLOWED = 'slowed',
  TREBLE_BOOST = 'trebleboost',
  TREMOLO = 'tremolo',
  UNDERWATER = 'underwater',
  VAPORWAVE = 'vaporwave',
  VIBRATO = 'vibrato',
  WIDE = 'wide',
}

// their names (the order the enum's in), the same in every language (the descriptions are translated,
// `music_effect.<effect>`)
export const MusicEffectsToText: Record<MusicEffects, string> = Object.freeze({
  [MusicEffects.EIGHT_D]: '8D',
  [MusicEffects.EIGHT_D_VERTICAL]: '8D Vertical',
  [MusicEffects.BASSBOOST]: 'Bassboost',
  [MusicEffects.CHIPMUNK]: 'Chipmunk',
  [MusicEffects.CONCERT_HALL]: 'Concert Hall',
  [MusicEffects.CROSSFEED]: 'Crossfeed',
  [MusicEffects.DAYCORE]: 'Daycore',
  [MusicEffects.DEEP]: 'Deep',
  [MusicEffects.DISTORTION]: 'Distortion',
  [MusicEffects.DREAMY]: 'Dreamy',
  [MusicEffects.ECHO]: 'Echo',
  [MusicEffects.FILTER_SWEEP]: 'Filter Sweep',
  [MusicEffects.KARAOKE]: 'Karaoke',
  [MusicEffects.LOFI]: 'Lo-Fi',
  [MusicEffects.MONO]: 'Mono',
  [MusicEffects.NEXT_ROOM]: 'Next Room',
  [MusicEffects.NIGHTCORE]: 'Nightcore',
  [MusicEffects.NORMALIZER]: 'Normalizer',
  [MusicEffects.OLD_RECORD]: 'Old Record',
  [MusicEffects.PHASER]: 'Phaser',
  [MusicEffects.RADIO]: 'Radio',
  [MusicEffects.ROBOT]: 'Robot',
  [MusicEffects.SLOWED]: 'Slowed + reverb',
  [MusicEffects.TREBLE_BOOST]: 'Treble Boost',
  [MusicEffects.TREMOLO]: 'Tremolo',
  [MusicEffects.UNDERWATER]: 'Underwater',
  [MusicEffects.VAPORWAVE]: 'Vaporwave',
  [MusicEffects.VIBRATO]: 'Vibrato',
  [MusicEffects.WIDE]: 'Wide',
});

// how many can be stacked at once, the same one more than once too (notsobot.voice's `MAX_EFFECTS`)
export const MAX_MUSIC_EFFECTS = 5;

// the node's volume, percent (notsobot.voice's `MAX_VOLUME`), 100 sends the file as it is
export const DEFAULT_MUSIC_VOLUME = 100;
export const MAX_MUSIC_VOLUME = 200;

// the node's tempo (`music speed`), percent of the track's own with its pitch kept (notsobot.voice's `MIN_TEMPO` and
// `MAX_TEMPO`), 100 sends the file as it is
export const DEFAULT_MUSIC_SPEED = 100;
export const MIN_MUSIC_SPEED = 50;
export const MAX_MUSIC_SPEED = 200;

// a faster one and a slower one don't stack (the first picked is kept), slower ones together multiply
export const MUSIC_EFFECTS_FASTER: ReadonlyArray<MusicEffects> = Object.freeze([MusicEffects.NIGHTCORE]);
export const MUSIC_EFFECTS_SLOWER: ReadonlyArray<MusicEffects> = Object.freeze([MusicEffects.DAYCORE, MusicEffects.SLOWED, MusicEffects.VAPORWAVE]);

// ones that undo each other stacked (mono, radio and old record fold the sides away, both 8ds fold to mono first, chipmunk
// and deep move the pitch both ways, two orbits blur together), the first picked is kept
export const MUSIC_EFFECTS_CONFLICTS: ReadonlyArray<[MusicEffects, MusicEffects]> = Object.freeze([
  [MusicEffects.MONO, MusicEffects.WIDE],
  [MusicEffects.MONO, MusicEffects.EIGHT_D],
  [MusicEffects.MONO, MusicEffects.EIGHT_D_VERTICAL],
  [MusicEffects.MONO, MusicEffects.KARAOKE],
  [MusicEffects.MONO, MusicEffects.CROSSFEED],
  [MusicEffects.RADIO, MusicEffects.WIDE],
  [MusicEffects.RADIO, MusicEffects.KARAOKE],
  [MusicEffects.RADIO, MusicEffects.CROSSFEED],
  [MusicEffects.OLD_RECORD, MusicEffects.WIDE],
  [MusicEffects.OLD_RECORD, MusicEffects.KARAOKE],
  [MusicEffects.OLD_RECORD, MusicEffects.CROSSFEED],
  [MusicEffects.EIGHT_D, MusicEffects.KARAOKE],
  [MusicEffects.EIGHT_D_VERTICAL, MusicEffects.KARAOKE],
  [MusicEffects.EIGHT_D, MusicEffects.EIGHT_D_VERTICAL],
  [MusicEffects.CHIPMUNK, MusicEffects.DEEP],
] as Array<[MusicEffects, MusicEffects]>);


export enum MeasurementUnits {
  IMPERIAL = 'IMPERIAL',
  METRIC = 'METRIC',
}


export enum MediaAudioBitcrushModes {
  LIN = 'LIN',
  LOG = 'LOG',
}

export const MediaAudioBitcrushModesToText: Record<MediaAudioBitcrushModes, string> = Object.freeze({
  [MediaAudioBitcrushModes.LIN]: 'Linear',
  [MediaAudioBitcrushModes.LOG]: 'Logarithmic (Softer)',
});


export enum MediaAudioMultiPitchEngines {
  BUNGEE = 'BUNGEE',
  RUBBERBAND = 'RUBBERBAND',
  SIGNALSMITH = 'SIGNALSMITH',
  A17 = 'A17',
  ELASTIQUE = 'ELASTIQUE',
}

export const MediaAudioMultiPitchEnginesToText: Record<MediaAudioMultiPitchEngines, string> = Object.freeze({
  [MediaAudioMultiPitchEngines.BUNGEE]: 'Bungee (like the multipitch program)',
  [MediaAudioMultiPitchEngines.RUBBERBAND]: 'Rubber Band (like ffmpeg\'s rubberband)',
  [MediaAudioMultiPitchEngines.SIGNALSMITH]: 'Signalsmith Stretch',
  [MediaAudioMultiPitchEngines.A17]: 'A17 (Drums, minimum echo; metallic)',
  [MediaAudioMultiPitchEngines.ELASTIQUE]: 'élastique Pro (Vegas)',
});


// the sounds a vocoder's chord is played with
export enum MediaAudioVocoderSynths {
  CHOIR = 'CHOIR',
  ORGAN = 'ORGAN',
  PAD = 'PAD',
  POWER = 'POWER',
  ROBOT = 'ROBOT',
  SAW = 'SAW',
}

export const MediaAudioVocoderSynthsToText: Record<MediaAudioVocoderSynths, string> = Object.freeze({
  [MediaAudioVocoderSynths.CHOIR]: 'Choir (soft voices with vibrato)',
  [MediaAudioVocoderSynths.ORGAN]: 'Organ',
  [MediaAudioVocoderSynths.PAD]: 'Pad (slow and dark)',
  [MediaAudioVocoderSynths.POWER]: 'Power (big and buzzy, like Vocodex)',
  [MediaAudioVocoderSynths.ROBOT]: 'Robot (one square wave)',
  [MediaAudioVocoderSynths.SAW]: 'Saw (bright and wide)',
});


export enum MediaBackgroundRemovalModels {
  BIREFNET_GENERAL = 'BIREFNET_GENERAL',
  BIREFNET_GENERAL_LITE = 'BIREFNET_GENERAL_LITE',
  BIREFNET_PORTRAIT = 'BIREFNET_PORTRAIT',
  ISNET_ANIME = 'ISNET_ANIME',
  ISNET_GENERAL_USE = 'ISNET_GENERAL_USE',
  U2NET = 'U2NET',
  U2NET_CLOTH_SEG = 'U2NET_CLOTH_SEG',
  U2NET_HUMAN_SEG = 'U2NET_HUMAN_SEG',
}

export const MediaBackgroundRemovalModelsToText: Record<MediaBackgroundRemovalModels, string> = Object.freeze({
  [MediaBackgroundRemovalModels.BIREFNET_GENERAL]: 'BiRefNet General',
  [MediaBackgroundRemovalModels.BIREFNET_GENERAL_LITE]: 'BiRefNet General Lite',
  [MediaBackgroundRemovalModels.BIREFNET_PORTRAIT]: 'BiRefNet Portrait (People Optimized)',
  [MediaBackgroundRemovalModels.ISNET_ANIME]: 'ISNet Anime (Anime/Cartoon Optimized)',
  [MediaBackgroundRemovalModels.ISNET_GENERAL_USE]: 'ISNet General Use',
  [MediaBackgroundRemovalModels.U2NET]: 'U2Net',
  [MediaBackgroundRemovalModels.U2NET_CLOTH_SEG]: 'U2Net Fashion (Clothing Optimized)',
  [MediaBackgroundRemovalModels.U2NET_HUMAN_SEG]: 'U2Net Human (People Optimized)',
});


export enum MediaBounceAxes {
  BOTH = 'BOTH',
  HEIGHT = 'HEIGHT',
  WIDTH = 'WIDTH',
}


export enum MediaBounceStyles {
  BOUNCE = 'BOUNCE',
  RANDOM = 'RANDOM',
  WAVE = 'WAVE',
}


export enum MediaCartoonMethods {
  COLOR_DODGE_BLUR = 'COLOR_DODGE_BLUR',
  HIGH_PASS_FILTER = 'HIGH_PASS_FILTER',
  MORPHOLOGY_EDGES = 'MORPHOLOGY_EDGES',
  SOBEL_EDGES = 'SOBEL_EDGES',
}


export const MediaCartoonMethodsToText: Record<MediaCartoonMethods, string> = Object.freeze({
  [MediaCartoonMethods.COLOR_DODGE_BLUR]: 'Color Dodge w/ Negated Blur',
  [MediaCartoonMethods.HIGH_PASS_FILTER]: 'High Pass Filter (DoG)',
  [MediaCartoonMethods.MORPHOLOGY_EDGES]: 'Morphology Edge Detection',
  [MediaCartoonMethods.SOBEL_EDGES]: 'Sobel Edge Detection',
});


export enum MediaDistortMethods {
  ARC = 'ARC',
  AFFINE = 'AFFINE',
  AFFINE_PROJECTION = 'AFFINE_PROJECTION',
  BARREL = 'BARREL',
  BARREL_INVERSE = 'BARREL_INVERSE',
  BILINEAR_FORWARD = 'BILINEAR_FORWARD',
  BILINEAR_REVERSE = 'BILINEAR_REVERSE',
  CYLINDER_2_PLANE = 'CYLINDER_2_PLANE',
  DEPOLAR = 'DEPOLAR',
  PERSPECTIVE = 'PERSPECTIVE',
  PERSPECTIVE_PROJECTION = 'PERSPECTIVE_PROJECTION',
  PLANE_2_CYLINDER = 'PLANE_2_CYLINDER',
  POLAR = 'POLAR',
  POLYNOMIAL = 'POLYNOMIAL',
  RESIZE = 'RESIZE',
  RIGIDAFFINE = 'RIGIDAFFINE',
  SCALE_ROTATE_TRANSLATE = 'SCALE_ROTATE_TRANSLATE',
  SENTINEL = 'SENTINEL',
  SHEPARDS = 'SHEPARDS',
}


export enum MediaEdgeDetectMethods {
  COLOR_BURN = 'COLOR_BURN',
  COLOR_DODGE = 'COLOR_DODGE',
  COLORIZE = 'COLORIZE',
  DARKEN = 'DARKEN',
  DARKEN_INTENSITY = 'DARKEN_INTENSITY',
  DIFFERENCE = 'DIFFERENCE',
  EXCLUSION = 'EXCLUSION',
  HARD_LIGHT = 'HARD_LIGHT',
  HUE = 'HUE',
  LIGHTEN = 'LIGHTEN',
  LIGHTEN_INTENSITY = 'LIGHTEN_INTENSITY',
  LINEAR_BURN = 'LINEAR_BURN',
  LINEAR_DODGE = 'LINEAR_DODGE',
  LINEAR_LIGHT = 'LINEAR_LIGHT',
  LUMINIZE = 'LUMINIZE',
  MULTIPLY = 'MULTIPLY',
  OVER = 'OVER',
  OVERLAY = 'OVERLAY',
  PEGTOP_LIGHT = 'PEGTOP_LIGHT',
  PIN_LIGHT = 'PIN_LIGHT',
  SATURATE = 'SATURATE',
  SCREEN = 'SCREEN',
  SOFT_LIGHT = 'SOFT_LIGHT',
  VIVID_LIGHT = 'VIVID_LIGHT',
}


export enum MediaEmbossComposeMethods {
  BUMPMAP = 'BUMPMAP',
  COLOR_BURN = 'COLOR_BURN',
  COLOR_DODGE = 'COLOR_DODGE',
  HARD_LIGHT = 'HARD_LIGHT',
  LINEAR_BURN = 'LINEAR_BURN',
  LINEAR_DODGE = 'LINEAR_DODGE',
  LINEAR_LIGHT = 'LINEAR_LIGHT',
  MULTIPLY = 'MULTIPLY',
  OVERLAY = 'OVERLAY',
  PEGTOP_LIGHT = 'PEGTOP_LIGHT',
  PIN_LIGHT = 'PIN_LIGHT',
  SOFT_LIGHT = 'SOFT_LIGHT',
  VIVID_LIGHT = 'VIVID_LIGHT',
}


export enum MediaEmbossMethods {
  GIMP = 'GIMP',
  PHOTOSHOP = 'PHOTOSHOP',  
}


export enum MediaEyeTypes {
  BIG = 'BIG',
  BLOODSHOT = 'BLOODSHOT',
  CENTER = 'CENTER',
  EYE = 'EYE',
  FLARE_BLACK = 'FLARE_BLACK',
  FLARE_BLUE = 'FLARE_BLUE',
  FLARE_GREEN = 'FLARE_GREEN',
  FLARE_PINK = 'FLARE_PINK',
  FLARE_RED = 'FLARE_RED',
  FLARE_WHITE = 'FLARE_WHITE',
  FLARE_YELLOW = 'FLARE_YELLOW',
  GOOGLY = 'GOOGLY',
  ILLUMINATI = 'ILLUMINATI',
  LASER_BLUE = 'LASER_BLUE',
  LASER_GREEN = 'LASER_GREEN',
  LASER_RED = 'LASER_RED',
  LASER_YELLOW = 'LASER_YELLOW',
  LIGHTNING_BLUE = 'LIGHTNING_BLUE',
  LIGHTNING_GREEN = 'LIGHTNING_GREEN',
  LIGHTNING_PINK = 'LIGHTNING_PINK',
  LIGHTNING_RED = 'LIGHTNING_RED',
  MONEY = 'MONEY',
  RED = 'RED',
  SMALL = 'SMALL',
  SPINNER = 'SPINNER',
  SPONGEBOB = 'SPONGEBOB',
}


export enum MediaFaceAnimeEyes {
  NORMAL = 'NORMAL',
  AQUA = 'AQUA',
  BLUE = 'BLUE',
  BROWN = 'BROWN',
  GREEN = 'GREEN',
  PURPLE = 'PURPLE',
  RED = 'RED',
}

export enum MediaFaceFilters {
  DOG = 'DOG',
  DALMATIAN = 'DALMATIAN',
  HEARTS = 'HEARTS',
  PIG = 'PIG',
  FLOWERS = 'FLOWERS',
  WIG = 'WIG',
}

export enum MediaSpeechBubbleDirections {
  AUTO = 'AUTO',
  LEFT = 'LEFT',
  CENTER = 'CENTER',
  RIGHT = 'RIGHT',
}

export enum MediaFaceHalloweenHats {
  WITCH = 'WITCH',
  WITCH_BUCKLE = 'WITCH_BUCKLE',
  TOP_HAT = 'TOP_HAT',
}

export enum MediaFaceXmasCapColors {
  RED = 'RED',
  BLUE = 'BLUE',
}

export enum MediaFaceFatSizes {
  XL = 'XL',
  XXL = 'XXL',
  XXXL = 'XXXL',
}

export enum MediaFaceForeheadSizes {
  SMOOTHBRAIN = 'SMOOTHBRAIN',
  FIVEHEAD = 'FIVEHEAD',
  SIXHEAD = 'SIXHEAD',
  SEVENHEAD = 'SEVENHEAD',
}


export enum MediaFaceFeaturesSwapModes {
  ABSOLUTE = 'ABSOLUTE',
  RELATIVE = 'RELATIVE',
}


export enum MediaFaceFeaturesSwapRegions {
  ALL = 'ALL',
  EXPRESSION = 'EXPRESSION',
  EYES = 'EYES',
  LIPS = 'LIPS',
  POSE = 'POSE',
}


export enum MediaFaceSmileLevels {
  SUBTLE = 'SUBTLE',
  NORMAL = 'NORMAL',
  BIG = 'BIG',
  HUGE = 'HUGE',
}


export enum MediaLegofyPalettes {
  ALL = 'ALL',
  EFFECTS = 'EFFECTS',
  MONO = 'MONO',
  TRANSPARENT = 'TRANSPARENT',
}


// ffmpeg's `lut3d` interpolations
export enum MediaLUTInterpolations {
  NEAREST = 'NEAREST',
  PRISM = 'PRISM',
  PYRAMID = 'PYRAMID',
  TETRAHEDRAL = 'TETRAHEDRAL',
  TRILINEAR = 'TRILINEAR',
}


export enum MediaMemeFonts {
  ARIAL = 'ARIAL',
  FUTURA_CONDENSED_EXTRA_BOLD = 'FUTURA_CONDENSED_EXTRA_BOLD',
  IMPACT = 'IMPACT',
  MONTSERRAT_BOLD = 'MONTSERRAT_BOLD',
  MONTSERRAT_REGULAR = 'MONTSERRAT_REGULAR',
  MONTSERRAT_SEMIBOLD = 'MONTSERRAT_SEMIBOLD',
  MPLUS_1C_BLACK = 'MPLUS_1C_BLACK',
  MPLUS_2P_BLACK = 'MPLUS_2P_BLACK',
  RUBIK_BLACK = 'RUBIK_BLACK',
  TAHOMA_BOLD = 'TAHOMA_BOLD',
  TITILLIUMWEB_BLACK = 'TITILLIUMWEB_BLACK',
  TITILLIUMWEB_BOLD = 'TITILLIUMWEB_BOLD',
  TYPOLINE_DEMO = 'TYPOLINE_DEMO',
}

export const MediaMemeFontsToText: Record<MediaMemeFonts, string> = Object.freeze({
  [MediaMemeFonts.ARIAL]: 'Arial',
  [MediaMemeFonts.FUTURA_CONDENSED_EXTRA_BOLD]: 'Futura Condensed Extra Bold',
  [MediaMemeFonts.IMPACT]: 'Impact',
  [MediaMemeFonts.MONTSERRAT_BOLD]: 'Montserrat Bold',
  [MediaMemeFonts.MONTSERRAT_REGULAR]: 'Montserrat Regular',
  [MediaMemeFonts.MONTSERRAT_SEMIBOLD]: 'Montserrat SemiBold',
  [MediaMemeFonts.MPLUS_1C_BLACK]: 'M+ 1c',
  [MediaMemeFonts.MPLUS_2P_BLACK]: 'M+ 2p',
  [MediaMemeFonts.RUBIK_BLACK]: 'Rubik Black',
  [MediaMemeFonts.TAHOMA_BOLD]: 'Tahoma Bold',
  [MediaMemeFonts.TITILLIUMWEB_BLACK]: 'Titillium Black',
  [MediaMemeFonts.TITILLIUMWEB_BOLD]: 'Titillium Bold',
  [MediaMemeFonts.TYPOLINE_DEMO]: 'Typoline',
});


export enum MediaMitosisDirections {
  HORIZONTAL = 'HORIZONTAL',
  VERTICAL = 'VERTICAL',
}


export enum MediaMitosisStyles {
  ABSORB = 'ABSORB',
  SPLIT = 'SPLIT',
}


export enum MediaPix2PixModels {
  EDGES = 'EDGES',
  EMOJI = 'EMOJI',
  FLESH = 'FLESH',
}


export enum MediaPixelSortFunctions {
  COLOR = 'COLOR',
  HUE = 'HUE',
  INTENSITY = 'INTENSITY',
  LIGHTNESS = 'LIGHTNESS',
  MAXIMUM = 'MAXIMUM',
  MINIMUM = 'MINIMUM',
  SATURATION = 'SATURATION',
}


export enum MediaPixelSortIntervals {
  EDGES = 'EDGES',
  IMAGE = 'IMAGE',
  NONE = 'NONE',
  RANDOM = 'RANDOM',
  THRESHOLD = 'THRESHOLD',
  WAVES = 'WAVES',
}


export enum MediaQuadartTypes {
  BOX = 'box',
  CIRCLE = 'circle',
}


// how resize uses a (width)x(height) size, each is the mediascript line of the same name
export enum MediaResizeTypes {
  CONTAIN = 'contain',
  COVER = 'cover',
  FIT = 'fit',
  FORCE = 'force',
  PAD = 'pad',
}


export enum MediaResizeKernels {
  NEAREST = 'NEAREST',
  BILINEAR = 'BILINEAR',
  BICUBIC = 'BICUBIC',
  MITCHELL = 'MITCHELL',
  CATMULL_ROM = 'CATMULL_ROM',
  LANCZOS_2 = 'LANCZOS_2',
  LANCZOS_3 = 'LANCZOS_3',
  SPLINE_16 = 'SPLINE_16',
  SPLINE_36 = 'SPLINE_36',
  SPLINE_64 = 'SPLINE_64',
}


export enum MediaRotate3dCropModes {
  AUTO = 'auto',
  CENTER = 'center',
  NONE = 'none',
  ZOOM_CENTER = 'zoomcenter',
}


export enum MediaSlideDirections {
  DOWN = 'DOWN',
  LEFT = 'LEFT',
  RIGHT = 'RIGHT',
  UP = 'UP',
}


// what `audiotoimage` draws (the api's `MediaAudioToImageModes`, by value)
export enum MediaAudioToImageModes {
  FAX = 'fax',
  RAW = 'raw',
  SPECTROGRAM = 'spectrogram',
  SSTV = 'sstv',
}

export const MediaAudioToImageModesToText: Record<MediaAudioToImageModes, string> = Object.freeze({
  [MediaAudioToImageModes.FAX]: 'Fax',
  [MediaAudioToImageModes.RAW]: 'Raw Bytes',
  [MediaAudioToImageModes.SPECTROGRAM]: 'Spectrogram',
  [MediaAudioToImageModes.SSTV]: 'SSTV',
});

// how `imagetoaudio` turns the image into sound (the api's `MediaImageToAudioModes`, by value)
export enum MediaImageToAudioModes {
  RAW = 'raw',
  SPECTROGRAM = 'spectrogram',
}

export const MediaImageToAudioModesToText: Record<MediaImageToAudioModes, string> = Object.freeze({
  [MediaImageToAudioModes.RAW]: 'Raw Bytes',
  [MediaImageToAudioModes.SPECTROGRAM]: 'Spectrogram',
});

// how a spectrogram's rows are spread over the frequencies
export enum MediaImageToAudioScales {
  LINEAR = 'linear',
  LOG = 'log',
}

export const MediaImageToAudioScalesToText: Record<MediaImageToAudioScales, string> = Object.freeze({
  [MediaImageToAudioScales.LINEAR]: 'Linear',
  [MediaImageToAudioScales.LOG]: 'Logarithmic',
});

// slow-scan tv modes `sstv` can send (the api's `MediaSSTVModes`, by value)
export enum MediaSSTVModes {
  MARTIN_1 = 'martin1',
  MARTIN_2 = 'martin2',
  PD_120 = 'pd120',
  ROBOT_36 = 'robot36',
  SCOTTIE_1 = 'scottie1',
  SCOTTIE_2 = 'scottie2',
}

export const MediaSSTVModesToText: Record<MediaSSTVModes, string> = Object.freeze({
  [MediaSSTVModes.MARTIN_1]: 'Martin 1',
  [MediaSSTVModes.MARTIN_2]: 'Martin 2',
  [MediaSSTVModes.PD_120]: 'PD 120',
  [MediaSSTVModes.ROBOT_36]: 'Robot 36',
  [MediaSSTVModes.SCOTTIE_1]: 'Scottie 1',
  [MediaSSTVModes.SCOTTIE_2]: 'Scottie 2',
});

// FSK modem modes `fsk` can encode/decode (the api's `MediaFSKModes`, by value)
export enum MediaFSKModes {
  RADIOSONDE = 'radiosonde',
  BELL_202 = 'bell202',
  BELL_103 = 'bell103',
  RTTY = 'rtty',
}

export const MediaFSKModesToText: Record<MediaFSKModes, string> = Object.freeze({
  [MediaFSKModes.RADIOSONDE]: 'Radiosonde',
  [MediaFSKModes.BELL_202]: 'Bell 202',
  [MediaFSKModes.BELL_103]: 'Bell 103',
  [MediaFSKModes.RTTY]: 'RTTY',
});

// fax modes `fax` can encode (the api's `MediaFaxModes`, by value)
export enum MediaFaxModes {
  PHONE = 'phone',
  WEFAX_120 = 'wefax120',
  WEFAX_240 = 'wefax240',
}

export const MediaFaxModesToText: Record<MediaFaxModes, string> = Object.freeze({
  [MediaFaxModes.PHONE]: 'Phone',
  [MediaFaxModes.WEFAX_120]: 'WEFAX 120',
  [MediaFaxModes.WEFAX_240]: 'WEFAX 240',
});


// what `song` plays its chords on (the api's `MediaSongSounds`)
// ffmpeg's `anoisesrc` colors (`audio noise`, `noise`), sent lowercase like the api's FFMPEGNoiseColors values
export enum MediaNoiseColors {
  BLUE = 'blue',
  BROWN = 'brown',
  PINK = 'pink',
  VELVET = 'velvet',
  VIOLET = 'violet',
  WHITE = 'white',
}

export const MediaNoiseColorsToText: Record<MediaNoiseColors, string> = Object.freeze({
  [MediaNoiseColors.BLUE]: 'Blue',
  [MediaNoiseColors.BROWN]: 'Brown',
  [MediaNoiseColors.PINK]: 'Pink',
  [MediaNoiseColors.VELVET]: 'Velvet',
  [MediaNoiseColors.VIOLET]: 'Violet',
  [MediaNoiseColors.WHITE]: 'White',
});

export enum MediaSongSounds {
  CHIPTUNE = 'CHIPTUNE',
  PAD = 'PAD',
  PIANO = 'PIANO',
  PLUCK = 'PLUCK',
}

export const MediaSongSoundsToText: Record<MediaSongSounds, string> = Object.freeze({
  [MediaSongSounds.CHIPTUNE]: 'Chiptune',
  [MediaSongSounds.PAD]: 'Pad',
  [MediaSongSounds.PIANO]: 'Piano',
  [MediaSongSounds.PLUCK]: 'Pluck',
});

// how `text`/`drawtext` lines up the lines of its text
export enum MediaTextAlignments {
  CENTER = 'center',
  JUSTIFY = 'justify',
  LEFT = 'left',
  RIGHT = 'right',
}

export const MediaTextAlignmentsToText: Record<MediaTextAlignments, string> = Object.freeze({
  [MediaTextAlignments.CENTER]: 'Center',
  [MediaTextAlignments.JUSTIFY]: 'Justify',
  [MediaTextAlignments.LEFT]: 'Left',
  [MediaTextAlignments.RIGHT]: 'Right',
});


export enum MediaStammerColorModes {
  FAST_8 = 'FAST_8',
  FULL_8 = 'FULL_8',
  FULL = 'FULL',
}

export const MediaStammerColorModesToText: Record<MediaStammerColorModes, string> = Object.freeze({
  [MediaStammerColorModes.FAST_8]: 'Fast 8-bit Color (Fastest)',
  [MediaStammerColorModes.FULL_8]: 'Full 8-bit Color (Slow)',
  [MediaStammerColorModes.FULL]: 'Full 16-bit Color (Fast)',
});


export enum MediaStammerMatcherModes {
  BASIC = 'BASIC',
  COMBINATION = 'COMBINATION',
  UNIQUE = 'UNIQUE',
  WEIGHTED = 'WEIGHTED',
}

export const MediaStammerMatcherModesToText: Record<MediaStammerMatcherModes, string> = Object.freeze({
  [MediaStammerMatcherModes.BASIC]: 'Basic (replace with most similar frame)',
  [MediaStammerMatcherModes.COMBINATION]: 'Combination (blend multiple frames)',
  [MediaStammerMatcherModes.UNIQUE]: 'Unique (each carrier frame used once)',
  [MediaStammerMatcherModes.WEIGHTED]: 'Weighted (A-weighted audio matching)',
});


// Sony Timecode's alignments and formats, the vegastimecode endpoint takes these names
export enum MediaVegasTimecodeHorizontal {
  CENTER = 'center',
  LEFT = 'left',
  RIGHT = 'right',
}

export enum MediaVegasTimecodeVertical {
  BOTTOM = 'bottom',
  CENTER = 'center',
  TOP = 'top',
}

export enum MediaVegasTimecodeTypes {
  DROP = 'drop',
  EBU = 'ebu',
  FEET16 = 'feet16',
  FEET35 = 'feet35',
  FILM = 'film',
  FRAMES = 'frames',
  IVTC = 'ivtc',
  NONDROP = 'nondrop',
  SECONDS = 'seconds',
  SMPTE30 = 'smpte30',
  TIME = 'time',
  TIMEFRAMES = 'timeframes',
}

export const MediaVegasTimecodeTypesToText: Record<MediaVegasTimecodeTypes, string> = Object.freeze({
  [MediaVegasTimecodeTypes.DROP]: 'SMPTE Drop (29.97 fps, 00:00:01;10)',
  [MediaVegasTimecodeTypes.EBU]: 'SMPTE EBU (25 fps)',
  [MediaVegasTimecodeTypes.FEET16]: 'Feet & Frames 16mm',
  [MediaVegasTimecodeTypes.FEET35]: 'Feet & Frames 35mm',
  [MediaVegasTimecodeTypes.FILM]: 'SMPTE Film Sync (24 fps)',
  [MediaVegasTimecodeTypes.FRAMES]: 'Absolute Frames',
  [MediaVegasTimecodeTypes.IVTC]: 'SMPTE Film Sync IVTC (23.976 fps)',
  [MediaVegasTimecodeTypes.NONDROP]: 'SMPTE Non-Drop (29.97 fps)',
  [MediaVegasTimecodeTypes.SECONDS]: 'Seconds',
  [MediaVegasTimecodeTypes.SMPTE30]: 'SMPTE 30 (30 fps)',
  [MediaVegasTimecodeTypes.TIME]: 'Time',
  [MediaVegasTimecodeTypes.TIMEFRAMES]: 'Time & Frames',
});


export enum MediaDepthColormaps {
  GRAY = 'GRAY',
  INFERNO = 'INFERNO',
  MAGMA = 'MAGMA',
  PLASMA = 'PLASMA',
  TURBO = 'TURBO',
  VIRIDIS = 'VIRIDIS',
}

export enum MediaParallaxMotions {
  CIRCLE = 'CIRCLE',
  SWAY = 'SWAY',
  ZOOM = 'ZOOM',
}

export enum MediaStereoTypes {
  ANAGLYPH = 'ANAGLYPH',
  CROSSEYE = 'CROSSEYE',
  MAGICEYE = 'MAGICEYE',
  SIDEBYSIDE = 'SIDEBYSIDE',
  WIGGLE = 'WIGGLE',
}

export enum MediaWiggleDirections {
  DOWN = 'DOWN',
  LEFT = 'LEFT',
  RIGHT = 'RIGHT',
  UP = 'UP',
}


export enum MediaWordcloudShapes {
  CIRCLE = 'CIRCLE',
  CLOUD = 'CLOUD',
  HEART = 'HEART',
  RECTANGLE = 'RECTANGLE',
  STAR = 'STAR',
}


// `IMAGE` colors each word like the image under it, only with an image
export enum MediaWordcloudThemes {
  FIRE = 'FIRE',
  FOREST = 'FOREST',
  IMAGE = 'IMAGE',
  MONO = 'MONO',
  NEON = 'NEON',
  OCEAN = 'OCEAN',
  PASTEL = 'PASTEL',
  RAINBOW = 'RAINBOW',
  SUNSET = 'SUNSET',
}


export enum MessageComponentCustomIds {
  // `auto-embed-undo.{userId}.{messageId}`, the Undo button on an auto-embed: deletes it and brings back the link's own
  // preview on their message
  AUTO_EMBED_UNDO = 'auto-embed-undo',
  // the Join button on the message an editor launch posts: launches the activity in that channel (Discord joins the one
  // already running there)
  EDITOR_JOIN = 'editor-join',
  // `entry-point-join.<user id>`: the Join button on the message an entry point ("Mess Around") launch posts: the same
  // activity, opened on its editor-or-games choice like the launch was, with whoever launched it first under "Jump in
  // with someone"
  ENTRY_POINT_JOIN = 'entry-point-join',
  // the Join button on the message a `/games play` launch posts: the same activity, opened on its game rooms
  GAMES_JOIN = 'games-join',
  // Open in Activity on Flag Guesser's messages in chat (`/games flag-guesser`): the activity in that channel, opened on
  // Flag Guesser's rooms
  FLAG_GUESSER_ACTIVITY = 'flag-guesser-activity',
  // `editor-template.<code>`: Try it on a template card the api posts (notsobot.api utilities/tools/editor/sharing.py)
  EDITOR_TEMPLATE = 'editor-template',
  // `activity-invite.<code>`: Join on a room invite's card the api posts, the activity opens in that room (notsobot.api
  // utilities/tools/activity/invites.py)
  ACTIVITY_INVITE = 'activity-invite',
  // `activity-game.<game>`: Play on a game's result the api posts (Share in Hold the Line), the activity opens in that
  // game (notsobot.api utilities/tools/editor/sharing.py `game_result_post`)
  ACTIVITY_GAME = 'activity-game',
  MAKE_PERMANENT_USING_NITRO = 'make-permanent-using-nitro',
  // `selected-media-clear.{messageId}`, Clear on Select Media's replies: clears the presser's selection if it's still that
  // message's (an older reply's button never clears a newer one)
  SELECTED_MEDIA_CLEAR = 'selected-media-clear',
  // a gallery's one button for every hosted item that fits the clicker's upload limit, found from the message itself
  // (ten file ids don't fit in a custom id)
  MAKE_PERMANENT_GALLERY_USING_NITRO = 'make-permanent-gallery-using-nitro',
  // `music-controls.{control}`, the pause/resume and skip buttons on `music play` and `music info`
  MUSIC_CONTROLS = 'music-controls',
  // `tabletop-board.{action}.{page}[...]`, quick SFX pads & scene switcher in chat
  TABLETOP_BOARD = 'tabletop-board',
  // `guild-report.{action}.{reportId}`, the resolve/dismiss/reopen/respond buttons on a reports logger's message
  GUILD_REPORT = 'guild-report',
  // `guild-report-respond.{guildId}.{reportId}`, the Respond button on the reporter's DMs about their server report
  GUILD_REPORT_RESPOND = 'guild-report-respond',
  // `guild-report-mute.{guildId}.{reportId}`, the Stop DMs button on those DMs
  GUILD_REPORT_MUTE = 'guild-report-mute',
  // `guild-warning.{action}.{userId}.{warningId}`, the undo/mute/kick/ban buttons on a moderation logger's warning
  GUILD_WARNING = 'guild-warning',
  // `report-respond.{reportId}`, the Respond button on the DMs about a report to the developers
  REPORT_RESPOND = 'report-respond',
}


export enum Mimetypes {
  // only as `convert`'s output, a document of the media's picture(s)
  APPLICATION_PDF = 'application/pdf',
  AUDIO_AAC = 'audio/aac',
  AUDIO_FLAC = 'audio/flac',
  AUDIO_MP3 = 'audio/mp3',
  // an mp4 with only audio (`.m4a`)
  AUDIO_MP4 = 'audio/mp4',
  AUDIO_MPEG = 'audio/mpeg',
  AUDIO_OGG = 'audio/ogg',
  AUDIO_WAV = 'audio/wav',
  AUDIO_X_MATROSKA = 'audio/x-matroska',
  AUDIO_X_WAV = 'audio/x-wav',
  IMAGE_BMP = 'image/bmp',
  IMAGE_GIF = 'image/gif',
  IMAGE_JPEG = 'image/jpeg',
  IMAGE_PNG = 'image/png',
  IMAGE_TIFF = 'image/tiff',
  IMAGE_WEBP = 'image/webp',
  IMAGE_X_APNG = 'image/x-apng',
  VIDEO_M4V = 'video/x-m4v',
  VIDEO_MP4 = 'video/mp4',
  VIDEO_MPEG = 'video/mpeg',
  VIDEO_QUICKTIME = 'video/quicktime',
  VIDEO_WEBM = 'video/webm',
  VIDEO_X_MATROSKA = 'video/x-matroska',
  VIDEO_X_MSVIDEO = 'video/x-msvideo',
  VIDEO_X_MS_WMV = 'video/x-ms-wmv',
}

export const MimetypesToExtension: Record<Mimetypes, string> = Object.freeze({
  [Mimetypes.APPLICATION_PDF]: 'pdf',
  [Mimetypes.AUDIO_AAC]: 'm4a',
  [Mimetypes.AUDIO_FLAC]: 'flac',
  [Mimetypes.AUDIO_MP3]: 'mp3',
  [Mimetypes.AUDIO_MP4]: 'm4a',
  [Mimetypes.AUDIO_MPEG]: 'mp3',
  [Mimetypes.AUDIO_OGG]: 'ogg',
  [Mimetypes.AUDIO_WAV]: 'wav',
  [Mimetypes.AUDIO_X_MATROSKA]: 'mka',
  [Mimetypes.AUDIO_X_WAV]: 'wav',
  [Mimetypes.IMAGE_BMP]: 'bmp',
  [Mimetypes.IMAGE_GIF]: 'gif',
  [Mimetypes.IMAGE_JPEG]: 'jpg',
  [Mimetypes.IMAGE_PNG]: 'png',
  [Mimetypes.IMAGE_TIFF]: 'tiff',
  [Mimetypes.IMAGE_WEBP]: 'webp',
  [Mimetypes.IMAGE_X_APNG]: 'x-apng',
  [Mimetypes.VIDEO_M4V]: 'm4v',
  [Mimetypes.VIDEO_MP4]: 'mp4',
  [Mimetypes.VIDEO_MPEG]: 'mpeg',
  [Mimetypes.VIDEO_QUICKTIME]: 'mov',
  [Mimetypes.VIDEO_WEBM]: 'webm',
  [Mimetypes.VIDEO_X_MATROSKA]: 'mkv',
  [Mimetypes.VIDEO_X_MSVIDEO]: 'avi',
  [Mimetypes.VIDEO_X_MS_WMV]: 'wmv',
});


export const MIMETYPES_AUDIO_EMBEDDABLE = Object.freeze([
  Mimetypes.AUDIO_AAC,
  //Mimetypes.AUDIO_FLAC,
  Mimetypes.AUDIO_MP3,
  Mimetypes.AUDIO_MPEG,
  Mimetypes.AUDIO_OGG,
  Mimetypes.AUDIO_WAV,
  Mimetypes.AUDIO_X_MATROSKA,
]);

export const MIMETYPES_IMAGE_EMBEDDABLE = Object.freeze([
  Mimetypes.IMAGE_GIF,
  Mimetypes.IMAGE_JPEG,
  Mimetypes.IMAGE_PNG,
  Mimetypes.IMAGE_WEBP,
  // Mimetypes.IMAGE_X_APNG, // Discord does not like user uploaded apngs still
]);

export const MIMETYPES_VIDEO_EMBEDDABLE = Object.freeze([
  Mimetypes.VIDEO_QUICKTIME,
  Mimetypes.VIDEO_MP4,
  Mimetypes.VIDEO_WEBM,
  Mimetypes.VIDEO_X_MATROSKA,
]);


export const MIMETYPES_SAFE_EMBED = MIMETYPES_IMAGE_EMBEDDABLE;


export enum MLDiffusionModels {
  FLUX_KLEIN = 'FLUX_KLEIN',
}

export const MLDiffusionModelsToText = Object.freeze({
  [MLDiffusionModels.FLUX_KLEIN]: 'Flux Klein (Realistic)',
});


// api-ml-interrogate's models (the api's `MLInterrogateModels`), Florence-2 first since it's the default. Typed as
// `clip-negative` too (TagScript turns `-` into `_`, the prefix arg's search splits both)
export enum MLInterrogateModels {
  FLORENCE = 'FLORENCE',
  FLORENCE_MEDIUM = 'FLORENCE_MEDIUM',
  FLORENCE_SHORT = 'FLORENCE_SHORT',
  CLIP = 'CLIP',
  CLIP_CLASSIC = 'CLIP_CLASSIC',
  CLIP_NEGATIVE = 'CLIP_NEGATIVE',
}

export const MLInterrogateModelsToText = Object.freeze({
  [MLInterrogateModels.FLORENCE]: 'Florence-2: Detailed (Default)',
  [MLInterrogateModels.FLORENCE_MEDIUM]: 'Florence-2: Medium (2-3 Sentences)',
  [MLInterrogateModels.FLORENCE_SHORT]: 'Florence-2: Short (One Sentence)',
  [MLInterrogateModels.CLIP]: 'CLIP: Prompt Tags',
  [MLInterrogateModels.CLIP_CLASSIC]: 'CLIP: Classic Prompt',
  [MLInterrogateModels.CLIP_NEGATIVE]: 'CLIP: Negative Prompt',
});


export enum ProxyRequestMethods {
  DELETE = 'DELETE',
  GET = 'GET',
  HEAD = 'HEAD',
  PATCH = 'PATCH',
  POST = 'POST',
  PUT = 'PUT',
}


// commands with the same key share one bucket per guild/channel, grouped by the backend they use up. the prefixed and
// slash clients share one ratelimiter (see bot.ts) so `.imagine` and `/tools ml imagine` count against each other too.
// the `shared.` prefix keeps them apart from detritus' per command keys, the website labels the group by the key
export const RatelimitKeys = Object.freeze({
  // opening the activity (`/editor`, `/games play`, the Launch entry point): no job runs, its own bucket so a launch
  // doesn't wait on (or hold up) the channel's media commands
  ACTIVITY: 'shared.activity',
  // the headless browser and the downloader, both hold a worker for seconds
  BROWSER: 'shared.browser',
  MEDIA: 'shared.media',
  // model inference that isn't diffusion (ocr, transcribe, labels, tone, interrogate)
  ML: 'shared.ml',
  // diffusion, all of it queues on the one gpu
  ML_IMAGE: 'shared.ml_image',
  SEARCH: 'shared.search',
});

export const CommandRatelimits = Object.freeze({
  // per person, not per channel: a few people opening it together in one channel is how it's meant to be used
  ACTIVITY: [
    {duration: 5000, limit: 10, key: RatelimitKeys.ACTIVITY, type: 'guild'},
    {duration: 3000, limit: 2, key: RatelimitKeys.ACTIVITY, type: 'user'},
  ],
  BROWSER: [
    {duration: 5000, limit: 5, key: RatelimitKeys.BROWSER, type: 'guild'},
    {duration: 2000, limit: 2, key: RatelimitKeys.BROWSER, type: 'channel'},
  ],
  MEDIA: [
    {duration: 5000, limit: 5, key: RatelimitKeys.MEDIA, type: 'guild'},
    {duration: 1000, limit: 1, key: RatelimitKeys.MEDIA, type: 'channel'},
  ],
  ML: [
    {duration: 5000, limit: 10, key: RatelimitKeys.ML, type: 'guild'},
    {duration: 3000, limit: 3, key: RatelimitKeys.ML, type: 'channel'},
  ],
  ML_IMAGE: [
    {duration: 4000, limit: 4, key: RatelimitKeys.ML_IMAGE, type: 'guild'},
    {duration: 2000, limit: 2, key: RatelimitKeys.ML_IMAGE, type: 'channel'},
  ],
  SEARCH: [
    {duration: 5000, limit: 5, key: RatelimitKeys.SEARCH, type: 'guild'},
    {duration: 2000, limit: 2, key: RatelimitKeys.SEARCH, type: 'channel'},
  ],
} satisfies Record<keyof typeof RatelimitKeys, Array<CommandRatelimitOptions>>);


export enum RedditKindTypes {
  COMMENT = 't1',
  ACCOUNT = 't2',
  LINK = 't3',
  MESSAGE = 't4',
  SUBREDDIT = 't5',
  AWARD = 't6',
}


export enum RedditSortTypes {
  COMMENTS = 'COMMENTS',
  HOT = 'HOT',
  NEW = 'NEW',
  RELEVANCE = 'RELEVANCE',
  TOP = 'TOP',
}


export enum RedditTimeTypes {
  HOUR = 'HOUR',
  DAY = 'DAY',
  WEEK = 'WEEK',
  MONTH = 'MONTH',
  YEAR = 'YEAR',
  ALL = 'ALL',
}



export enum RedisChannels {
  COMMUNITY_FEATURES_UPDATE = 'COMMUNITY_FEATURES_UPDATE',
  COMMUNITY_SETTINGS_UPDATE = 'COMMUNITY_SETTINGS_UPDATE',
  DISCORD_GUILD_SETTINGS_UPDATE = 'DISCORD_GUILD_SETTINGS_UPDATE',
  GUILD_DECOY_UPDATE = 'GUILD_DECOY_UPDATE',
  GUILD_LOGGER_UPDATE = 'GUILD_LOGGER_UPDATE',
  GUILD_PREFIX_UPDATE = 'GUILD_PREFIX_UPDATE',
  GUILD_REPORT_MESSAGE_CREATE = 'GUILD_REPORT_MESSAGE_CREATE',
  GUILD_REPORT_UPDATE = 'GUILD_REPORT_UPDATE',
  GUILD_RULES_UPDATE = 'GUILD_RULES_UPDATE',
  GUILD_WARNING_DELETE = 'GUILD_WARNING_DELETE',
  GUILD_WARNING_DELETE_BULK = 'GUILD_WARNING_DELETE_BULK',
  INFO_DISCORD_REQUEST = 'INFO_DISCORD_REQUEST',
  MUSIC_CONTROL = 'MUSIC_CONTROL',
  PREMIUM_COMMUNITIES_UPDATE = 'PREMIUM_COMMUNITIES_UPDATE',
  REMINDER_CREATE = 'REMINDER_CREATE',
  REMINDER_DELETE = 'REMINDER_DELETE',
  REMINDER_UPDATE = 'REMINDER_UPDATE',
  REPORT_MESSAGE_CREATE = 'REPORT_MESSAGE_CREATE',
  SELECTED_MEDIA_UPDATE = 'SELECTED_MEDIA_UPDATE',
  TAG_DELETE = 'TAG_DELETE',
  TAG_DELETE_BULK = 'TAG_DELETE_BULK',
  TAG_UPDATE = 'TAG_UPDATE',
  TIMED_BAN_CREATE = 'TIMED_BAN_CREATE',
  TIMED_BAN_DELETE = 'TIMED_BAN_DELETE',
  USER_SETTINGS_UPDATE = 'USER_SETTINGS_UPDATE',
  USER_UPDATE = 'USER_UPDATE',
}


export const ReminderMessages = [
  'drink water',
  'eat your water',
  'eat your vegetables',
  'fancy water',
  'get that bread',
  'hydrate',
  'love thy water',
  'nothing meaningful',
  'notsobot',
  'reminder',
  'take that sip of water',
  'the cosmos',
  'touch grass',
  'u\'re beautiful',
  'ur face',
  'water',
];


// a member's `report` to their server's moderators (`ReportTypes` are the ones to the NotSoBot developers)
export enum GuildReportTypes {
  USER = 0,
  MESSAGE = 1,
}

export enum ReportStatuses {
  OPEN = 0,
  RESOLVED = 1,
  DISMISSED = 2,
}

export enum ReportTypes {
  BUG = 0,
  USER = 1,
  SERVER = 2,
  MESSAGE = 3,
  TAG = 4,
}


export enum ReuploadStatuses {
  STARTED = 1,
  FINISHED = 2,
  FAILED = 3,
  CANCELLED = 4,
}



export enum TagBlobStorageTypes {
  USER = 0,
  CHANNEL = 1,
  GUILD = 2,
  GLOBAL = 3,
}


// the API's `TagDirectoryCategories`, a directory listing has one (`OTHER` by default)
export enum TagDirectoryCategories {
  OTHER = 0,
  AI = 1,
  CLIPS = 2,
  FILTERS = 3,
  GAMES = 4,
  MEMES = 5,
  UTILITY = 6,
  LOGO_EDITING = 7,
}


// the API's `TagDirectoryVerificationStates`
export enum TagDirectoryVerificationStates {
  UNVERIFIED = 0,
  PENDING_VERIFICATION = 1,
  VERIFIED = 2,
}


export enum TagGenerationModels {
  ANTHROPIC_CLAUDE_HAIKU_5_5 = 'ANTHROPIC_CLAUDE_HAIKU_5_5',
  ANTHROPIC_CLAUDE_SONNET_5_5 = 'ANTHROPIC_CLAUDE_SONNET_5_5',
  DEEPSEEK_FLASH = 'DEEPSEEK_FLASH',
  DEEPSEEK_PRO = 'DEEPSEEK_PRO',
  GOOGLE_GEMINI_3_8_FLASH = 'GOOGLE_GEMINI_3_8_FLASH',
  GOOGLE_GEMINI_4_HYDROGEN = 'GOOGLE_GEMINI_4_HYDROGEN',
  GOOGLE_GEMMA_4 = 'GOOGLE_GEMMA_4',
  META_MUSE_SPARK_1_3 = 'META_MUSE_SPARK_1_3',
  META_MUSE_SPARK_1_3_CONTRIBUTOR = 'META_MUSE_SPARK_1_3_CONTRIBUTOR',
  MINIMAX_M3 = 'MINIMAX_M3',
  MOONSHOT_AI_KIMI_K2_7_CODE = 'MOONSHOT_AI_KIMI_K2_7_CODE',
  NVIDIA_NEMOTRON_3_NANO_OMNI = 'NVIDIA_NEMOTRON_3_NANO_OMNI',
  NVIDIA_NEMOTRON_3_SUPER = 'NVIDIA_NEMOTRON_3_SUPER',
  NVIDIA_NEMOTRON_3_ULTRA = 'NVIDIA_NEMOTRON_3_ULTRA',
  OPENAI_GPT_6_LUNA = 'OPENAI_GPT_6_LUNA',
  OPENAI_GPT_6_1_SOL = 'OPENAI_GPT_6_1_SOL',
  OPENAI_GPT_OSS = 'OPENAI_GPT_OSS',
  QWEN_3_8_FLASH = 'QWEN_3_8_FLASH',
  QWEN_3_8_MAX = 'QWEN_3_8_MAX',
  XAI_GROK_4_7 = 'XAI_GROK_4_7',
  XIAOMI_MIMO_V2_6_FLASH = 'XIAOMI_MIMO_V2_6_FLASH',
  XIAOMI_MIMO_V2_6_PRO = 'XIAOMI_MIMO_V2_6_PRO',
  ZAI_GLM_5_3 = 'ZAI_GLM_5_3',
  ZAI_GLM_5_3_FLASH = 'ZAI_GLM_5_3_FLASH',
}


export const TagGenerationModelsToText = Object.freeze({
  [TagGenerationModels.ANTHROPIC_CLAUDE_HAIKU_5_5]: 'Anthropic Claude Haiku 5.5',
  [TagGenerationModels.ANTHROPIC_CLAUDE_SONNET_5_5]: 'Anthropic Claude Sonnet 5.5',
  [TagGenerationModels.DEEPSEEK_FLASH]: 'DeepSeek Flash',
  [TagGenerationModels.DEEPSEEK_PRO]: 'DeepSeek Pro',
  [TagGenerationModels.GOOGLE_GEMINI_3_8_FLASH]: 'Google Gemini 3.8 Flash',
  [TagGenerationModels.GOOGLE_GEMINI_4_HYDROGEN]: 'Google Gemini 4 Hydrogen',
  [TagGenerationModels.GOOGLE_GEMMA_4]: 'Google Gemma 4',
  [TagGenerationModels.META_MUSE_SPARK_1_3]: 'Meta Muse Spark 1.3',
  [TagGenerationModels.META_MUSE_SPARK_1_3_CONTRIBUTOR]: 'Meta Muse Spark 1.3 Contributor',
  [TagGenerationModels.MINIMAX_M3]: 'MiniMax M3',
  [TagGenerationModels.MOONSHOT_AI_KIMI_K2_7_CODE]: 'Moonshot AI Kimi K2.7 Code',
  [TagGenerationModels.NVIDIA_NEMOTRON_3_NANO_OMNI]: 'NVIDIA Nemotron 3 Nano Omni',
  [TagGenerationModels.NVIDIA_NEMOTRON_3_SUPER]: 'NVIDIA Nemotron 3 Super',
  [TagGenerationModels.NVIDIA_NEMOTRON_3_ULTRA]: 'NVIDIA Nemotron 3 Ultra',
  [TagGenerationModels.OPENAI_GPT_6_LUNA]: 'OpenAI ChatGPT 6 Luna',
  [TagGenerationModels.OPENAI_GPT_6_1_SOL]: 'OpenAI ChatGPT 6.1 Sol',
  [TagGenerationModels.OPENAI_GPT_OSS]: 'OpenAI ChatGPT OSS',
  [TagGenerationModels.QWEN_3_8_FLASH]: 'Qwen 3.8 Flash',
  [TagGenerationModels.QWEN_3_8_MAX]: 'Qwen 3.8 Max',
  [TagGenerationModels.XAI_GROK_4_7]: 'xAI Grok 4.7',
  [TagGenerationModels.XIAOMI_MIMO_V2_6_FLASH]: 'Xiaomi MiMo v2.6 Flash',
  [TagGenerationModels.XIAOMI_MIMO_V2_6_PRO]: 'Xiaomi MiMo v2.6 Pro',
  [TagGenerationModels.ZAI_GLM_5_3]: 'ZAI GLM 5.3',
  [TagGenerationModels.ZAI_GLM_5_3_FLASH]: 'ZAI GLM 5.3 Flash',
});


// mirrors the api's `TAG_GENERATION_MODELS_ALLOWED_FOR_PREMIUM`, usable with the user's or the server's max (from a
// member who gave it their premium)
export const TAG_GENERATION_MODELS_ALLOWED_FOR_PREMIUM = Object.freeze([
  TagGenerationModels.ANTHROPIC_CLAUDE_HAIKU_5_5,
  TagGenerationModels.DEEPSEEK_FLASH,
  TagGenerationModels.GOOGLE_GEMINI_4_HYDROGEN,
  TagGenerationModels.GOOGLE_GEMMA_4,
  TagGenerationModels.META_MUSE_SPARK_1_3_CONTRIBUTOR,
  TagGenerationModels.MINIMAX_M3,
  TagGenerationModels.NVIDIA_NEMOTRON_3_NANO_OMNI,
  TagGenerationModels.NVIDIA_NEMOTRON_3_SUPER,
  TagGenerationModels.NVIDIA_NEMOTRON_3_ULTRA,
  TagGenerationModels.OPENAI_GPT_6_LUNA,
  TagGenerationModels.OPENAI_GPT_OSS,
  TagGenerationModels.QWEN_3_8_FLASH,
  TagGenerationModels.XIAOMI_MIMO_V2_6_FLASH,
  TagGenerationModels.XIAOMI_MIMO_V2_6_PRO,
  TagGenerationModels.ZAI_GLM_5_3_FLASH,
]);


// mirrors the api's `TAG_GENERATION_MODELS_ALLOWED_FOR_PREMIUM_PLUS`, needs the user's own max (the server's doesn't count)
export const TAG_GENERATION_MODELS_ALLOWED_FOR_PREMIUM_PLUS = Object.freeze([
  TagGenerationModels.ANTHROPIC_CLAUDE_SONNET_5_5,
  TagGenerationModels.DEEPSEEK_PRO,
  TagGenerationModels.GOOGLE_GEMINI_3_8_FLASH,
  TagGenerationModels.META_MUSE_SPARK_1_3,
  TagGenerationModels.MOONSHOT_AI_KIMI_K2_7_CODE,
  TagGenerationModels.OPENAI_GPT_6_1_SOL,
  TagGenerationModels.QWEN_3_8_MAX,
  TagGenerationModels.XAI_GROK_4_7,
  TagGenerationModels.ZAI_GLM_5_3,
]);


// the tier is in the name so people know what they need before picking it, since the api errors instead of falling back
export const TagGenerationModelsToTextWithTier = Object.freeze(Object.fromEntries(Object.values(TagGenerationModels).map((value) => {
  const name = TagGenerationModelsToText[value] || value;
  if (TAG_GENERATION_MODELS_ALLOWED_FOR_PREMIUM_PLUS.includes(value)) {
    return [value, `${name} (Max, personal)`];
  }
  // the rest need what NotSoAI itself does (Plus, Max or NotSoCredits), no tier to name
  return [value, name];
})) as Record<TagGenerationModels, string>);


export enum TagGenerationPersonalityPreferences {
  AUTOMATIC = 'AUTOMATIC',
  DEFAULT = 'DEFAULT',
  SERVER = 'SERVER',
  USER = 'USER',
}


export const TagGenerationPersonalityPreferencesToText = Object.freeze({
  [TagGenerationPersonalityPreferences.AUTOMATIC]: 'Automatic (User -> Server -> Default)',
  [TagGenerationPersonalityPreferences.DEFAULT]: 'Default Personality',
  [TagGenerationPersonalityPreferences.SERVER]: 'Server Personality',
  [TagGenerationPersonalityPreferences.USER]: 'User Personality',
});


export const TAG_GENERATION_PERSONALITY_DEFAULT = 'Make sure to answer extremely informally and to use a lot of lowercase and some shortened words and do not use any emojis or terms like "my dude", "bruh", "bestie", "fr", "like", "yo".';


export enum TagSearchSortByFilters {
  CREATED = 0,
  EDITED = 1,
  LAST_USED = 2,
  USES = 3,
  // uses in the last 7/30/365 days (the api counts them in clickhouse), tags then come with `recent_uses`
  USES_WEEK = 4,
  USES_MONTH = 5,
  USES_YEAR = 6,
}


export enum TagVariableStorageTypes {
  USER = 0,
  CHANNEL = 1,
  GUILD = 2,
  GLOBAL = 3,
}


// the files `transcribe` can also give the transcription as
export enum TranscribeFileFormats {
  ASS = 'ass',
  LRC = 'lrc',
  SRT = 'srt',
}

export const TranscribeFileFormatsToText: Record<TranscribeFileFormats, string> = Object.freeze({
  [TranscribeFileFormats.ASS]: 'ASS Subtitles (.ass)',
  [TranscribeFileFormats.LRC]: 'LRC Lyrics (.lrc)',
  [TranscribeFileFormats.SRT]: 'SRT Subtitles (.srt)',
});

export enum Timezones {
  // Pacific (far west)
  PACIFIC_MIDWAY = 'Pacific/Midway',
  PACIFIC_HONOLULU = 'Pacific/Honolulu',
  PACIFIC_MARQUESAS = 'Pacific/Marquesas',
  PACIFIC_GAMBIER = 'Pacific/Gambier',
  PACIFIC_PITCAIRN = 'Pacific/Pitcairn',
  
  // Americas - North America
  AMERICA_ANCHORAGE = 'America/Anchorage',
  AMERICA_LOS_ANGELES = 'America/Los_Angeles',
  AMERICA_PHOENIX = 'America/Phoenix',
  AMERICA_DENVER = 'America/Denver',
  AMERICA_CHICAGO = 'America/Chicago',
  AMERICA_NEW_YORK = 'America/New_York',
  AMERICA_TORONTO = 'America/Toronto',
  AMERICA_MEXICO_CITY = 'America/Mexico_City',
  // british columbia, alberta and manitoba stop changing clocks on 2026-11-01 (tzdata 2026e), so they no longer match the us zones
  AMERICA_VANCOUVER = 'America/Vancouver',
  AMERICA_EDMONTON = 'America/Edmonton',
  AMERICA_WINNIPEG = 'America/Winnipeg',
  
  // Americas - Caribbean & Atlantic
  AMERICA_PUERTO_RICO = 'America/Puerto_Rico',
  AMERICA_HALIFAX = 'America/Halifax',
  AMERICA_ST_JOHNS = 'America/St_Johns',
  
  // Americas - South America
  AMERICA_CARACAS = 'America/Caracas',
  AMERICA_SANTIAGO = 'America/Santiago',
  AMERICA_BOGOTA = 'America/Bogota',
  AMERICA_LIMA = 'America/Lima',
  AMERICA_LA_PAZ = 'America/La_Paz',
  AMERICA_SAO_PAULO = 'America/Sao_Paulo',
  AMERICA_ARGENTINA_BUENOS_AIRES = 'America/Argentina/Buenos_Aires',

  // Atlantic
  ATLANTIC_AZORES = 'Atlantic/Azores',
  ATLANTIC_CAPE_VERDE = 'Atlantic/Cape_Verde',

  // Europe
  EUROPE_LONDON = 'Europe/London',
  EUROPE_LISBON = 'Europe/Lisbon',
  EUROPE_DUBLIN = 'Europe/Dublin',
  EUROPE_PARIS = 'Europe/Paris',
  EUROPE_BERLIN = 'Europe/Berlin',
  EUROPE_ROME = 'Europe/Rome',
  EUROPE_MADRID = 'Europe/Madrid',
  EUROPE_AMSTERDAM = 'Europe/Amsterdam',
  EUROPE_ZURICH = 'Europe/Zurich',
  EUROPE_WARSAW = 'Europe/Warsaw',
  EUROPE_PRAGUE = 'Europe/Prague',
  EUROPE_VIENNA = 'Europe/Vienna',
  EUROPE_ATHENS = 'Europe/Athens',
  EUROPE_BUCHAREST = 'Europe/Bucharest',
  EUROPE_HELSINKI = 'Europe/Helsinki',
  EUROPE_ISTANBUL = 'Europe/Istanbul',
  EUROPE_MOSCOW = 'Europe/Moscow',
  EUROPE_MINSK = 'Europe/Minsk',
  EUROPE_KYIV = 'Europe/Kiev',

  // Africa
  AFRICA_CASABLANCA = 'Africa/Casablanca',
  AFRICA_LAGOS = 'Africa/Lagos',
  AFRICA_CAIRO = 'Africa/Cairo',
  AFRICA_JOHANNESBURG = 'Africa/Johannesburg',
  AFRICA_NAIROBI = 'Africa/Nairobi',

  // Middle East
  ASIA_DUBAI = 'Asia/Dubai',
  ASIA_TEHRAN = 'Asia/Tehran',
  ASIA_JERUSALEM = 'Asia/Jerusalem',
  ASIA_RIYADH = 'Asia/Riyadh',
  ASIA_BAGHDAD = 'Asia/Baghdad',
  ASIA_BAKU = 'Asia/Baku',

  // Central Asia
  ASIA_KABUL = 'Asia/Kabul',
  ASIA_YEKATERINBURG = 'Asia/Yekaterinburg',
  ASIA_KARACHI = 'Asia/Karachi',
  ASIA_TASHKENT = 'Asia/Tashkent',
  ASIA_KOLKATA = 'Asia/Kolkata',
  ASIA_KATHMANDU = 'Asia/Kathmandu',
  ASIA_DHAKA = 'Asia/Dhaka',
  ASIA_YANGON = 'Asia/Yangon',

  // East & Southeast Asia
  ASIA_BANGKOK = 'Asia/Bangkok',
  ASIA_JAKARTA = 'Asia/Jakarta',
  ASIA_KRASNOYARSK = 'Asia/Krasnoyarsk',
  ASIA_SINGAPORE = 'Asia/Singapore',
  ASIA_HONG_KONG = 'Asia/Hong_Kong',
  ASIA_SHANGHAI = 'Asia/Shanghai',
  ASIA_TAIPEI = 'Asia/Taipei',
  ASIA_MANILA = 'Asia/Manila',
  ASIA_IRKUTSK = 'Asia/Irkutsk',
  ASIA_TOKYO = 'Asia/Tokyo',
  ASIA_SEOUL = 'Asia/Seoul',
  ASIA_VLADIVOSTOK = 'Asia/Vladivostok',

  // Australia & Pacific
  AUSTRALIA_PERTH = 'Australia/Perth',
  AUSTRALIA_DARWIN = 'Australia/Darwin',
  AUSTRALIA_ADELAIDE = 'Australia/Adelaide',
  AUSTRALIA_BRISBANE = 'Australia/Brisbane',
  AUSTRALIA_SYDNEY = 'Australia/Sydney',
  AUSTRALIA_MELBOURNE = 'Australia/Melbourne',
  PACIFIC_AUCKLAND = 'Pacific/Auckland',
  PACIFIC_FIJI = 'Pacific/Fiji',
  PACIFIC_TONGATAPU = 'Pacific/Tongatapu',
  PACIFIC_CHATHAM = 'Pacific/Chatham',

  // Special
  UTC = 'UTC',
}


export const TimezonesToText: Record<Timezones, string> = Object.freeze({
  // Pacific (far west)
  [Timezones.PACIFIC_MIDWAY]: '(GMT-11:00) Midway Island (SST)',
  [Timezones.PACIFIC_HONOLULU]: '(GMT-10:00) Hawaii (HST)',
  [Timezones.PACIFIC_MARQUESAS]: '(GMT-09:30) Marquesas Islands (MART)',
  [Timezones.PACIFIC_GAMBIER]: '(GMT-09:00) Gambier Islands (GAMT)',
  [Timezones.PACIFIC_PITCAIRN]: '(GMT-08:00) Pitcairn Islands (PST)',

  // Americas - North America
  [Timezones.AMERICA_ANCHORAGE]: '(GMT-09:00) Alaska (AKST)',
  [Timezones.AMERICA_LOS_ANGELES]: '(GMT-08:00) Pacific Time (PST)',
  [Timezones.AMERICA_PHOENIX]: '(GMT-07:00) Arizona (MST)',
  [Timezones.AMERICA_DENVER]: '(GMT-07:00) Mountain Time (MST)',
  [Timezones.AMERICA_CHICAGO]: '(GMT-06:00) Central Time (CST)',
  [Timezones.AMERICA_NEW_YORK]: '(GMT-05:00) Eastern Time (EST)',
  [Timezones.AMERICA_TORONTO]: '(GMT-05:00) Toronto (EST)',
  [Timezones.AMERICA_MEXICO_CITY]: '(GMT-06:00) Mexico City (CST)',
  [Timezones.AMERICA_VANCOUVER]: '(GMT-07:00) Vancouver (MST)',
  [Timezones.AMERICA_EDMONTON]: '(GMT-06:00) Edmonton (CST)',
  [Timezones.AMERICA_WINNIPEG]: '(GMT-05:00) Winnipeg (EST)',

  // Americas - Caribbean & Atlantic
  [Timezones.AMERICA_PUERTO_RICO]: '(GMT-04:00) Puerto Rico (AST)',
  [Timezones.AMERICA_HALIFAX]: '(GMT-04:00) Atlantic Time (AST)',
  [Timezones.AMERICA_ST_JOHNS]: '(GMT-03:30) Newfoundland (NST)',

  // Americas - South America
  [Timezones.AMERICA_CARACAS]: '(GMT-04:00) Caracas (VET)',
  [Timezones.AMERICA_SANTIAGO]: '(GMT-04:00) Santiago (CLT)',
  [Timezones.AMERICA_BOGOTA]: '(GMT-05:00) Bogota (COT)',
  [Timezones.AMERICA_LIMA]: '(GMT-05:00) Lima (PET)',
  [Timezones.AMERICA_LA_PAZ]: '(GMT-04:00) La Paz (BOT)',
  [Timezones.AMERICA_SAO_PAULO]: '(GMT-03:00) São Paulo (BRT)',
  [Timezones.AMERICA_ARGENTINA_BUENOS_AIRES]: '(GMT-03:00) Buenos Aires (ART)',

  // Atlantic
  [Timezones.ATLANTIC_AZORES]: '(GMT-01:00) Azores (AZOT)',
  [Timezones.ATLANTIC_CAPE_VERDE]: '(GMT-01:00) Cape Verde (CVT)',

  // Europe
  [Timezones.EUROPE_LONDON]: '(GMT+00:00) London (GMT)',
  [Timezones.EUROPE_LISBON]: '(GMT+00:00) Lisbon (WET)',
  [Timezones.EUROPE_DUBLIN]: '(GMT+00:00) Dublin (GMT)',
  [Timezones.EUROPE_PARIS]: '(GMT+01:00) Paris (CET)',
  [Timezones.EUROPE_BERLIN]: '(GMT+01:00) Berlin (CET)',
  [Timezones.EUROPE_ROME]: '(GMT+01:00) Rome (CET)',
  [Timezones.EUROPE_MADRID]: '(GMT+01:00) Madrid (CET)',
  [Timezones.EUROPE_AMSTERDAM]: '(GMT+01:00) Amsterdam (CET)',
  [Timezones.EUROPE_ZURICH]: '(GMT+01:00) Zurich (CET)',
  [Timezones.EUROPE_WARSAW]: '(GMT+01:00) Warsaw (CET)',
  [Timezones.EUROPE_PRAGUE]: '(GMT+01:00) Prague (CET)',
  [Timezones.EUROPE_VIENNA]: '(GMT+01:00) Vienna (CET)',
  [Timezones.EUROPE_ATHENS]: '(GMT+02:00) Athens (EET)',
  [Timezones.EUROPE_BUCHAREST]: '(GMT+02:00) Bucharest (EET)',
  [Timezones.EUROPE_HELSINKI]: '(GMT+02:00) Helsinki (EET)',
  [Timezones.EUROPE_ISTANBUL]: '(GMT+03:00) Istanbul (TRT)',
  [Timezones.EUROPE_MOSCOW]: '(GMT+03:00) Moscow (MSK)',
  [Timezones.EUROPE_MINSK]: '(GMT+03:00) Minsk (MSK)',
  [Timezones.EUROPE_KYIV]: '(GMT+02:00) Kyiv (EET)',

  // Africa
  [Timezones.AFRICA_CASABLANCA]: '(GMT+01:00) Casablanca',
  [Timezones.AFRICA_LAGOS]: '(GMT+01:00) Lagos (WAT)',
  [Timezones.AFRICA_CAIRO]: '(GMT+02:00) Cairo (EET)',
  [Timezones.AFRICA_JOHANNESBURG]: '(GMT+02:00) Johannesburg (SAST)',
  [Timezones.AFRICA_NAIROBI]: '(GMT+03:00) Nairobi (EAT)',

  // Middle East
  [Timezones.ASIA_DUBAI]: '(GMT+04:00) Dubai (GST)',
  [Timezones.ASIA_TEHRAN]: '(GMT+03:30) Tehran (IRST)',
  [Timezones.ASIA_JERUSALEM]: '(GMT+02:00) Jerusalem (IST)',
  [Timezones.ASIA_RIYADH]: '(GMT+03:00) Riyadh (AST)',
  [Timezones.ASIA_BAGHDAD]: '(GMT+03:00) Baghdad (AST)',
  [Timezones.ASIA_BAKU]: '(GMT+04:00) Baku (AZT)',

  // Central Asia
  [Timezones.ASIA_KABUL]: '(GMT+04:30) Kabul (AFT)',
  [Timezones.ASIA_YEKATERINBURG]: '(GMT+05:00) Yekaterinburg (YEKT)',
  [Timezones.ASIA_KARACHI]: '(GMT+05:00) Karachi (PKT)',
  [Timezones.ASIA_TASHKENT]: '(GMT+05:00) Tashkent (UZT)',
  [Timezones.ASIA_KOLKATA]: '(GMT+05:30) Kolkata (IST)',
  [Timezones.ASIA_KATHMANDU]: '(GMT+05:45) Kathmandu (NPT)',
  [Timezones.ASIA_DHAKA]: '(GMT+06:00) Dhaka (BST)',
  [Timezones.ASIA_YANGON]: '(GMT+06:30) Yangon (MMT)',

  // East & Southeast Asia
  [Timezones.ASIA_BANGKOK]: '(GMT+07:00) Bangkok (ICT)',
  [Timezones.ASIA_JAKARTA]: '(GMT+07:00) Jakarta (WIB)',
  [Timezones.ASIA_KRASNOYARSK]: '(GMT+07:00) Krasnoyarsk (KRAT)',
  [Timezones.ASIA_SINGAPORE]: '(GMT+08:00) Singapore (SGT)',
  [Timezones.ASIA_HONG_KONG]: '(GMT+08:00) Hong Kong (HKT)',
  [Timezones.ASIA_SHANGHAI]: '(GMT+08:00) Shanghai (CST)',
  [Timezones.ASIA_TAIPEI]: '(GMT+08:00) Taipei (CST)',
  [Timezones.ASIA_MANILA]: '(GMT+08:00) Manila (PHT)',
  [Timezones.ASIA_IRKUTSK]: '(GMT+08:00) Irkutsk (IRKT)',
  [Timezones.ASIA_TOKYO]: '(GMT+09:00) Tokyo (JST)',
  [Timezones.ASIA_SEOUL]: '(GMT+09:00) Seoul (KST)',
  [Timezones.ASIA_VLADIVOSTOK]: '(GMT+10:00) Vladivostok (VLAT)',

  // Australia & Pacific
  [Timezones.AUSTRALIA_PERTH]: '(GMT+08:00) Perth (AWST)',
  [Timezones.AUSTRALIA_DARWIN]: '(GMT+09:30) Darwin (ACST)',
  [Timezones.AUSTRALIA_ADELAIDE]: '(GMT+09:30) Adelaide (ACST)',
  [Timezones.AUSTRALIA_BRISBANE]: '(GMT+10:00) Brisbane (AEST)',
  [Timezones.AUSTRALIA_SYDNEY]: '(GMT+10:00) Sydney (AEST)',
  [Timezones.AUSTRALIA_MELBOURNE]: '(GMT+10:00) Melbourne (AEST)',
  [Timezones.PACIFIC_AUCKLAND]: '(GMT+12:00) Auckland (NZST)',
  [Timezones.PACIFIC_FIJI]: '(GMT+12:00) Fiji (FJT)',
  [Timezones.PACIFIC_TONGATAPU]: '(GMT+13:00) Tongatapu (TOT)',
  [Timezones.PACIFIC_CHATHAM]: '(GMT+12:45) Chatham Islands (CHAST)',

  // Special
  [Timezones.UTC]: '(GMT+00:00) UTC',
});


// which zone a word shared by several zones usually means, ranked first in search and picked by prefixed commands
// (`bst` is British Summer Time far more often than Bangladesh, `pacific` shouldn't pick Pacific/Midway, `usa` shouldn't pick Alaska)
// keys are single lowercase words, a multi word country is keyed by its last word (`united states` -> `states`)
export const TimezoneSearchPreferences: Record<string, Timezones> = Object.freeze({
  // abbreviations and regions
  adt: Timezones.AMERICA_HALIFAX,
  ast: Timezones.AMERICA_HALIFAX,
  atlantic: Timezones.AMERICA_HALIFAX,
  bst: Timezones.EUROPE_LONDON,
  cdt: Timezones.AMERICA_CHICAGO,
  central: Timezones.AMERICA_CHICAGO,
  cst: Timezones.AMERICA_CHICAGO,
  eastern: Timezones.AMERICA_NEW_YORK,
  edt: Timezones.AMERICA_NEW_YORK,
  est: Timezones.AMERICA_NEW_YORK,
  ist: Timezones.ASIA_KOLKATA,
  mdt: Timezones.AMERICA_DENVER,
  mountain: Timezones.AMERICA_DENVER,
  mst: Timezones.AMERICA_DENVER,
  pacific: Timezones.AMERICA_LOS_ANGELES,
  pdt: Timezones.AMERICA_LOS_ANGELES,
  pst: Timezones.AMERICA_LOS_ANGELES,

  // countries with more than one zone
  australia: Timezones.AUSTRALIA_SYDNEY,
  canada: Timezones.AMERICA_TORONTO,
  portugal: Timezones.EUROPE_LISBON,
  russia: Timezones.EUROPE_MOSCOW,
  states: Timezones.AMERICA_NEW_YORK,
  us: Timezones.AMERICA_NEW_YORK,
  usa: Timezones.AMERICA_NEW_YORK,
  zealand: Timezones.PACIFIC_AUCKLAND,
});


// extra search words, countries (and some regions/cities) only go on zones that keep the same time as them
// (diacritics are ignored when searching, so `sao paulo` already finds São Paulo)
export const TimezonesToAliases: Partial<Record<Timezones, Array<string>>> = Object.freeze({
  // Pacific (far west)
  [Timezones.PACIFIC_MIDWAY]: ['american samoa', 'pago pago', 'niue'],
  [Timezones.PACIFIC_HONOLULU]: ['united states', 'usa', 'us', 'cook islands', 'tahiti', 'french polynesia'],
  [Timezones.PACIFIC_MARQUESAS]: ['french polynesia'],
  [Timezones.PACIFIC_GAMBIER]: ['french polynesia'],

  // Americas - North America
  [Timezones.AMERICA_ANCHORAGE]: ['united states', 'usa', 'us'],
  [Timezones.AMERICA_LOS_ANGELES]: ['united states', 'usa', 'us', 'california', 'oregon', 'nevada', 'washington state', 'seattle', 'san francisco', 'las vegas', 'tijuana'],
  [Timezones.AMERICA_PHOENIX]: ['united states', 'usa', 'us', 'hermosillo', 'sonora'],
  [Timezones.AMERICA_DENVER]: ['united states', 'usa', 'us', 'colorado', 'utah', 'salt lake city', 'boise'],
  [Timezones.AMERICA_CHICAGO]: ['united states', 'usa', 'us', 'texas', 'dallas', 'houston', 'illinois', 'minneapolis', 'new orleans'],
  [Timezones.AMERICA_NEW_YORK]: ['united states', 'usa', 'us', 'florida', 'miami', 'boston', 'washington dc', 'atlanta', 'philadelphia', 'detroit', 'bahamas', 'haiti'],
  [Timezones.AMERICA_TORONTO]: ['canada', 'ontario', 'quebec', 'montreal', 'ottawa'],
  [Timezones.AMERICA_MEXICO_CITY]: ['mexico', 'guadalajara', 'monterrey', 'guatemala', 'belize', 'el salvador', 'honduras', 'nicaragua', 'costa rica'],
  [Timezones.AMERICA_VANCOUVER]: ['canada', 'british columbia', 'victoria'],
  [Timezones.AMERICA_EDMONTON]: ['canada', 'alberta', 'calgary', 'saskatchewan', 'regina'],
  [Timezones.AMERICA_WINNIPEG]: ['canada', 'manitoba'],

  // Americas - Caribbean & Atlantic
  [Timezones.AMERICA_PUERTO_RICO]: ['dominican republic', 'santo domingo', 'barbados', 'trinidad and tobago', 'martinique', 'virgin islands'],
  [Timezones.AMERICA_HALIFAX]: ['canada', 'nova scotia', 'new brunswick', 'bermuda'],
  [Timezones.AMERICA_ST_JOHNS]: ['canada'],

  // Americas - South America
  [Timezones.AMERICA_CARACAS]: ['venezuela'],
  [Timezones.AMERICA_SANTIAGO]: ['chile'],
  [Timezones.AMERICA_BOGOTA]: ['colombia', 'panama', 'jamaica', 'cayman islands'],
  [Timezones.AMERICA_LIMA]: ['peru', 'ecuador'],
  [Timezones.AMERICA_LA_PAZ]: ['bolivia', 'guyana', 'manaus', 'amazonas'],
  [Timezones.AMERICA_SAO_PAULO]: ['brazil', 'brasil', 'rio de janeiro', 'brasilia'],
  [Timezones.AMERICA_ARGENTINA_BUENOS_AIRES]: ['argentina', 'uruguay', 'montevideo', 'paraguay', 'suriname'],

  // Atlantic
  [Timezones.ATLANTIC_AZORES]: ['portugal'],

  // Europe
  [Timezones.EUROPE_LONDON]: ['united kingdom', 'uk', 'britain', 'great britain', 'england', 'scotland', 'wales', 'northern ireland', 'jersey', 'guernsey', 'isle of man'],
  [Timezones.EUROPE_LISBON]: ['portugal', 'madeira', 'canary islands', 'faroe islands'],
  [Timezones.EUROPE_DUBLIN]: ['ireland', 'eire'],
  [Timezones.EUROPE_PARIS]: ['france', 'monaco'],
  [Timezones.EUROPE_BERLIN]: ['germany', 'deutschland', 'denmark', 'copenhagen', 'norway', 'oslo', 'sweden', 'stockholm'],
  [Timezones.EUROPE_ROME]: ['italy', 'italia', 'vatican', 'san marino', 'malta'],
  [Timezones.EUROPE_MADRID]: ['spain', 'espana'],
  [Timezones.EUROPE_AMSTERDAM]: ['netherlands', 'holland', 'nederland', 'belgium', 'brussels', 'luxembourg'],
  [Timezones.EUROPE_ZURICH]: ['switzerland', 'schweiz', 'suisse', 'liechtenstein'],
  [Timezones.EUROPE_WARSAW]: ['poland', 'polska'],
  [Timezones.EUROPE_PRAGUE]: ['czechia', 'czech republic', 'slovakia', 'bratislava'],
  [Timezones.EUROPE_VIENNA]: ['austria', 'osterreich', 'hungary', 'budapest', 'croatia', 'zagreb', 'slovenia', 'serbia', 'belgrade', 'bosnia', 'north macedonia', 'albania', 'montenegro'],
  [Timezones.EUROPE_ATHENS]: ['greece', 'cyprus'],
  [Timezones.EUROPE_BUCHAREST]: ['romania', 'bulgaria', 'sofia', 'moldova'],
  [Timezones.EUROPE_HELSINKI]: ['finland', 'estonia', 'tallinn', 'latvia', 'riga', 'lithuania', 'vilnius'],
  [Timezones.EUROPE_ISTANBUL]: ['turkey', 'turkiye', 'ankara'],
  [Timezones.EUROPE_MOSCOW]: ['russia', 'saint petersburg'],
  [Timezones.EUROPE_MINSK]: ['belarus'],
  [Timezones.EUROPE_KYIV]: ['ukraine', 'kiev'],

  // Africa
  [Timezones.AFRICA_CASABLANCA]: ['morocco'],
  [Timezones.AFRICA_LAGOS]: ['nigeria', 'algeria', 'tunisia', 'angola', 'cameroon', 'kinshasa'],
  [Timezones.AFRICA_CAIRO]: ['egypt'],
  [Timezones.AFRICA_JOHANNESBURG]: ['south africa', 'zimbabwe', 'zambia', 'mozambique', 'botswana', 'malawi', 'rwanda'],
  [Timezones.AFRICA_NAIROBI]: ['kenya', 'ethiopia', 'tanzania', 'uganda', 'somalia'],

  // Middle East
  [Timezones.ASIA_DUBAI]: ['united arab emirates', 'uae', 'abu dhabi', 'oman', 'georgia', 'tbilisi', 'armenia', 'yerevan', 'mauritius'],
  [Timezones.ASIA_TEHRAN]: ['iran'],
  [Timezones.ASIA_JERUSALEM]: ['israel', 'tel aviv'],
  [Timezones.ASIA_RIYADH]: ['saudi arabia', 'kuwait', 'qatar', 'bahrain', 'yemen'],
  [Timezones.ASIA_BAGHDAD]: ['iraq', 'jordan', 'syria'],
  [Timezones.ASIA_BAKU]: ['azerbaijan'],

  // Central Asia
  [Timezones.ASIA_KABUL]: ['afghanistan'],
  [Timezones.ASIA_YEKATERINBURG]: ['russia'],
  [Timezones.ASIA_KARACHI]: ['pakistan'],
  [Timezones.ASIA_TASHKENT]: ['uzbekistan', 'kazakhstan', 'tajikistan', 'turkmenistan', 'maldives'],
  [Timezones.ASIA_KOLKATA]: ['india', 'mumbai', 'delhi', 'bangalore', 'chennai', 'sri lanka'],
  [Timezones.ASIA_KATHMANDU]: ['nepal'],
  [Timezones.ASIA_DHAKA]: ['bangladesh', 'bhutan', 'kyrgyzstan'],
  [Timezones.ASIA_YANGON]: ['myanmar', 'burma'],

  // East & Southeast Asia
  [Timezones.ASIA_BANGKOK]: ['thailand', 'vietnam', 'hanoi', 'ho chi minh', 'cambodia', 'laos'],
  [Timezones.ASIA_JAKARTA]: ['indonesia'],
  [Timezones.ASIA_KRASNOYARSK]: ['russia'],
  [Timezones.ASIA_SINGAPORE]: ['malaysia', 'kuala lumpur', 'brunei'],
  [Timezones.ASIA_HONG_KONG]: ['macau'],
  [Timezones.ASIA_SHANGHAI]: ['china', 'beijing'],
  [Timezones.ASIA_TAIPEI]: ['taiwan'],
  [Timezones.ASIA_MANILA]: ['philippines'],
  [Timezones.ASIA_IRKUTSK]: ['russia', 'mongolia'],
  [Timezones.ASIA_TOKYO]: ['japan'],
  [Timezones.ASIA_SEOUL]: ['south korea', 'korea', 'north korea'],
  [Timezones.ASIA_VLADIVOSTOK]: ['russia'],

  // Australia & Pacific
  [Timezones.AUSTRALIA_PERTH]: ['australia', 'western australia'],
  [Timezones.AUSTRALIA_DARWIN]: ['australia', 'northern territory'],
  [Timezones.AUSTRALIA_ADELAIDE]: ['australia', 'south australia'],
  [Timezones.AUSTRALIA_BRISBANE]: ['australia', 'queensland', 'guam', 'papua new guinea'],
  [Timezones.AUSTRALIA_SYDNEY]: ['australia', 'new south wales', 'canberra'],
  [Timezones.AUSTRALIA_MELBOURNE]: ['australia', 'victoria'],
  [Timezones.PACIFIC_AUCKLAND]: ['new zealand', 'nz', 'wellington'],
  [Timezones.PACIFIC_TONGATAPU]: ['tonga', 'samoa'],
  [Timezones.PACIFIC_CHATHAM]: ['new zealand'],
});


export enum UserSettingsApplicationCommandResponseTypes {
  AUTOMATIC = 0,
  EPHEMERAL = 1,
}


export enum UserSettingsFallbacksMediaImageTypes {
  SEARCH_GOOGLE_IMAGES = 0,
  IMAGINE = 1,
  SEARCH_DUCK_DUCK_GO_IMAGES = 2,
}


export enum UserSettingsResponseDisplayTypes {
  DEFAULT = 0,
  NO_EMBED = 1,
  LEGACY = 2,
}

// how a post with more than one media shows (`.embed`, `.download`, auto-embed): up to ten at a time in one media
// gallery, or one per page. the same values on users and servers (and a server's auto-embeds), null falls back
export enum PostGalleryTypes {
  GALLERY = 0,
  PAGES = 1,
}

// `.embed`/`.download`'s `-view`, over the user's and server's `PostGalleryTypes`
export enum PostGalleryViews {
  GALLERY = 'gallery',
  PAGES = 'pages',
}

export const PostGalleryViewsToTypes: Readonly<Record<PostGalleryViews, PostGalleryTypes>> = Object.freeze({
  [PostGalleryViews.GALLERY]: PostGalleryTypes.GALLERY,
  [PostGalleryViews.PAGES]: PostGalleryTypes.PAGES,
});


// shared by the user and server settings, null falls back to the server's, then DuckDuckGo for web and Google for images
export enum UserSettingsSearchProviders {
  GOOGLE = 0,
  DUCK_DUCK_GO = 1,
  BING = 2,
  YANDEX = 3,
}

export const SearchProvidersText: Record<UserSettingsSearchProviders, string> = Object.freeze({
  [UserSettingsSearchProviders.GOOGLE]: 'Google',
  [UserSettingsSearchProviders.DUCK_DUCK_GO]: 'DuckDuckGo',
  [UserSettingsSearchProviders.BING]: 'Bing',
  [UserSettingsSearchProviders.YANDEX]: 'Yandex',
});

export const SEARCH_PROVIDER_IMAGES_DEFAULT = UserSettingsSearchProviders.GOOGLE;
export const SEARCH_PROVIDER_WEB_DEFAULT = UserSettingsSearchProviders.DUCK_DUCK_GO;


// same values as the user setting so the api can share validation
export enum GuildSettingsResponseDisplayTypes {
  DEFAULT = 0,
  NO_EMBED = 1,
  LEGACY = 2,
}


export enum UserSettingsUploadThresholdTypes {
  EXCEEDS_DISCORD_LIMIT = 0,
  ALWAYS = 1,
  NEVER = 2,
}


export enum UserSettingsUploadTypes {
  AUTOMATIC = 0,
  TEMPORARY = 1,
}


export enum UserFlags {
  NONE = 0,
  OWNER = 1 << 0,
  MODERATOR = 1 << 1,
  API_ACCESS = 1 << 2,
}


export enum UserPremiumTypes {
  NONE = 0,
  PREMIUM_FREE = 1,
  PREMIUM = 2,
  PREMIUM_PLUS = 3,
  PREMIUM_MAX = 4,
}


export enum YoutubeResultTypes {
  CHANNEL = 0,
  VIDEO = 1,
  MOVIE = 2,
  PLAYLIST = 3,
}



export const PERMISSIONS_ADMIN = Object.freeze([
  Permissions.ADMINISTRATOR,
  Permissions.BAN_MEMBERS,
  Permissions.CHANGE_NICKNAMES,
  Permissions.KICK_MEMBERS,
  Permissions.MANAGE_CHANNELS,
  Permissions.MANAGE_EMOJIS,
  Permissions.MANAGE_EVENTS,
  Permissions.MANAGE_GUILD,
  Permissions.MANAGE_MESSAGES,
  Permissions.MANAGE_ROLES,
  Permissions.MANAGE_THREADS,
  Permissions.MANAGE_WEBHOOKS,
  Permissions.MODERATE_MEMBERS,
  Permissions.VIEW_AUDIT_LOG,
  Permissions.VIEW_CREATOR_MONETIZATION_ANALYTICS,
  Permissions.VIEW_GUILD_ANALYTICS,
]);


export const PERMISSIONS_TEXT = Object.freeze([
  Permissions.ADD_REACTIONS,
  Permissions.ATTACH_FILES,
  Permissions.BYPASS_SLOWMODE,
  Permissions.CREATE_INSTANT_INVITE,
  Permissions.EMBED_LINKS,
  Permissions.MENTION_EVERYONE,
  Permissions.PIN_MESSAGES,
  Permissions.READ_MESSAGE_HISTORY,
  Permissions.SEND_MESSAGES,
  Permissions.SEND_MESSAGES_IN_THREADS,
  Permissions.SEND_POLLS,
  Permissions.SEND_TTS_MESSAGES,
  Permissions.SEND_VOICE_MESSAGES,
  Permissions.USE_APPLICATION_COMMANDS,
  Permissions.USE_EXTERNAL_APPS,
  Permissions.USE_EXTERNAL_EMOJIS,
  Permissions.USE_EXTERNAL_STICKERS,
  Permissions.USE_PRIVATE_THREADS,
  Permissions.USE_PUBLIC_THREADS,
  Permissions.VIEW_CHANNEL,
]);


export const PERMISSIONS_VOICE = Object.freeze([
  Permissions.CONNECT,
  Permissions.CREATE_INSTANT_INVITE,
  Permissions.DEAFEN_MEMBERS,
  Permissions.MOVE_MEMBERS,
  Permissions.MUTE_MEMBERS,
  Permissions.PRIORITY_SPEAKER,
  Permissions.REQUEST_TO_SPEAK,
  Permissions.SET_VOICE_CHANNEL_STATUS,
  Permissions.SPEAK,
  Permissions.STREAM,
  Permissions.USE_EMBEDDED_ACTIVITIES,
  Permissions.USE_EXTERNAL_SOUNDS,
  Permissions.USE_SOUNDBOARD,
  Permissions.USE_VAD,
  Permissions.VIEW_CHANNEL,
]);



export const PRESENCE_CLIENT_STATUS_KEYS = Object.freeze([
  DetritusKeys[DiscordKeys.DESKTOP],
  DetritusKeys[DiscordKeys.MOBILE],
  DetritusKeys[DiscordKeys.WEB],
]);



export const TRUSTED_URLS = Object.freeze([
  'cdn.discordapp.com',
  'images-ext-1.discordapp.net',
  'images-ext-2.discordapp.net',
  'media.discordapp.net',
  'cdn.nsb.gg',
  'nsb.gg',
]);



export enum NotSoHeaders {
  AUTHORIZATION = 'authorization',
  CHANNEL_ID = 'x-channel-id',
  COMMAND_ID = 'x-command-id',
  COMMUNITY_ID = 'x-community-id',
  // only sent for group dms
  COMMUNITY_OWNER_ID = 'x-community-owner-id',
  MESSAGE_TRIGGER_ID = 'x-message-trigger-id',
  PLATFORM = 'x-platform',
  TAG_ID = 'x-tag-id',
  USER_ID = 'x-user-id',
}



export const NotSoApiKeys = Object.freeze({
  ABOUT: 'about',
  ADDED: 'added',
  ADMIN_BYPASS: 'admin_bypass',
  ACTION: 'action',
  AUTO_EMBED: 'auto_embed',
  AUTO_EMBED_GALLERY: 'auto_embed_gallery',
  AUTO_EMBED_MEMBERS: 'auto_embed_members',
  AUTO_EMBED_SCREENSHOT: 'auto_embed_screenshot',
  AUTO_EMBED_TEXT: 'auto_embed_text',
  AVATAR: 'avatar',
  AVATAR_URL: 'avatar_url',
  BAN_CLEAN: 'ban_clean',
  BLOCKED: 'blocked',
  BLOCKED_REASON: 'blocked_reason',
  BLOCKED_UNTIL: 'blocked_until',
  BOT: 'bot',
  BRAND: 'brand',
  CATEGORY: 'category',
  CHANNEL: 'channel',
  CHANNEL_ID: 'channel_id',
  COLOR: 'color',
  COMMAND: 'command',
  COMMUNITY_ID: 'community_id',
  CREATED: 'created',
  CREATED_AT: 'created_at',
  CURRENCY: 'currency',
  CUSTOM_NAME: 'custom_name',
  DESCRIPTION: 'description',
  DISABLED_EVENTS: 'disabled_events',
  DISABLED_LOGGER_EVENTS: 'disabled_logger_events',
  DISCORD: 'discord',
  DISCORD_GUILD_ID: 'discord_guild_id',
  DISCORD_ID: 'discord_id',
  DISCRIMINATOR: 'discriminator',
  DISPLAY_NAME: 'display_name',
  DM_CHANNEL_ID: 'dm_channel_id',
  DURATION: 'duration',
  EXTENSION: 'extension',
  FALLBACKS: 'fallbacks',
  FEATURES: 'features',
  FILE: 'file',
  FLAGS: 'flags',
  FOOTER: 'footer',
  GLOBAL_NAME: 'global_name',
  GUILD_ID: 'guild_id',
  HEADER: 'header',
  HEIGHT: 'height',
  ICON: 'icon',
  ICON_URL: 'icon_url',
  ID: 'id',
  IGNORED_IDS: 'ignored_ids',
  IMAGE: 'image',
  IN_STOCK: 'in_stock',
  INGREDIENTS: 'ingredients',
  IS_RAW_IMAGE: 'is_raw_image',
  KIND: 'kind',
  LICENSABLE: 'licensable',
  LIKES: 'likes',
  LOCALE: 'locale',
  LOGGER_FLAGS: 'logger_flags',
  LOGGER_TYPE: 'logger_type',
  LOGGERS: 'loggers',
  MEDIA_FONT: 'media_font',
  MEDIA_IMAGE: 'media_image',
  METADATA: 'metadata',
  ML_DIFFUSION_MODEL: 'ml_diffusion_model',
  ML_LLM_MODEL: 'ml_llm_model',
  ML_LLM_PERSONALITY: 'ml_llm_personality',
  MODERATION_DM_DISABLED: 'moderation_dm_disabled',
  MUSIC: 'music',
  MUSIC_DJ_ROLE_ID: 'music_dj_role_id',
  NAME: 'name',
  POST_GALLERY: 'post_gallery',
  PREFIX: 'prefix',
  PREFIX_COMMAND_PERMISSIONS: 'prefix_command_permissions',
  PREFIXES: 'prefixes',
  PREMIUM_BADGE_HIDDEN: 'premium_badge_hidden',
  PREMIUM_TYPE: 'premium_type',
  PRICE: 'price',
  PRIMARY_PLATFORM: 'primary_platform',
  PRODUCT: 'product',
  PROXY_URL: 'proxy_url',
  RECIPE: 'recipe',
  RESPONSE_DISPLAY: 'response_display',
  RULES: 'rules',
  RULES_ADMIN_BYPASS: 'rules_admin_bypass',
  SEARCH_PROVIDER_IMAGES: 'search_provider_images',
  SEARCH_PROVIDER_WEB: 'search_provider_web',
  SERVINGS: 'servings',
  SETTINGS: 'settings',
  STARS: 'stars',
  STARS_AMOUNT: 'stars_amount',
  TARGET_ID: 'target_id',
  TARGET_TYPE: 'target_type',
  TEXT: 'text',
  TIMEZONE: 'timezone',
  THUMBNAIL: 'thumbnail',
  TITLE: 'title',
  TRUSTED: 'trusted',
  TYPE: 'type',
  UPLOAD_THRESHOLD: 'upload_threshold',
  UPLOADED_AT: 'uploaded_at',
  URL: 'url',
  USER_ID: 'user_id',
  USERNAME: 'username',
  VALUE: 'value',
  VANITY: 'vanity',
  VIDEO: 'video',
  VIEWS: 'views',
  WARNINGS_ACTIONS: 'warnings_actions',
  WARNINGS_AUTO: 'warnings_auto',
  WARNINGS_AUTO_EXEMPT: 'warnings_auto_exempt',
  WARNINGS_EXPIRE: 'warnings_expire',
  WARNINGS_PENDING: 'warnings_pending',
  WARNINGS_WINDOW: 'warnings_window',
  WEBHOOK_ID: 'webhook_id',
  WEBHOOK_TOKEN: 'webhook_token',
  WIDTH: 'width',
});

export const NotSoBotKeys = Object.freeze({
  [NotSoApiKeys.ABOUT]: 'about',
  [NotSoApiKeys.ADDED]: 'added',
  [NotSoApiKeys.ADMIN_BYPASS]: 'adminBypass',
  [NotSoApiKeys.ACTION]: 'action',
  [NotSoApiKeys.AUTO_EMBED]: 'autoEmbed',
  [NotSoApiKeys.AUTO_EMBED_GALLERY]: 'autoEmbedGallery',
  [NotSoApiKeys.AUTO_EMBED_MEMBERS]: 'autoEmbedMembers',
  [NotSoApiKeys.AUTO_EMBED_SCREENSHOT]: 'autoEmbedScreenshot',
  [NotSoApiKeys.AUTO_EMBED_TEXT]: 'autoEmbedText',
  [NotSoApiKeys.AVATAR]: 'avatar',
  [NotSoApiKeys.AVATAR_URL]: 'avatarUrl',
  [NotSoApiKeys.BLOCKED]: 'blocked',
  [NotSoApiKeys.BLOCKED_REASON]: 'blockedReason',
  [NotSoApiKeys.BLOCKED_UNTIL]: 'blockedUntil',
  [NotSoApiKeys.BOT]: 'bot',
  [NotSoApiKeys.BRAND]: 'brand',
  [NotSoApiKeys.CATEGORY]: 'category',
  [NotSoApiKeys.CHANNEL]: 'channel',
  [NotSoApiKeys.CHANNEL_ID]: 'channelId',
  [NotSoApiKeys.COLOR]: 'color',
  [NotSoApiKeys.COMMAND]: 'command',
  [NotSoApiKeys.COMMUNITY_ID]: 'communityId',
  [NotSoApiKeys.CREATED]: 'created',
  [NotSoApiKeys.CREATED_AT]: 'createdAt',
  [NotSoApiKeys.CURRENCY]: 'currency',
  [NotSoApiKeys.CUSTOM_NAME]: 'customName',
  [NotSoApiKeys.DESCRIPTION]: 'description',
  [NotSoApiKeys.DISABLED_EVENTS]: 'disabledEvents',
  [NotSoApiKeys.DISABLED_LOGGER_EVENTS]: 'disabledLoggerEvents',
  [NotSoApiKeys.DISCORD]: 'discord',
  [NotSoApiKeys.DISCORD_GUILD_ID]: 'discordGuildId',
  [NotSoApiKeys.DISCORD_ID]: 'discordId',
  [NotSoApiKeys.DISCRIMINATOR]: 'discriminator',
  [NotSoApiKeys.DISPLAY_NAME]: 'displayName',
  [NotSoApiKeys.DM_CHANNEL_ID]: 'dmChannelId',
  [NotSoApiKeys.DURATION]: 'duration',
  [NotSoApiKeys.EXTENSION]: 'extension',
  [NotSoApiKeys.FALLBACKS]: 'fallbacks',
  [NotSoApiKeys.FEATURES]: 'features',
  [NotSoApiKeys.FILE]: 'file',
  [NotSoApiKeys.FLAGS]: 'flags',
  [NotSoApiKeys.FOOTER]: 'footer',
  [NotSoApiKeys.GLOBAL_NAME]: 'globalName',
  [NotSoApiKeys.GUILD_ID]: 'guildId',
  [NotSoApiKeys.HEADER]: 'header',
  [NotSoApiKeys.HEIGHT]: 'height',
  [NotSoApiKeys.ICON]: 'icon',
  [NotSoApiKeys.ICON_URL]: 'iconUrl',
  [NotSoApiKeys.ID]: 'id',
  [NotSoApiKeys.IGNORED_IDS]: 'ignoredIds',
  [NotSoApiKeys.IMAGE]: 'image',
  [NotSoApiKeys.IN_STOCK]: 'inStock',
  [NotSoApiKeys.INGREDIENTS]: 'ingredients',
  [NotSoApiKeys.IS_RAW_IMAGE]: 'isRawImage',
  [NotSoApiKeys.KIND]: 'kind',
  [NotSoApiKeys.LICENSABLE]: 'licensable',
  [NotSoApiKeys.LIKES]: 'likes',
  [NotSoApiKeys.LOCALE]: 'locale',
  [NotSoApiKeys.LOGGER_FLAGS]: 'loggerFlags',
  [NotSoApiKeys.LOGGER_TYPE]: 'loggerType',
  [NotSoApiKeys.LOGGERS]: 'loggers',
  [NotSoApiKeys.MEDIA_FONT]: 'mediaFont',
  [NotSoApiKeys.MEDIA_IMAGE]: 'mediaImage',
  [NotSoApiKeys.METADATA]: 'metadata',
  [NotSoApiKeys.ML_DIFFUSION_MODEL]: 'mlDiffusionModel',
  [NotSoApiKeys.ML_LLM_MODEL]: 'mlLLMModel',
  [NotSoApiKeys.ML_LLM_PERSONALITY]: 'mlLLMPersonality',
  [NotSoApiKeys.MODERATION_DM_DISABLED]: 'moderationDmDisabled',
  [NotSoApiKeys.MUSIC]: 'music',
  [NotSoApiKeys.MUSIC_DJ_ROLE_ID]: 'musicDjRoleId',
  [NotSoApiKeys.NAME]: 'name',
  [NotSoApiKeys.POST_GALLERY]: 'postGallery',
  [NotSoApiKeys.PREFIX]: 'prefix',
  [NotSoApiKeys.PREFIX_COMMAND_PERMISSIONS]: 'prefixCommandPermissions',
  [NotSoApiKeys.PREFIXES]: 'prefixes',
  [NotSoApiKeys.PREMIUM_BADGE_HIDDEN]: 'premiumBadgeHidden',
  [NotSoApiKeys.PREMIUM_TYPE]: 'premiumType',
  [NotSoApiKeys.PRICE]: 'price',
  [NotSoApiKeys.PRIMARY_PLATFORM]: 'primaryPlatform',
  [NotSoApiKeys.PRODUCT]: 'product',
  [NotSoApiKeys.PROXY_URL]: 'proxyUrl',
  [NotSoApiKeys.RECIPE]: 'recipe',
  [NotSoApiKeys.RESPONSE_DISPLAY]: 'responseDisplay',
  // must match the GuildSettings `rules` getter for differences()/toJSON()
  [NotSoApiKeys.RULES]: 'rules',
  [NotSoApiKeys.RULES_ADMIN_BYPASS]: 'rulesAdminBypass',
  [NotSoApiKeys.SEARCH_PROVIDER_IMAGES]: 'searchProviderImages',
  [NotSoApiKeys.SEARCH_PROVIDER_WEB]: 'searchProviderWeb',
  [NotSoApiKeys.SERVINGS]: 'servings',
  [NotSoApiKeys.SETTINGS]: 'settings',
  [NotSoApiKeys.STARS]: 'stars',
  [NotSoApiKeys.STARS_AMOUNT]: 'starsAmount',
  [NotSoApiKeys.TARGET_ID]: 'targetId',
  [NotSoApiKeys.TARGET_TYPE]: 'targetType',
  [NotSoApiKeys.TEXT]: 'text',
  [NotSoApiKeys.TIMEZONE]: 'timezone',
  [NotSoApiKeys.THUMBNAIL]: 'thumbnail',
  [NotSoApiKeys.TITLE]: 'title',
  [NotSoApiKeys.TRUSTED]: 'trusted',
  [NotSoApiKeys.TYPE]: 'type',
  [NotSoApiKeys.UPLOAD_THRESHOLD]: 'uploadThreshold',
  [NotSoApiKeys.UPLOADED_AT]: 'uploadedAt',
  [NotSoApiKeys.URL]: 'url',
  [NotSoApiKeys.USER_ID]: 'userId',
  [NotSoApiKeys.USERNAME]: 'username',
  [NotSoApiKeys.VALUE]: 'value',
  [NotSoApiKeys.VANITY]: 'vanity',
  [NotSoApiKeys.VIDEO]: 'video',
  [NotSoApiKeys.VIEWS]: 'views',
  [NotSoApiKeys.WARNINGS_EXPIRE]: 'warningsExpire',
  [NotSoApiKeys.WARNINGS_WINDOW]: 'warningsWindow',
  [NotSoApiKeys.WEBHOOK_ID]: 'webhookId',
  [NotSoApiKeys.WEBHOOK_TOKEN]: 'webhookToken',
  [NotSoApiKeys.WIDTH]: 'width'
});



export const ChannelTypesText: Record<ChannelTypes, string> = Object.freeze({
  [ChannelTypes.BASE]: 'Base Channel',
  [ChannelTypes.GUILD_TEXT]: 'Guild Text',
  [ChannelTypes.DM]: 'Direct Message',
  [ChannelTypes.GUILD_VOICE]: 'Guild Voice',
  [ChannelTypes.GROUP_DM]: 'Direct Message Group',
  [ChannelTypes.GUILD_CATEGORY]: 'Guild Category',
  [ChannelTypes.GUILD_NEWS]: 'Guild News',
  [ChannelTypes.GUILD_STORE]: 'Guild Store',

  [ChannelTypes.GUILD_NEWS_THREAD]: 'Guild News Thread',
  [ChannelTypes.GUILD_PUBLIC_THREAD]: 'Guild Public Thread',
  [ChannelTypes.GUILD_PRIVATE_THREAD]: 'Guild Private Thread',
  [ChannelTypes.GUILD_STAGE_VOICE]: 'Guild Stage Voice',
  [ChannelTypes.GUILD_DIRECTORY]: 'Guild Directory',
  [ChannelTypes.GUILD_FORUM]: 'Guild Forum',
  [ChannelTypes.GUILD_MEDIA]: 'Guild Media',
  [ChannelTypes.LOBBY]: 'Lobby',
  [ChannelTypes.DM_SDK]: 'Direct Message SDK',
  [ChannelTypes.GUILD_MEDIA_THREAD]: 'Guild Media Thread',
  [ChannelTypes.GUILD_SPACE]: 'Guild Space',
  [ChannelTypes.GUILD_APP]: 'Guild App',
});

// server channels with a normal text chat: an App Channel (Discord's preview, type 21) shows its app with a chat beside
// it, so loggers, rules, prune, pins, wordclouds, command usage and auto-warn rules take one like a text channel. spread
// in where a list had GUILD_TEXT, the decoy is the one place that leaves App Channels out
export const GUILD_TEXT_CHANNEL_TYPES: ReadonlyArray<ChannelTypes> = Object.freeze([
  ChannelTypes.GUILD_TEXT,
  ChannelTypes.GUILD_APP,
]);

// a slash option's `channel_types` is checked by discord when the commands are uploaded, and nobody's confirmed it takes
// App Channels (21) while they're a preview: one refused would fail the whole group's upload. so the pickers leave them out
// until a test upload says otherwise (flip this), a command still works when it's run inside one
export const SLASH_OPTIONS_TAKE_APP_CHANNELS = false;

export function slashChannelTypes(types: ReadonlyArray<ChannelTypes>): Array<ChannelTypes> {
  return (SLASH_OPTIONS_TAKE_APP_CHANNELS) ? [...types] : types.filter((type) => type !== ChannelTypes.GUILD_APP);
}



export const DiscordUserFlagsText: Record<DiscordUserFlags, string> = Object.freeze({
  [DiscordUserFlags.STAFF]: 'Discord Staff',
  [DiscordUserFlags.PARTNER]: 'Discord Partner',
  [DiscordUserFlags.HYPESQUAD]: 'HypeSquad Events',
  [DiscordUserFlags.BUG_HUNTER_LEVEL_1]: 'Discord Bug Hunter',
  [DiscordUserFlags.MFA_SMS]: 'MFA SMS?',
  [DiscordUserFlags.PREMIUM_PROMO_DISMISSED]: 'Nitro Promotion Dismissed',
  [DiscordUserFlags.HYPESQUAD_ONLINE_HOUSE_1]: 'HypeSquad Bravery',
  [DiscordUserFlags.HYPESQUAD_ONLINE_HOUSE_2]: 'HypeSquad Brilliance',
  [DiscordUserFlags.HYPESQUAD_ONLINE_HOUSE_3]: 'HypeSquad Balance',
  [DiscordUserFlags.PREMIUM_EARLY_SUPPORTER]: 'Early Nitro Supporter',
  [DiscordUserFlags.TEAM_USER]: 'Team Owner Bot',
  [DiscordUserFlags.SYSTEM]: 'System User',
  [DiscordUserFlags.HAS_UNREAD_URGENT_MESSAGES]: 'Unread Urgent Message',
  [DiscordUserFlags.BUG_HUNTER_LEVEL_2]: 'Discord Bug Hunter 2',
  [DiscordUserFlags.VERIFIED_BOT]: 'Verified Bot',
  [DiscordUserFlags.VERIFIED_DEVELOPER]: 'Verified Bot Developer',
  [DiscordUserFlags.DISCORD_CERTIFIED_MODERATOR]: 'Discord Certified Moderator',
  [DiscordUserFlags.BOT_HTTP_INTERACTIONS]: 'Bot HTTP Interactions',
  [DiscordUserFlags.SPAMMER]: 'Spammer',
  [DiscordUserFlags.DISABLE_PREMIUM]: 'Nitro Disabled',
  [DiscordUserFlags.ACTIVE_DEVELOPER]: 'Active Developer',
  [DiscordUserFlags.PROVISIONAL_ACCOUNT]: 'Provisional Account',
  [DiscordUserFlags.QUARANTINED]: 'Quarantined',
  [DiscordUserFlags.COLLABORATOR]: 'Collaborator',
  [DiscordUserFlags.RESTRICTED_COLLABORATOR]: 'Restricted Collaborator',
});



export const E621RatingText: Record<E621Rating, string> = Object.freeze({
  [E621Rating.EXPLICIT]: 'Explicit',
  [E621Rating.QUESTIONABLE]: 'Questionable',
  [E621Rating.SAFE]: 'Safe',
});



export const LanguageCodesText: Record<LanguageCodes, string> = Object.freeze({
  [LanguageCodes.MULTIPLE_LANGUAGES]: 'Multiple Languages',
  [LanguageCodes.PORTUGUESE_PORTUGAL_OTHER]: 'Portuguese, Portugal',
  [LanguageCodes.UNDEFINED]: 'Undetermined Language',
});



export const GuildExplicitContentFilterTypeTexts: Record<number, string> = Object.freeze({
  [GuildExplicitContentFilterTypes.DISABLED]: 'Disabled',
  [GuildExplicitContentFilterTypes.MEMBERS_WITHOUT_ROLES]: 'No Roles',
  [GuildExplicitContentFilterTypes.ALL_MEMBERS]: 'Everyone',
});



export const PermissionsText = Object.freeze({
  [String(Permissions.ADD_REACTIONS)]: 'Add Reactions',
  [String(Permissions.ADMINISTRATOR)]: 'Administrator',
  [String(Permissions.ATTACH_FILES)]: 'Attach Files',
  [String(Permissions.BAN_MEMBERS)]: 'Ban Members',
  [String(Permissions.BYPASS_SLOWMODE)]: 'Bypass Slowmode',
  [String(Permissions.CHANGE_NICKNAME)]: 'Change Nickname',
  [String(Permissions.CHANGE_NICKNAMES)]: 'Change Nicknames',
  [String(Permissions.CONNECT)]: 'Connect',
  [String(Permissions.CREATE_EVENTS)]: 'Create Events',
  [String(Permissions.CREATE_GUILD_EXPRESSIONS)]: 'Create Expressions',
  [String(Permissions.CREATE_INSTANT_INVITE)]: 'Create Instant Invite',
  [String(Permissions.DEAFEN_MEMBERS)]: 'Deafen Members',
  [String(Permissions.EMBED_LINKS)]: 'Embed Links',
  [String(Permissions.KICK_MEMBERS)]: 'Kick Members',
  [String(Permissions.MANAGE_CHANNELS)]: 'Manage Channels',
  [String(Permissions.MANAGE_EMOJIS)]: 'Manage Emojis',
  [String(Permissions.MANAGE_EVENTS)]: 'Manage Events',
  [String(Permissions.MANAGE_GUILD)]: 'Manage Guild',
  [String(Permissions.MANAGE_MESSAGES)]: 'Manage Messages',
  [String(Permissions.MANAGE_ROLES)]: 'Manage Roles',
  [String(Permissions.MANAGE_THREADS)]: 'Manage Threads',
  [String(Permissions.MANAGE_WEBHOOKS)]: 'Manage Webhooks',
  [String(Permissions.MENTION_EVERYONE)]: 'Mention Everyone',
  [String(Permissions.MODERATE_MEMBERS)]: 'Timeout Members',
  [String(Permissions.MOVE_MEMBERS)]: 'Move Members',
  [String(Permissions.MUTE_MEMBERS)]: 'Mute Members',
  [String(Permissions.NONE)]: 'None',
  [String(Permissions.PIN_MESSAGES)]: 'Pin Messages',
  [String(Permissions.PRIORITY_SPEAKER)]: 'Priority Speaker',
  [String(Permissions.READ_MESSAGE_HISTORY)]: 'Read Message History',
  [String(Permissions.REQUEST_TO_SPEAK)]: 'Request To Speak',
  [String(Permissions.SEND_MESSAGES)]: 'Send Messages',
  [String(Permissions.SEND_MESSAGES_IN_THREADS)]: 'Send Messages In Threads',
  [String(Permissions.SEND_POLLS)]: 'Create Polls',
  [String(Permissions.SEND_TTS_MESSAGES)]: 'Text-To-Speech',
  [String(Permissions.SEND_VOICE_MESSAGES)]: 'Send Voice Messages',
  [String(Permissions.SET_VOICE_CHANNEL_STATUS)]: 'Set Voice Channel Status',
  [String(Permissions.SPEAK)]: 'Speak',
  [String(Permissions.STREAM)]: 'Go Live',
  [String(Permissions.USE_APPLICATION_COMMANDS)]: 'Use Application Commands',
  [String(Permissions.USE_EMBEDDED_ACTIVITIES)]: 'Use Activities',
  [String(Permissions.USE_EXTERNAL_APPS)]: 'Use External Apps',
  [String(Permissions.USE_EXTERNAL_EMOJIS)]: 'Use External Emojis',
  [String(Permissions.USE_EXTERNAL_SOUNDS)]: 'Use External Sounds',
  [String(Permissions.USE_EXTERNAL_STICKERS)]: 'Use External Stickers',
  [String(Permissions.USE_PRIVATE_THREADS)]: 'Use Private Threads',
  [String(Permissions.USE_PUBLIC_THREADS)]: 'Use Public Threads',
  [String(Permissions.USE_SOUNDBOARD)]: 'Use Soundboard',
  [String(Permissions.USE_VAD)]: 'Voice Auto Detect',
  [String(Permissions.VIEW_AUDIT_LOG)]: 'View Audit Logs',
  [String(Permissions.VIEW_CHANNEL)]: 'View Channel',
  [String(Permissions.VIEW_CREATOR_MONETIZATION_ANALYTICS)]: 'View Creator Monetization Analytics',
  [String(Permissions.VIEW_GUILD_ANALYTICS)]: 'View Guild Analytics',
});



export const PresenceStatusColors: Record<string, number> = Object.freeze({
  [Statuses.ONLINE]: 4437377,
  [Statuses.DND]: 15746887,
  [Statuses.IDLE]: 16426522,
  [Statuses.OFFLINE]: 7634829,
});


export const PresenceStatusTexts: Record<string, string> = Object.freeze({
  [Statuses.ONLINE]: 'Online',
  [Statuses.DND]: 'Do Not Disturb',
  [Statuses.IDLE]: 'Idle',
  [Statuses.OFFLINE]: 'Offline',
});


export enum TTSVoices {
  CLONED = 'CLONED',
  FLITE_US_FEMALE_STEPHANIE = 'FLITE_US_FEMALE_STEPHANIE',
  FLITE_US_MALE_ALAN = 'FLITE_US_MALE_ALAN',
  FLITE_US_MALE_KAL = 'FLITE_US_MALE_KAL',
  FLITE_US_MALE_RICH = 'FLITE_US_MALE_RICH',
  KLATTSCH = 'KLATTSCH',
  PHONEME_MORSHU = 'PHONEME_MORSHU',
  SAM_C64 = 'SAM_C64',
  SAM_ELF = 'SAM_ELF',
  SAM_EXTRA_TERRESTRIAL = 'SAM_EXTRA_TERRESTRIAL',
  SAM_LITTLE_OLD_LADY = 'SAM_LITTLE_OLD_LADY',
  SAM_LITTLE_ROBOT = 'SAM_LITTLE_ROBOT',
  SAM_STUFFY_GUY = 'SAM_STUFFY_GUY',
  SAPI_ATT_EN_MALE_MOONMAN = 'SAPI_ATT_EN_MALE_MOONMAN',
  SAPI_DECTALK_DE_FEMALE_BETTY = 'SAPI_DECTALK_DE_FEMALE_BETTY',
  SAPI_DECTALK_DE_FEMALE_RITA = 'SAPI_DECTALK_DE_FEMALE_RITA',
  SAPI_DECTALK_DE_FEMALE_URSULA = 'SAPI_DECTALK_DE_FEMALE_URSULA',
  SAPI_DECTALK_DE_FEMALE_WENDY = 'SAPI_DECTALK_DE_FEMALE_WENDY',
  SAPI_DECTALK_DE_MALE_DENNIS = 'SAPI_DECTALK_DE_MALE_DENNIS',
  SAPI_DECTALK_DE_MALE_FRANK = 'SAPI_DECTALK_DE_MALE_FRANK',
  SAPI_DECTALK_DE_MALE_HARRY = 'SAPI_DECTALK_DE_MALE_HARRY',
  SAPI_DECTALK_DE_MALE_KIT = 'SAPI_DECTALK_DE_MALE_KIT',
  SAPI_DECTALK_DE_MALE_PAUL = 'SAPI_DECTALK_DE_MALE_PAUL',
  SAPI_DECTALK_EN_FEMALE_BETTY = 'SAPI_DECTALK_EN_FEMALE_BETTY',
  SAPI_DECTALK_EN_FEMALE_RITA = 'SAPI_DECTALK_EN_FEMALE_RITA',
  SAPI_DECTALK_EN_FEMALE_URSULA = 'SAPI_DECTALK_EN_FEMALE_URSULA',
  SAPI_DECTALK_EN_FEMALE_WENDY = 'SAPI_DECTALK_EN_FEMALE_WENDY',
  SAPI_DECTALK_EN_MALE_DENNIS = 'SAPI_DECTALK_EN_MALE_DENNIS',
  SAPI_DECTALK_EN_MALE_FRANK = 'SAPI_DECTALK_EN_MALE_FRANK',
  SAPI_DECTALK_EN_MALE_HARRY = 'SAPI_DECTALK_EN_MALE_HARRY',
  SAPI_DECTALK_EN_MALE_KIT = 'SAPI_DECTALK_EN_MALE_KIT',
  SAPI_DECTALK_EN_MALE_MOONBASE_ALPHA = 'SAPI_DECTALK_EN_MALE_MOONBASE_ALPHA',
  SAPI_DECTALK_EN_UK_FEMALE_BETTY = 'SAPI_DECTALK_EN_UK_FEMALE_BETTY',
  SAPI_DECTALK_EN_UK_FEMALE_RITA = 'SAPI_DECTALK_EN_UK_FEMALE_RITA',
  SAPI_DECTALK_EN_UK_FEMALE_URSULA = 'SAPI_DECTALK_EN_UK_FEMALE_URSULA',
  SAPI_DECTALK_EN_UK_FEMALE_WENDY = 'SAPI_DECTALK_EN_UK_FEMALE_WENDY',
  SAPI_DECTALK_EN_UK_MALE_DENNIS = 'SAPI_DECTALK_EN_UK_MALE_DENNIS',
  SAPI_DECTALK_EN_UK_MALE_FRANK = 'SAPI_DECTALK_EN_UK_MALE_FRANK',
  SAPI_DECTALK_EN_UK_MALE_HARRY = 'SAPI_DECTALK_EN_UK_MALE_HARRY',
  SAPI_DECTALK_EN_UK_MALE_KIT = 'SAPI_DECTALK_EN_UK_MALE_KIT',
  SAPI_DECTALK_EN_UK_MALE_PAUL = 'SAPI_DECTALK_EN_UK_MALE_PAUL',
  SAPI_DECTALK_ES_FEMALE_BETTY = 'SAPI_DECTALK_ES_FEMALE_BETTY',
  SAPI_DECTALK_ES_FEMALE_RITA = 'SAPI_DECTALK_ES_FEMALE_RITA',
  SAPI_DECTALK_ES_FEMALE_URSULA = 'SAPI_DECTALK_ES_FEMALE_URSULA',
  SAPI_DECTALK_ES_FEMALE_WENDY = 'SAPI_DECTALK_ES_FEMALE_WENDY',
  SAPI_DECTALK_ES_LA_FEMALE_BETTY = 'SAPI_DECTALK_ES_LA_FEMALE_BETTY',
  SAPI_DECTALK_ES_LA_FEMALE_RITA = 'SAPI_DECTALK_ES_LA_FEMALE_RITA',
  SAPI_DECTALK_ES_LA_FEMALE_URSULA = 'SAPI_DECTALK_ES_LA_FEMALE_URSULA',
  SAPI_DECTALK_ES_LA_FEMALE_WENDY = 'SAPI_DECTALK_ES_LA_FEMALE_WENDY',
  SAPI_DECTALK_ES_LA_MALE_DENNIS = 'SAPI_DECTALK_ES_LA_MALE_DENNIS',
  SAPI_DECTALK_ES_LA_MALE_FRANK = 'SAPI_DECTALK_ES_LA_MALE_FRANK',
  SAPI_DECTALK_ES_LA_MALE_HARRY = 'SAPI_DECTALK_ES_LA_MALE_HARRY',
  SAPI_DECTALK_ES_LA_MALE_KIT = 'SAPI_DECTALK_ES_LA_MALE_KIT',
  SAPI_DECTALK_ES_LA_MALE_PAUL = 'SAPI_DECTALK_ES_LA_MALE_PAUL',
  SAPI_DECTALK_ES_MALE_DENNIS = 'SAPI_DECTALK_ES_MALE_DENNIS',
  SAPI_DECTALK_ES_MALE_FRANK = 'SAPI_DECTALK_ES_MALE_FRANK',
  SAPI_DECTALK_ES_MALE_HARRY = 'SAPI_DECTALK_ES_MALE_HARRY',
  SAPI_DECTALK_ES_MALE_KIT = 'SAPI_DECTALK_ES_MALE_KIT',
  SAPI_DECTALK_ES_MALE_PAUL = 'SAPI_DECTALK_ES_MALE_PAUL',
  SAPI_MICROSOFT_EN_FEMALE_MARY = 'SAPI_MICROSOFT_EN_FEMALE_MARY',
  SAPI_MICROSOFT_EN_MALE_MIKE = 'SAPI_MICROSOFT_EN_MALE_MIKE',
  SAPI_MICROSOFT_EN_MALE_SAM = 'SAPI_MICROSOFT_EN_MALE_SAM',
  SAPI_SCANSOFT_EN_MALE_MLG_DANIEL = 'SAPI_SCANSOFT_EN_MALE_MLG_DANIEL',
  TIKTOK_BR_FEMALE_01 = 'TIKTOK_BR_FEMALE_01',
  TIKTOK_BR_FEMALE_02 = 'TIKTOK_BR_FEMALE_02',
  TIKTOK_BR_FEMALE_03 = 'TIKTOK_BR_FEMALE_03',
  TIKTOK_BR_MALE_01 = 'TIKTOK_BR_MALE_01',
  TIKTOK_DE_FEMALE_01 = 'TIKTOK_DE_FEMALE_01',
  TIKTOK_DE_MALE_01 = 'TIKTOK_DE_MALE_01',
  TIKTOK_EN_AU_FEMALE = 'TIKTOK_EN_AU_FEMALE',
  TIKTOK_EN_AU_MALE = 'TIKTOK_EN_AU_MALE',
  TIKTOK_EN_CELEBRITY_MALE_ASHMAGIC = 'TIKTOK_EN_CELEBRITY_MALE_ASHMAGIC',
  TIKTOK_EN_CELEBRITY_MALE_JOMBOY = 'TIKTOK_EN_CELEBRITY_MALE_JOMBOY',
  TIKTOK_EN_CELEBRITY_MALE_OLANTEKKERS = 'TIKTOK_EN_CELEBRITY_MALE_OLANTEKKERS',
  TIKTOK_EN_FEMALE_BETTY = 'TIKTOK_EN_FEMALE_BETTY',
  TIKTOK_EN_FEMALE_EMOTIONAL = 'TIKTOK_EN_FEMALE_EMOTIONAL',
  TIKTOK_EN_FEMALE_GRANDMA = 'TIKTOK_EN_FEMALE_GRANDMA',
  TIKTOK_EN_FEMALE_MAKEUP = 'TIKTOK_EN_FEMALE_MAKEUP',
  TIKTOK_EN_FEMALE_PANSINO = 'TIKTOK_EN_FEMALE_PANSINO',
  TIKTOK_EN_FEMALE_RICHGIRL = 'TIKTOK_EN_FEMALE_RICHGIRL',
  TIKTOK_EN_FEMALE_SAMC = 'TIKTOK_EN_FEMALE_SAMC',
  TIKTOK_EN_FEMALE_SHENNA = 'TIKTOK_EN_FEMALE_SHENNA',
  TIKTOK_EN_MALE_CODY = 'TIKTOK_EN_MALE_CODY',
  TIKTOK_EN_MALE_CUPID = 'TIKTOK_EN_MALE_CUPID',
  TIKTOK_EN_MALE_FUNNY = 'TIKTOK_EN_MALE_FUNNY',
  TIKTOK_EN_MALE_GRINCH = 'TIKTOK_EN_MALE_GRINCH',
  TIKTOK_EN_MALE_NARRATION = 'TIKTOK_EN_MALE_NARRATION',
  TIKTOK_EN_MALE_SANTA_EFFECT = 'TIKTOK_EN_MALE_SANTA_EFFECT',
  TIKTOK_EN_MALE_SANTA_NARRATION = 'TIKTOK_EN_MALE_SANTA_NARRATION',
  TIKTOK_EN_MALE_TREVOR = 'TIKTOK_EN_MALE_TREVOR',
  TIKTOK_EN_MALE_WIZARD = 'TIKTOK_EN_MALE_WIZARD',
  TIKTOK_EN_SING_FEMALE_ALTO = 'TIKTOK_EN_SING_FEMALE_ALTO',
  TIKTOK_EN_SING_FEMALE_GLORIOUS = 'TIKTOK_EN_SING_FEMALE_GLORIOUS',
  TIKTOK_EN_SING_FEMALE_HALLOWEEN = 'TIKTOK_EN_SING_FEMALE_HALLOWEEN',
  TIKTOK_EN_SING_FEMALE_NEW_YEAR = 'TIKTOK_EN_SING_FEMALE_NEW_YEAR',
  TIKTOK_EN_SING_FEMALE_WARMY_BREEZE = 'TIKTOK_EN_SING_FEMALE_WARMY_BREEZE',
  TIKTOK_EN_SING_FEMALE_WONDERFUL_WORLD = 'TIKTOK_EN_SING_FEMALE_WONDERFUL_WORLD',
  TIKTOK_EN_SING_MALE_CHIPMUNK = 'TIKTOK_EN_SING_MALE_CHIPMUNK',
  TIKTOK_EN_SING_MALE_CHRISTMAS = 'TIKTOK_EN_SING_MALE_CHRISTMAS',
  TIKTOK_EN_SING_MALE_DEEP_JINGLE = 'TIKTOK_EN_SING_MALE_DEEP_JINGLE',
  TIKTOK_EN_SING_MALE_IT_GOES_UP = 'TIKTOK_EN_SING_MALE_IT_GOES_UP',
  TIKTOK_EN_SING_MALE_SUNSHINE_SOON = 'TIKTOK_EN_SING_MALE_SUNSHINE_SOON',
  TIKTOK_EN_SING_MALE_TENOR = 'TIKTOK_EN_SING_MALE_TENOR',
  TIKTOK_EN_SING_MALE_THANKSGIVING = 'TIKTOK_EN_SING_MALE_THANKSGIVING',
  TIKTOK_EN_UK_MALE_01 = 'TIKTOK_EN_UK_MALE_01',
  TIKTOK_EN_UK_MALE_02 = 'TIKTOK_EN_UK_MALE_02',
  TIKTOK_EN_UK_MALE_BUTLER = 'TIKTOK_EN_UK_MALE_BUTLER',
  TIKTOK_EN_UK_MALE_NEIGHBOR = 'TIKTOK_EN_UK_MALE_NEIGHBOR',
  TIKTOK_EN_US_DISNEY_C3PO = 'TIKTOK_EN_US_DISNEY_C3PO',
  TIKTOK_EN_US_DISNEY_CHEWBACCA = 'TIKTOK_EN_US_DISNEY_CHEWBACCA',
  TIKTOK_EN_US_DISNEY_DEADPOOL = 'TIKTOK_EN_US_DISNEY_DEADPOOL',
  TIKTOK_EN_US_DISNEY_GHOSTFACE = 'TIKTOK_EN_US_DISNEY_GHOSTFACE',
  TIKTOK_EN_US_DISNEY_GHOSTHOST = 'TIKTOK_EN_US_DISNEY_GHOSTHOST',
  TIKTOK_EN_US_DISNEY_JARVIS = 'TIKTOK_EN_US_DISNEY_JARVIS',
  TIKTOK_EN_US_DISNEY_MADAME_LEOTA = 'TIKTOK_EN_US_DISNEY_MADAME_LEOTA',
  TIKTOK_EN_US_DISNEY_PIRATE = 'TIKTOK_EN_US_DISNEY_PIRATE',
  TIKTOK_EN_US_DISNEY_ROCKET = 'TIKTOK_EN_US_DISNEY_ROCKET',
  TIKTOK_EN_US_DISNEY_STITCH = 'TIKTOK_EN_US_DISNEY_STITCH',
  TIKTOK_EN_US_DISNEY_STORMTROOPER = 'TIKTOK_EN_US_DISNEY_STORMTROOPER',
  TIKTOK_EN_US_FEMALE_01 = 'TIKTOK_EN_US_FEMALE_01',
  TIKTOK_EN_US_FEMALE_02 = 'TIKTOK_EN_US_FEMALE_02',
  TIKTOK_EN_US_MALE_01 = 'TIKTOK_EN_US_MALE_01',
  TIKTOK_EN_US_MALE_02 = 'TIKTOK_EN_US_MALE_02',
  TIKTOK_EN_US_MALE_03 = 'TIKTOK_EN_US_MALE_03',
  TIKTOK_EN_US_MALE_04 = 'TIKTOK_EN_US_MALE_04',
  TIKTOK_ES_MALE_01 = 'TIKTOK_ES_MALE_01',
  TIKTOK_ES_MX_MALE_01 = 'TIKTOK_ES_MX_MALE_01',
  TIKTOK_FR_MALE_01 = 'TIKTOK_FR_MALE_01',
  TIKTOK_FR_MALE_02 = 'TIKTOK_FR_MALE_02',
  TIKTOK_ID_FEMALE_01 = 'TIKTOK_ID_FEMALE_01',
  TIKTOK_JP_FEMALE_01 = 'TIKTOK_JP_FEMALE_01',
  TIKTOK_JP_FEMALE_02 = 'TIKTOK_JP_FEMALE_02',
  TIKTOK_JP_FEMALE_03 = 'TIKTOK_JP_FEMALE_03',
  TIKTOK_JP_FEMALE_FUJICOCHAN = 'TIKTOK_JP_FEMALE_FUJICOCHAN',
  TIKTOK_JP_FEMALE_HASEGAWARIONA = 'TIKTOK_JP_FEMALE_HASEGAWARIONA',
  TIKTOK_JP_FEMALE_KAORISHOJI = 'TIKTOK_JP_FEMALE_KAORISHOJI',
  TIKTOK_JP_FEMALE_MACHIKORIIITA = 'TIKTOK_JP_FEMALE_MACHIKORIIITA',
  TIKTOK_JP_FEMALE_OOMAEAIKA = 'TIKTOK_JP_FEMALE_OOMAEAIKA',
  TIKTOK_JP_FEMALE_REI = 'TIKTOK_JP_FEMALE_REI',
  TIKTOK_JP_FEMALE_SHIROU = 'TIKTOK_JP_FEMALE_SHIROU',
  TIKTOK_JP_FEMALE_YAGISHAKI = 'TIKTOK_JP_FEMALE_YAGISHAKI',
  TIKTOK_JP_MALE_01 = 'TIKTOK_JP_MALE_01',
  TIKTOK_JP_MALE_HIKAKIN = 'TIKTOK_JP_MALE_HIKAKIN',
  TIKTOK_JP_MALE_KEIICHINAKANO = 'TIKTOK_JP_MALE_KEIICHINAKANO',
  TIKTOK_JP_MALE_MATSUDAKE = 'TIKTOK_JP_MALE_MATSUDAKE',
  TIKTOK_JP_MALE_MATSUO = 'TIKTOK_JP_MALE_MATSUO',
  TIKTOK_JP_MALE_OSADA = 'TIKTOK_JP_MALE_OSADA',
  TIKTOK_JP_MALE_SHUICHIRO = 'TIKTOK_JP_MALE_SHUICHIRO',
  TIKTOK_JP_MALE_TAMAWAKAZUKI = 'TIKTOK_JP_MALE_TAMAWAKAZUKI',
  TIKTOK_JP_MALE_YUJINCHIGUSA = 'TIKTOK_JP_MALE_YUJINCHIGUSA',
  TIKTOK_KR_FEMALE_01 = 'TIKTOK_KR_FEMALE_01',
  TIKTOK_KR_MALE_01 = 'TIKTOK_KR_MALE_01',
  TIKTOK_KR_MALE_02 = 'TIKTOK_KR_MALE_02',
  TIKTOK_PT_BR_FEMALE_IVETE = 'TIKTOK_PT_BR_FEMALE_IVETE',
  TIKTOK_PT_BR_FEMALE_LUDMILLA = 'TIKTOK_PT_BR_FEMALE_LUDMILLA',
  TIKTOK_PT_FEMALE_LHAYS = 'TIKTOK_PT_FEMALE_LHAYS',
  TIKTOK_PT_FEMALE_LAIZZA = 'TIKTOK_PT_FEMALE_LAIZZA',
  TIKTOK_PT_MALE_BUENO = 'TIKTOK_PT_MALE_BUENO',
}


export const TTS_VOICES = Object.values(TTSVoices);


export const TTSVoicesToText = Object.freeze({
  [TTSVoices.CLONED]: 'Cloned',
  [TTSVoices.FLITE_US_FEMALE_STEPHANIE]: 'Flite English USA Female Stephanie Lankton (slt)',
  [TTSVoices.FLITE_US_MALE_ALAN]: 'Flite English USA Male Alan W. Black (awb) (Scottish Accent)',
  [TTSVoices.FLITE_US_MALE_KAL]: 'Flite English USA Male (kal) (small size, low quality)',
  [TTSVoices.FLITE_US_MALE_RICH]: 'Flite English USA Male Rich Stern (rwb)',
  [TTSVoices.KLATTSCH]: 'Klattsch',
  [TTSVoices.PHONEME_MORSHU]: 'Phoneme Morshu',
  [TTSVoices.SAM_C64]: 'SAM Commodore 64',
  [TTSVoices.SAM_ELF]: 'SAM Commodore 64 Elf',
  [TTSVoices.SAM_EXTRA_TERRESTRIAL]: 'SAM Commodore 64 Extra-Terrestrial',
  [TTSVoices.SAM_LITTLE_OLD_LADY]: 'SAM Commodore 64 Little Old Lady',
  [TTSVoices.SAM_LITTLE_ROBOT]: 'SAM Commodore 64 Little Robot',
  [TTSVoices.SAM_STUFFY_GUY]: 'SAM Commodore 64 Stuffy Guy',
  [TTSVoices.SAPI_ATT_EN_MALE_MOONMAN]: 'SAPI AT&T English Male Moon Man',
  [TTSVoices.SAPI_DECTALK_DE_FEMALE_BETTY]: 'SAPI DecTalk German Female Beautiful Betty',
  [TTSVoices.SAPI_DECTALK_DE_FEMALE_RITA]: 'SAPI DecTalk German Female Rough Rita',
  [TTSVoices.SAPI_DECTALK_DE_FEMALE_URSULA]: 'SAPI DecTalk German Female Uppity Ursula',
  [TTSVoices.SAPI_DECTALK_DE_FEMALE_WENDY]: 'SAPI DecTalk German Female Whispering Wendy',
  [TTSVoices.SAPI_DECTALK_DE_MALE_DENNIS]: 'SAPI DecTalk German Male Doctor Dennis',
  [TTSVoices.SAPI_DECTALK_DE_MALE_FRANK]: 'SAPI DecTalk German Male Frail Frank',
  [TTSVoices.SAPI_DECTALK_DE_MALE_HARRY]: 'SAPI DecTalk German Male Huge Harry',
  [TTSVoices.SAPI_DECTALK_DE_MALE_KIT]: 'SAPI DecTalk German Male Kit the Kid',
  [TTSVoices.SAPI_DECTALK_DE_MALE_PAUL]: 'SAPI DecTalk German Male Perfect Paul',
  [TTSVoices.SAPI_DECTALK_EN_FEMALE_BETTY]: 'SAPI DecTalk English Female Beautiful Betty',
  [TTSVoices.SAPI_DECTALK_EN_FEMALE_RITA]: 'SAPI DecTalk English Female Rough Rita',
  [TTSVoices.SAPI_DECTALK_EN_FEMALE_URSULA]: 'SAPI DecTalk English Female Uppity Ursula',
  [TTSVoices.SAPI_DECTALK_EN_FEMALE_WENDY]: 'SAPI DecTalk English Female Whispering Wendy',
  [TTSVoices.SAPI_DECTALK_EN_MALE_DENNIS]: 'SAPI DecTalk English Male Doctor Dennis',
  [TTSVoices.SAPI_DECTALK_EN_MALE_FRANK]: 'SAPI DecTalk English Male Frail Frank',
  [TTSVoices.SAPI_DECTALK_EN_MALE_HARRY]: 'SAPI DecTalk English Male Huge Harry',
  [TTSVoices.SAPI_DECTALK_EN_MALE_KIT]: 'SAPI DecTalk English Male Kit the Kid',
  [TTSVoices.SAPI_DECTALK_EN_MALE_MOONBASE_ALPHA]: 'SAPI DecTalk English Male Moonbase Alpha',
  [TTSVoices.SAPI_DECTALK_EN_UK_FEMALE_BETTY]: 'SAPI DecTalk English UK Female Beautiful Betty',
  [TTSVoices.SAPI_DECTALK_EN_UK_FEMALE_RITA]: 'SAPI DecTalk English UK Female Rough Rita',
  [TTSVoices.SAPI_DECTALK_EN_UK_FEMALE_URSULA]: 'SAPI DecTalk English UK Female Uppity Ursula',
  [TTSVoices.SAPI_DECTALK_EN_UK_FEMALE_WENDY]: 'SAPI DecTalk English UK Female Whispering Wendy',
  [TTSVoices.SAPI_DECTALK_EN_UK_MALE_DENNIS]: 'SAPI DecTalk English UK Male Doctor Dennis',
  [TTSVoices.SAPI_DECTALK_EN_UK_MALE_FRANK]: 'SAPI DecTalk English UK Male Frail Frank',
  [TTSVoices.SAPI_DECTALK_EN_UK_MALE_HARRY]: 'SAPI DecTalk English UK Male Huge Harry',
  [TTSVoices.SAPI_DECTALK_EN_UK_MALE_KIT]: 'SAPI DecTalk English UK Male Kit the Kid',
  [TTSVoices.SAPI_DECTALK_EN_UK_MALE_PAUL]: 'SAPI DecTalk English UK Male Perfect Paul',
  [TTSVoices.SAPI_DECTALK_ES_FEMALE_BETTY]: 'SAPI DecTalk Spanish Female Beautiful Betty',
  [TTSVoices.SAPI_DECTALK_ES_FEMALE_RITA]: 'SAPI DecTalk Spanish Female Rough Rita',
  [TTSVoices.SAPI_DECTALK_ES_FEMALE_URSULA]: 'SAPI DecTalk Spanish Female Uppity Ursula',
  [TTSVoices.SAPI_DECTALK_ES_FEMALE_WENDY]: 'SAPI DecTalk Spanish Female Whispering Wendy',
  [TTSVoices.SAPI_DECTALK_ES_LA_FEMALE_BETTY]: 'SAPI DecTalk Spanish Latin American Female Beautiful Betty',
  [TTSVoices.SAPI_DECTALK_ES_LA_FEMALE_RITA]: 'SAPI DecTalk Spanish Latin American Female Rough Rita',
  [TTSVoices.SAPI_DECTALK_ES_LA_FEMALE_URSULA]: 'SAPI DecTalk Spanish Latin American Female Uppity Ursula',
  [TTSVoices.SAPI_DECTALK_ES_LA_FEMALE_WENDY]: 'SAPI DecTalk Spanish Latin American Female Whispering Wendy',
  [TTSVoices.SAPI_DECTALK_ES_LA_MALE_DENNIS]: 'SAPI DecTalk Spanish Latin American Male Doctor Dennis',
  [TTSVoices.SAPI_DECTALK_ES_LA_MALE_FRANK]: 'SAPI DecTalk Spanish Latin American Male Frail Frank',
  [TTSVoices.SAPI_DECTALK_ES_LA_MALE_HARRY]: 'SAPI DecTalk Spanish Latin American Male Huge Harry',
  [TTSVoices.SAPI_DECTALK_ES_LA_MALE_KIT]: 'SAPI DecTalk Spanish Latin American Male Kit the Kid',
  [TTSVoices.SAPI_DECTALK_ES_LA_MALE_PAUL]: 'SAPI DecTalk Spanish Latin American Male Perfect Paul',
  [TTSVoices.SAPI_DECTALK_ES_MALE_DENNIS]: 'SAPI DecTalk Spanish Male Doctor Dennis',
  [TTSVoices.SAPI_DECTALK_ES_MALE_FRANK]: 'SAPI DecTalk Spanish Male Frail Frank',
  [TTSVoices.SAPI_DECTALK_ES_MALE_HARRY]: 'SAPI DecTalk Spanish Male Huge Harry',
  [TTSVoices.SAPI_DECTALK_ES_MALE_KIT]: 'SAPI DecTalk Spanish Male Kit the Kid',
  [TTSVoices.SAPI_DECTALK_ES_MALE_PAUL]: 'SAPI DecTalk Spanish Male Perfect Paul',
  [TTSVoices.SAPI_MICROSOFT_EN_FEMALE_MARY]: 'SAPI Microsoft English Female Mary',
  [TTSVoices.SAPI_MICROSOFT_EN_MALE_MIKE]: 'SAPI Microsoft English Male Mike',
  [TTSVoices.SAPI_MICROSOFT_EN_MALE_SAM]: 'SAPI Microsoft English Male Sam',
  [TTSVoices.SAPI_SCANSOFT_EN_MALE_MLG_DANIEL]: 'SAPI ScanSoft English Male MLG Daniel',
  [TTSVoices.TIKTOK_BR_FEMALE_01]: 'TikTok Brazilian Female One',
  [TTSVoices.TIKTOK_BR_FEMALE_02]: 'TikTok Brazilian Female Two',
  [TTSVoices.TIKTOK_BR_FEMALE_03]: 'TikTok Brazilian Female Three',
  [TTSVoices.TIKTOK_BR_MALE_01]: 'TikTok Brazilian Male One',
  [TTSVoices.TIKTOK_DE_FEMALE_01]: 'TikTok German Female One',
  [TTSVoices.TIKTOK_DE_MALE_01]: 'TikTok German Male One',
  [TTSVoices.TIKTOK_EN_AU_FEMALE]: 'TikTok Australian Female',
  [TTSVoices.TIKTOK_EN_AU_MALE]: 'TikTok Australian Male',
  [TTSVoices.TIKTOK_EN_CELEBRITY_MALE_ASHMAGIC]: 'TikTok English Celebrity Male Ash Magic',
  [TTSVoices.TIKTOK_EN_CELEBRITY_MALE_OLANTEKKERS]: 'TikTok English Celebrity Male OlanTekkers',
  [TTSVoices.TIKTOK_EN_CELEBRITY_MALE_JOMBOY]: 'TikTok English Celebrity Male Jomboy',
  [TTSVoices.TIKTOK_EN_FEMALE_BETTY]: 'TikTok English Female Betty',
  [TTSVoices.TIKTOK_EN_FEMALE_EMOTIONAL]: 'TikTok English Female Emotional',
  [TTSVoices.TIKTOK_EN_FEMALE_GRANDMA]: 'TikTok English Female Grandma',
  [TTSVoices.TIKTOK_EN_FEMALE_MAKEUP]: 'TikTok English Female Makeup',
  [TTSVoices.TIKTOK_EN_FEMALE_PANSINO]: 'TikTok English Female Pansino',
  [TTSVoices.TIKTOK_EN_FEMALE_RICHGIRL]: 'TikTok English Female Rich Girl',
  [TTSVoices.TIKTOK_EN_FEMALE_SAMC]: 'TikTok English Female Samc',
  [TTSVoices.TIKTOK_EN_FEMALE_SHENNA]: 'TikTok English Female Shenna',
  [TTSVoices.TIKTOK_EN_MALE_CODY]: 'TikTok English Male Cody',
  [TTSVoices.TIKTOK_EN_MALE_CUPID]: 'TikTok English Male Cupid',
  [TTSVoices.TIKTOK_EN_MALE_FUNNY]: 'TikTok English Male Funny',
  [TTSVoices.TIKTOK_EN_MALE_GRINCH]: 'TikTok English Male Grinch',
  [TTSVoices.TIKTOK_EN_MALE_NARRATION]: 'TikTok English Male Narration',
  [TTSVoices.TIKTOK_EN_MALE_SANTA_EFFECT]: 'TikTok English Male Santa Effect',
  [TTSVoices.TIKTOK_EN_MALE_SANTA_NARRATION]: 'TikTok English Male Santa Narration',
  [TTSVoices.TIKTOK_EN_MALE_TREVOR]: 'TikTok English Male Trevor',
  [TTSVoices.TIKTOK_EN_MALE_WIZARD]: 'TikTok English Male Wizard',
  [TTSVoices.TIKTOK_EN_SING_FEMALE_ALTO]: 'TikTok English Singing Female Alto (Salut Damour)',
  [TTSVoices.TIKTOK_EN_SING_FEMALE_GLORIOUS]: 'TikTok English Singing Female Glorious',
  [TTSVoices.TIKTOK_EN_SING_FEMALE_HALLOWEEN]: 'TikTok English Singing Female Halloween',
  [TTSVoices.TIKTOK_EN_SING_FEMALE_NEW_YEAR]: 'TikTok English Singing Female New Year',
  [TTSVoices.TIKTOK_EN_SING_FEMALE_WARMY_BREEZE]: 'TikTok English Singing Female Warmy Breeze',
  [TTSVoices.TIKTOK_EN_SING_FEMALE_WONDERFUL_WORLD]: 'TikTok English Singing Female Wonderful World',
  [TTSVoices.TIKTOK_EN_SING_MALE_CHIPMUNK]: 'TikTok English Singing Male Chipmunk',
  [TTSVoices.TIKTOK_EN_SING_MALE_CHRISTMAS]: 'TikTok English Singing Male Christmas',
  [TTSVoices.TIKTOK_EN_SING_MALE_DEEP_JINGLE]: 'TikTok English Singing Male Deep Jingle',
  [TTSVoices.TIKTOK_EN_SING_MALE_IT_GOES_UP]: 'TikTok English Singing Male It Goes Up',
  [TTSVoices.TIKTOK_EN_SING_MALE_SUNSHINE_SOON]: 'TikTok English Singing Male Sunshine Soon',
  [TTSVoices.TIKTOK_EN_SING_MALE_TENOR]: 'TikTok English Singing Male Tenor (Lobby)',
  [TTSVoices.TIKTOK_EN_SING_MALE_THANKSGIVING]: 'TikTok English Singing Male Thanksgiving',
  [TTSVoices.TIKTOK_EN_UK_MALE_01]: 'TikTok English UK Male One (British)',
  [TTSVoices.TIKTOK_EN_UK_MALE_02]: 'TikTok English UK Male Two (British)',
  [TTSVoices.TIKTOK_EN_UK_MALE_BUTLER]: 'TikTok English UK Male Butler (British)',
  [TTSVoices.TIKTOK_EN_UK_MALE_NEIGHBOR]: 'TikTok English UK Male Neighbor (British)',
  [TTSVoices.TIKTOK_EN_US_DISNEY_C3PO]: 'TikTok English USA Disney C3P0',
  [TTSVoices.TIKTOK_EN_US_DISNEY_CHEWBACCA]: 'TikTok English USA Disney Chewbacca',
  [TTSVoices.TIKTOK_EN_US_DISNEY_DEADPOOL]: 'TikTok English USA Disney Deadpool',
  [TTSVoices.TIKTOK_EN_US_DISNEY_GHOSTFACE]: 'TikTok English USA Disney Ghostface',
  [TTSVoices.TIKTOK_EN_US_DISNEY_GHOSTHOST]: 'TikTok English USA Disney Ghost Host',
  [TTSVoices.TIKTOK_EN_US_DISNEY_JARVIS]: 'TikTok English USA Disney Jarvis',
  [TTSVoices.TIKTOK_EN_US_DISNEY_MADAME_LEOTA]: 'TikTok English USA Disney Madame Leota',
  [TTSVoices.TIKTOK_EN_US_DISNEY_PIRATE]: 'TikTok English USA Disney Pirate',
  [TTSVoices.TIKTOK_EN_US_DISNEY_ROCKET]: 'TikTok English USA Disney Rocket',
  [TTSVoices.TIKTOK_EN_US_DISNEY_STITCH]: 'TikTok English USA Disney Stitch',
  [TTSVoices.TIKTOK_EN_US_DISNEY_STORMTROOPER]: 'TikTok English USA Disney Star Wars Stormtrooper',
  [TTSVoices.TIKTOK_EN_US_FEMALE_01]: 'TikTok English USA Female One',
  [TTSVoices.TIKTOK_EN_US_FEMALE_02]: 'TikTok English USA Female Two',
  [TTSVoices.TIKTOK_EN_US_MALE_01]: 'TikTok English USA Male One',
  [TTSVoices.TIKTOK_EN_US_MALE_02]: 'TikTok English USA Male Two',
  [TTSVoices.TIKTOK_EN_US_MALE_03]: 'TikTok English USA Male Three',
  [TTSVoices.TIKTOK_EN_US_MALE_04]: 'TikTok English USA Male Four',
  [TTSVoices.TIKTOK_ES_MALE_01]: 'TikTok Spanish Male One',
  [TTSVoices.TIKTOK_ES_MX_MALE_01]: 'TikTok Spanish Mexican Male One',
  [TTSVoices.TIKTOK_FR_MALE_01]: 'TikTok French Male One',
  [TTSVoices.TIKTOK_FR_MALE_02]: 'TikTok French Male Two',
  [TTSVoices.TIKTOK_ID_FEMALE_01]: 'TikTok Indonesian Female One',
  [TTSVoices.TIKTOK_JP_FEMALE_01]: 'TikTok Japanese Female One',
  [TTSVoices.TIKTOK_JP_FEMALE_02]: 'TikTok Japanese Female Two',
  [TTSVoices.TIKTOK_JP_FEMALE_03]: 'TikTok Japanese Female Three',
  [TTSVoices.TIKTOK_JP_FEMALE_FUJICOCHAN]: 'TikTok Japanese Female Fujicochan',
  [TTSVoices.TIKTOK_JP_FEMALE_HASEGAWARIONA]: 'TikTok Japanese Female Hasegawa Riona',
  [TTSVoices.TIKTOK_JP_FEMALE_KAORISHOJI]: 'TikTok Japanese Female Kaori Shoji',
  [TTSVoices.TIKTOK_JP_FEMALE_MACHIKORIIITA]: 'TikTok Japanese Female Machikoriiita',
  [TTSVoices.TIKTOK_JP_FEMALE_OOMAEAIKA]: 'TikTok Japanese Female Oomae Aika',
  [TTSVoices.TIKTOK_JP_FEMALE_REI]: 'TikTok Japanese Female Rei',
  [TTSVoices.TIKTOK_JP_FEMALE_SHIROU]: 'TikTok Japanese Female Shirou',
  [TTSVoices.TIKTOK_JP_FEMALE_YAGISHAKI]: 'TikTok Japanese Female Yagi Shaki',
  [TTSVoices.TIKTOK_JP_MALE_01]: 'TikTok Japanese Male One',
  [TTSVoices.TIKTOK_JP_MALE_HIKAKIN]: 'TikTok Japanese Male Hikakin',
  [TTSVoices.TIKTOK_JP_MALE_KEIICHINAKANO]: 'TikTok Japanese Male Keiichi Nakano',
  [TTSVoices.TIKTOK_JP_MALE_MATSUDAKE]: 'TikTok Japanese Male Matsudake',
  [TTSVoices.TIKTOK_JP_MALE_MATSUO]: 'TikTok Japanese Male Matsuo',
  [TTSVoices.TIKTOK_JP_MALE_OSADA]: 'TikTok Japanese Male Osada',
  [TTSVoices.TIKTOK_JP_MALE_SHUICHIRO]: 'TikTok Japanese Male Shuichiro',
  [TTSVoices.TIKTOK_JP_MALE_TAMAWAKAZUKI]: 'TikTok Japanese Male Tamawakazuki',
  [TTSVoices.TIKTOK_JP_MALE_YUJINCHIGUSA]: 'TikTok Japanese Male Yujin Chigusa',
  [TTSVoices.TIKTOK_KR_FEMALE_01]: 'TikTok Korean Female One',
  [TTSVoices.TIKTOK_KR_MALE_01]: 'TikTok Korean Male One',
  [TTSVoices.TIKTOK_KR_MALE_02]: 'TikTok Korean Male Two',
  [TTSVoices.TIKTOK_PT_BR_FEMALE_IVETE]: 'TikTok Portuguese Brazilian Female Ivete',
  [TTSVoices.TIKTOK_PT_BR_FEMALE_LUDMILLA]: 'TikTok Portuguese Brazilian Female Ludmilla',
  [TTSVoices.TIKTOK_PT_FEMALE_LHAYS]: 'TikTok Portuguese Female Lhays',
  [TTSVoices.TIKTOK_PT_FEMALE_LAIZZA]: 'TikTok Portuguese Female Laizza',
  [TTSVoices.TIKTOK_PT_MALE_BUENO]: 'TikTok Portuguese Male Bueno',
});


export const VerificationLevelTexts: Record<string, string> = Object.freeze({
  [VerificationLevels.NONE]: 'None',
  [VerificationLevels.LOW]: 'Low',
  [VerificationLevels.MEDIUM]: 'Medium',
  [VerificationLevels.HIGH]: 'High',
  [VerificationLevels.VERY_HIGH]: 'Very High',
});
