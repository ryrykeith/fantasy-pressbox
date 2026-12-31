/**
 * config/voice.md (src/voice.mjs): the guide and samples that say how a
 * league's publication sounds, and their trip through the league file, the
 * commands that carry it, and doctor. Every team and word here is invented.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT, WORKSPACE_ENV_VAR, loadConfig } from '../src/config.mjs';
import {
  leagueFileFromWorkspace,
  newLeagueFile,
  parseLeagueFile,
  readsLeagueFolderPath,
  serializeLeagueFile,
  validateLeagueFile,
  workspaceFromLeagueFile,
} from '../src/leagueFile.mjs';
import {
  VOICE_FILE,
  VOICE_GUIDE_MAX_LENGTH,
  VOICE_SAMPLE_MAX_LENGTH,
  checkVoice,
  describeVoice,
  parseVoice,
  voiceFileText,
} from '../src/voice.mjs';
import { FAKE_LEAGUE_ID } from './fixtures/fake-sleeper-api-fetch.mjs';

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const FAKE_SLEEPER_API = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-sleeper-api-fetch.mjs');
const EXAMPLE = readFileSync(join(PACKAGE_ROOT, 'config', 'voice.example.md'), 'utf8');
const SECRET = 'an invented private joke';
const ENV = { path: '.env', text: `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n` };

const VOICE = {
  guide: 'Dry and short.\n\n# House rules\n%%%\nNo exclamation marks.',
  samples: ['Punt Intended won by two.\n\n## VERDICT\n  An accident, --> officially.', 'Lowered Expectations\tdelivered.'],
};

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
function tempDir() {
  // The real path: on a Mac the temp folder is reached through a symlink.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-voice-')));
  dirs.push(dir);
  return dir;
}

/** A league folder holding `files`, path to text. */
function folder(files = {}) {
  const root = tempDir();
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, '.env'), ENV.text);
  for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text);
  return root;
}

function runCli(workspace, args) {
  const env = { ...process.env };
  delete env[WORKSPACE_ENV_VAR];
  const run = spawnSync(process.execPath, ['--import', FAKE_SLEEPER_API, CLI, ...args, '--workspace', workspace], {
    cwd: tmpdir(),
    encoding: 'utf8',
    env,
  });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  return `${run.stdout}${run.stderr}`;
}

/** Asserts `fn` refuses with `pattern` and without the section's text. */
function refusesQuietly(fn, pattern) {
  assert.throws(fn, (error) => {
    assert.match(error.message, pattern);
    assert.ok(!error.message.includes(SECRET), error.message);
    return true;
  });
}

test('the guide is everything before the first "## Sample" line, and each such line starts a sample', () => {
  const text = [
    '\uFEFF', '  Dry.', '# A heading', '## Samples of what to avoid', '%%%', '', '',
    '## SAMPLE', '', 'One.', '', '## VERDICT', 'Two.  ', '',
    '## sample 2: the good one', 'Three.', '',
  ].join('\r\n');
  assert.deepEqual(parseVoice(text), {
    guide: '  Dry.\n# A heading\n## Samples of what to avoid\n%%%',
    samples: ['One.\n\n## VERDICT\nTwo.  ', 'Three.'],
  });
  assert.deepEqual(parseVoice('Just a guide.'), { guide: 'Just a guide.', samples: [] });
  assert.deepEqual(parseVoice('## Sample\nJust a sample.'), { guide: '', samples: ['Just a sample.'] });
});

test('comments are left out, and nothing but comments and blank lines declares no voice', () => {
  assert.deepEqual(parseVoice('Dry. <!-- not\n## Sample\nthis --> Short.'), { guide: 'Dry.  Short.', samples: [] });
  for (const text of [null, undefined, '', '\uFEFF\r\n \r\n', '<!-- a voice\n## Sample 1\nnot yet -->\n']) {
    assert.equal(parseVoice(text), null, String(text));
  }
  assert.equal(checkVoice({ guide: '\n', samples: [] }), null);
});

test('the limits count characters, and one over is refused naming the section, its length and the limit', () => {
  const sample = '🔥'.repeat(VOICE_SAMPLE_MAX_LENGTH);
  const full = { guide: '🔥'.repeat(VOICE_GUIDE_MAX_LENGTH), samples: [sample, sample, sample] };
  assert.deepEqual(parseVoice(voiceFileText(full)), full);

  const long = SECRET.repeat(100).slice(0, 1001);
  const cases = [
    [{ guide: long, samples: [] }, /: the guide is 1,001 characters long\. The most is 1,000\.$/],
    [{ guide: '', samples: ['One.', long.slice(0, 801)] }, /: sample 2 is 801 characters long\. The most is 800\.$/],
    [{ guide: '', samples: ['One.', 'Two.', 'Three.', SECRET] }, /: sample 4 is one too many: there are 4 samples, and the most is 3\.$/],
  ];
  for (const [voice, pattern] of cases) {
    // The same words from voice.md, from a league folder and from a league file.
    const text = voiceFileText(voice);
    refusesQuietly(() => parseVoice(text), pattern);
    refusesQuietly(() => leagueFileFromWorkspace([ENV, { path: VOICE_FILE, text }], { surface: 'web' }), pattern);
    const file = newLeagueFile({ surface: 'web', leagueId: FAKE_LEAGUE_ID });
    file.settings.voice = voice;
    refusesQuietly(() => validateLeagueFile(file), pattern);
    refusesQuietly(() => validateLeagueFile(file), /^settings\.voice: /);
  }
});

test('an empty sample, an open comment and control characters are refused, naming the section', () => {
  const cases = [
    [`## Sample\n${SECRET}\n## Sample\n\n`, /^config\/voice\.md: sample 2 is empty\.$/],
    [`${SECRET} <!-- open`, /^config\/voice\.md: the guide has a comment that is never closed/],
    [`Dry.\n## Sample\nOne.\n## Sample\n${SECRET} <!-- open\n## Sample`, /sample 2 has a comment that is never closed/],
    [`${SECRET}\u0007`, /the guide holds a control character/],
    [`## Sample\n${SECRET}\u0000`, /sample 1 holds a control character/],
    [`${SECRET}${'x'.repeat(1024 * 1024)}`, /config\/voice\.md is larger than 1 MB/],
  ];
  for (const [text, pattern] of cases) refusesQuietly(() => parseVoice(text), pattern);
});

test('what is written reads back exactly, and text that could not is refused, naming the section', () => {
  for (const voice of [VOICE, { ...VOICE, samples: [] }, { ...VOICE, guide: '' }]) {
    assert.deepEqual(checkVoice(voice), voice);
    assert.deepEqual(parseVoice(voiceFileText(voice)), voice);
  }
  const cases = [
    [{ guide: '', samples: [`<!-- ${SECRET} -->`] }, /sample 1 holds "<!--"/],
    [{ guide: `${SECRET}\n## sample two`, samples: [] }, /the guide has a line that starts with "## Sample"/],
    [{ guide: `${SECRET}\ud800`, samples: [] }, /the guide holds a control character/],
    [{ guide: 7, samples: [] }, /the guide must be text/],
    [{ guide: '', samples: SECRET }, /samples must be a list/],
    [{ guide: SECRET }, /must be a table of guide and samples/],
    [[SECRET], /must be a table of guide and samples/],
  ];
  for (const [voice, pattern] of cases) refusesQuietly(() => checkVoice(voice), pattern);
  // Taking one comment out can leave the start of another behind.
  refusesQuietly(() => parseVoice(`<<!-- x -->!-- ${SECRET}`), /the guide holds "<!--"/);
});

test('a league file with a voice is version 3; without one no version has the key, and an older file with it is refused', () => {
  for (const seasonIds of [{}, { 2025: '111111111111111111' }]) {
    const plain = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID });
    plain.league.seasonIds = seasonIds;
    assert.ok(!('voice' in plain.settings));
    for (const voice of [null, { guide: '', samples: [] }]) {
      const off = validateLeagueFile({ ...plain, settings: { ...plain.settings, voice } });
      assert.ok(!('voice' in off.settings));
      assert.equal(serializeLeagueFile(off), serializeLeagueFile(plain));
    }
    const older = JSON.parse(serializeLeagueFile(plain));
    assert.equal(older.schemaVersion, Object.keys(seasonIds).length ? 2 : 1);

    const spoken = validateLeagueFile({ ...plain, settings: { ...plain.settings, voice: VOICE } });
    const text = serializeLeagueFile(spoken);
    assert.equal(JSON.parse(text).schemaVersion, 3);
    assert.deepEqual(parseLeagueFile(text), spoken);
    assert.deepEqual(parseLeagueFile(text).settings.voice, VOICE);

    for (const voice of [VOICE, null]) {
      assert.throws(
        () => validateLeagueFile({ ...older, settings: { ...older.settings, voice } }),
        (error) => error.field === 'settings.voice' && /before version 3/.test(error.message),
      );
    }
  }
});

test('config/voice.md survives export-league, import-league and migrate', () => {
  const text = voiceFileText(VOICE);
  const root = folder({ [VOICE_FILE]: text, 'config/voice.example.md': EXAMPLE });
  assert.deepEqual(loadConfig({ workspaceRoot: root }).voice, VOICE);

  const exported = join(tempDir(), 'league.json');
  runCli(root, ['export-league', exported]);
  assert.deepEqual(JSON.parse(readFileSync(exported, 'utf8')).settings.voice, VOICE);
  const imported = join(tempDir(), 'league');
  runCli(imported, ['import-league', exported]);
  assert.equal(readFileSync(join(imported, VOICE_FILE), 'utf8'), text);
  const moved = join(tempDir(), 'league');
  runCli(root, ['migrate', moved]);
  assert.equal(readFileSync(join(moved, VOICE_FILE), 'utf8'), text);
  assert.ok(!existsSync(join(moved, 'config', 'voice.example.md')));
});

test('a league with no voice.md has no voice, and nothing reads the shipped example', () => {
  assert.equal(loadConfig({ workspaceRoot: folder({ 'config/voice.example.md': EXAMPLE }) }).voice, null);
  assert.ok(readsLeagueFolderPath(VOICE_FILE));
  assert.ok(!readsLeagueFolderPath('config/voice.example.md'));
  const { leagueFile, skipped } = leagueFileFromWorkspace([ENV, { path: 'config/voice.example.md', text: EXAMPLE }], { surface: 'web' });
  assert.ok(!('voice' in leagueFile.settings));
  assert.deepEqual(skipped, ['config/voice.example.md']);
  assert.ok(!workspaceFromLeagueFile(leagueFile).some(({ path }) => path === VOICE_FILE));
});

test('the shipped example, copied to voice.md, is a guide and one sample, and it is in the package', () => {
  const voice = parseVoice(EXAMPLE);
  assert.match(voice.guide, /^Dry and unhurried/);
  assert.equal(voice.samples.length, 1);
  const { files } = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8'));
  assert.ok(files.includes('config/voice.example.md'));
});

test('doctor says whether a voice is declared and how much there is, never the text', () => {
  const said = runCli(folder({ [VOICE_FILE]: `${SECRET}\n## Sample\n${SECRET}\n` }), ['doctor']);
  assert.match(said, /voice\.md read from /);
  assert.match(said, new RegExp(`Voice {14}declared: a guide of ${SECRET.length} characters, 1 sample\\n`));
  assert.ok(!said.includes(SECRET));
  assert.match(runCli(folder(), ['doctor']), /Voice {14}none declared/);
  assert.match(describeVoice({ guide: '', samples: ['a', 'b'] }), /no guide, 2 samples$/);
  assert.match(describeVoice({ guide: 'a', samples: [] }), /, no samples$/);
});
