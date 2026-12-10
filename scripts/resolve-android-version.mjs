import fs from 'node:fs';
import path from 'node:path';

const TAG_PREFIX = 'android-v';
const TAG_REGEX = /^refs\/tags\/android-v(\d+)\.(\d+)\.(\d+)-code(\d+)$/;

export function parseVersionProperties(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const map = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    map[key] = val;
  }

  const major = Number.parseInt(map.VERSION_MAJOR, 10);
  const minor = Number.parseInt(map.VERSION_MINOR, 10);
  const patch = Number.parseInt(map.VERSION_PATCH, 10);
  const code = Number.parseInt(map.VERSION_CODE, 10);

  if (
    !Number.isInteger(major) ||
    !Number.isInteger(minor) ||
    !Number.isInteger(patch) ||
    !Number.isInteger(code) ||
    major < 0 ||
    minor < 0 ||
    patch < 0 ||
    code < 1
  ) {
    throw new Error(`Gecersiz version.properties degerleri: ${JSON.stringify(map)}`);
  }

  return { major, minor, patch, code };
}

export function computeNextVersion(base, tagRefs) {
  let highestTag = null;

  for (const item of tagRefs) {
    const refName = typeof item === 'string' ? item : item?.ref;
    if (!refName) continue;
    const match = TAG_REGEX.exec(refName);
    if (!match) continue;

    const tagMajor = Number.parseInt(match[1], 10);
    const tagMinor = Number.parseInt(match[2], 10);
    const tagPatch = Number.parseInt(match[3], 10);
    const tagCode = Number.parseInt(match[4], 10);

    if (!highestTag || tagCode > highestTag.code) {
      highestTag = {
        major: tagMajor,
        minor: tagMinor,
        patch: tagPatch,
        code: tagCode,
        ref: refName,
      };
    }
  }

  if (!highestTag || base.code > highestTag.code) {
    const versionName = `${base.major}.${base.minor}.${base.patch}`;
    return {
      major: base.major,
      minor: base.minor,
      patch: base.patch,
      versionCode: base.code,
      versionName,
      tagName: `${TAG_PREFIX}${versionName}-code${base.code}`,
      highestExistingTag: highestTag,
    };
  }

  const nextCode = highestTag.code + 1;
  const isSameMajorMinor =
    base.major === highestTag.major && base.minor === highestTag.minor;
  const nextMajor = base.major;
  const nextMinor = base.minor;
  const nextPatch = isSameMajorMinor ? highestTag.patch + 1 : base.patch;
  const versionName = `${nextMajor}.${nextMinor}.${nextPatch}`;

  return {
    major: nextMajor,
    minor: nextMinor,
    patch: nextPatch,
    versionCode: nextCode,
    versionName,
    tagName: `${TAG_PREFIX}${versionName}-code${nextCode}`,
    highestExistingTag: highestTag,
  };
}

async function fetchMatchingTags({ apiBase, repository, token }) {
  const url = `${apiBase}/repos/${repository}/git/matching-refs/tags/${encodeURIComponent(TAG_PREFIX)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'fethiye-anonim-sohbet-android-versioner',
    },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      `GitHub etiketleri okunamadi (HTTP ${res.status}): ${body}`
    );
  }

  const data = await res.json();
  if (!Array.isArray(data)) {
    throw new Error(`Beklenmeyen GitHub API yaniti: ${JSON.stringify(data)}`);
  }
  return data;
}

async function persistTagRef({ apiBase, repository, token, tagName, sha }) {
  const url = `${apiBase}/repos/${repository}/git/refs`;
  const ref = `refs/tags/${tagName}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'fethiye-anonim-sohbet-android-versioner',
    },
    body: JSON.stringify({ ref, sha }),
  });

  if (res.status === 201) {
    return await res.json();
  }

  const body = await res.text();
  if (res.status === 403) {
    throw new Error(
      `Kalici surum etiketi olusturulamadi (HTTP 403): Repository Settings > Actions > General > Workflow permissions altindan "Read and write permissions" yetkisinin acik oldugundan emin olun. Detay: ${body}`
    );
  }
  if (res.status === 422) {
    throw new Error(
      `Surum etiketi cakismasi (HTTP 422): "${ref}" zaten mevcut. Ayni versionCode tekrar kullanilamaz. Detay: ${body}`
    );
  }
  throw new Error(
    `Kalici surum etiketi olusturulamadi (HTTP ${res.status}): ${body}`
  );
}

function appendFileLines(filePath, lines) {
  if (!filePath) return;
  fs.appendFileSync(filePath, `${lines.join('\n')}\n`, 'utf8');
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const propsPath = path.resolve(process.cwd(), 'android/version.properties');
  const base = parseVersionProperties(propsPath);

  if (args.has('--persist')) {
    const token = process.env.GITHUB_TOKEN || '';
    const repository = process.env.GITHUB_REPOSITORY || '';
    const apiBase = process.env.GITHUB_API_URL || 'https://api.github.com';
    const sha = process.env.GITHUB_SHA || '';
    const tagName = process.env.ANDROID_TAG_NAME || '';

    if (!token || !repository || !sha || !tagName) {
      throw new Error(
        '--persist icin GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA ve ANDROID_TAG_NAME zorunludur.'
      );
    }

    await persistTagRef({ apiBase, repository, token, tagName, sha });
    console.log(`Kalici surum etiketi kaydedildi: refs/tags/${tagName} (${sha})`);
    return;
  }

  const token = process.env.GITHUB_TOKEN || '';
  const repository = process.env.GITHUB_REPOSITORY || '';
  const apiBase = process.env.GITHUB_API_URL || 'https://api.github.com';

  let tagRefs = [];
  if (token && repository) {
    tagRefs = await fetchMatchingTags({ apiBase, repository, token });
  } else if (!args.has('--local-dry-run')) {
    throw new Error(
      'GitHub Actions ortaminda GITHUB_TOKEN ve GITHUB_REPOSITORY gereklidir.'
    );
  }

  const resolved = computeNextVersion(base, tagRefs);
  const apkFileName = `FethiyeAnonimSohbet-v${resolved.versionName}-code${resolved.versionCode}.apk`;
  const aabFileName = `FethiyeAnonimSohbet-v${resolved.versionName}-code${resolved.versionCode}.aab`;

  appendFileLines(process.env.GITHUB_OUTPUT, [
    `version_name=${resolved.versionName}`,
    `version_code=${resolved.versionCode}`,
    `tag_name=${resolved.tagName}`,
    `apk_filename=${apkFileName}`,
    `aab_filename=${aabFileName}`,
  ]);

  appendFileLines(process.env.GITHUB_ENV, [
    `ANDROID_VERSION_NAME=${resolved.versionName}`,
    `ANDROID_VERSION_CODE=${resolved.versionCode}`,
    `ANDROID_TAG_NAME=${resolved.tagName}`,
    `ANDROID_APK_FILENAME=${apkFileName}`,
    `ANDROID_AAB_FILENAME=${aabFileName}`,
  ]);

  console.log(
    JSON.stringify(
      {
        baseline: base,
        highestExistingTag: resolved.highestExistingTag,
        nextVersionName: resolved.versionName,
        nextVersionCode: resolved.versionCode,
        tagName: resolved.tagName,
        apkFileName,
        aabFileName,
      },
      null,
      2
    )
  );
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  main().catch((err) => {
    console.error(err?.stack || String(err));
    process.exit(1);
  });
}
