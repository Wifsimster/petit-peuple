import { describe, expect, it } from 'vitest';
import { decide, isNewer, parseVersion, pickAsset, readRelease, sha256 } from '../server/update.ts';

const HASH = 'a'.repeat(64);
const BASE = 'https://github.com/Wifsimster/petit-peuple/releases/download/v1.2.0/';
const feed = (over: Record<string, unknown> = {}) => ({
  tag_name: 'v1.2.0',
  draft: false,
  prerelease: false,
  assets: [
    { name: 'PetitPeuple-x64.msi', browser_download_url: `${BASE}PetitPeuple-x64.msi`, digest: `sha256:${HASH}` },
    { name: 'PetitPeuple-win-x64.zip', browser_download_url: `${BASE}PetitPeuple-win-x64.zip`, digest: `sha256:${HASH}` },
    { name: 'PetitPeuple-win-arm64.zip', browser_download_url: `${BASE}PetitPeuple-win-arm64.zip`, digest: `sha256:${HASH}` },
  ],
  ...over,
});
const me = { version: '1.1.0', arch: 'x64' };

describe('self-update decisions', () => {
  it('reads plain versions only', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('1.2.3-beta.1')).toBeNull();
    expect(parseVersion('latest')).toBeNull();
  });

  it('compares versions as numbers', () => {
    expect(isNewer('1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('1.1.0', '1.1.0')).toBe(false);
    expect(isNewer('1.0.9', '1.1.0')).toBe(false);
    expect(isNewer('nonsense', '1.1.0')).toBe(false);
  });

  it('picks the package that matches the install', () => {
    const release = readRelease(feed())!;
    expect(pickAsset(release, 'msi', 'x64')?.name).toBe('PetitPeuple-x64.msi');
    expect(pickAsset(release, 'zip', 'arm64')?.name).toBe('PetitPeuple-win-arm64.zip');
    expect(pickAsset(release, 'msi', 'arm64')).toBeNull();
    // The single executable replaces itself with the executable of the same processor.
    expect(pickAsset(release, 'exe', 'x64')).toBeNull();
    const withExe = readRelease(feed({ assets: [{ name: 'PetitPeuple-x64.exe', browser_download_url: `${BASE}PetitPeuple-x64.exe`, digest: `sha256:${HASH}` }] }))!;
    expect(pickAsset(withExe, 'exe', 'x64')?.name).toBe('PetitPeuple-x64.exe');
  });

  it('updates to a newer release', () => {
    const plan = decide(me, feed(), 'zip', null);
    expect(plan.action).toBe('update');
    expect(plan.asset?.sha256).toBe(HASH);
  });

  it('does nothing when up to date or ahead', () => {
    expect(decide({ version: '1.2.0', arch: 'x64' }, feed(), 'zip', null).action).toBe('none');
    expect(decide({ version: '2.0.0', arch: 'x64' }, feed(), 'zip', null).action).toBe('none');
  });

  it('ignores drafts, pre-releases and garbage', () => {
    expect(decide(me, feed({ draft: true }), 'zip', null).action).toBe('none');
    expect(decide(me, feed({ prerelease: true }), 'zip', null).action).toBe('none');
    expect(decide(me, feed({ tag_name: 'v2.0.0-rc.1' }), 'zip', null).action).toBe('none');
    expect(decide(me, 'oops', 'zip', null).action).toBe('none');
    expect(decide(me, null, 'zip', null).action).toBe('none');
  });

  it('never tries the same version twice', () => {
    expect(decide(me, feed(), 'zip', '1.2.0').action).toBe('tell');
    expect(decide(me, feed(), 'zip', '1.1.5').action).toBe('update');
  });

  it('refuses files without a checksum or hosted elsewhere', () => {
    const noDigest = feed({ assets: [{ name: 'PetitPeuple-win-x64.zip', browser_download_url: `${BASE}PetitPeuple-win-x64.zip` }] });
    expect(decide(me, noDigest, 'zip', null).action).toBe('tell');
    const elsewhere = feed({
      assets: [{ name: 'PetitPeuple-win-x64.zip', browser_download_url: 'https://example.com/PetitPeuple-win-x64.zip', digest: `sha256:${HASH}` }],
    });
    expect(decide(me, elsewhere, 'zip', null).action).toBe('tell');
  });

  it('hashes like the published checksums', () => {
    expect(sha256(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
