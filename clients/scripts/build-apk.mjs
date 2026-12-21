// Builds a signed release APK into dist/. Creates the signing key on first run
// (clients/dalab-release.keystore + clients/signing.local.env, both kept out of git).
// Keep both files: updates of the app must be signed with the same key.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const keystore = path.join(root, 'dalab-release.keystore');
const envFile = path.join(root, 'signing.local.env');
const alias = 'dalab';

if (!existsSync(keystore)) {
  const pass = randomBytes(18).toString('base64url');
  execFileSync('keytool', [
    '-genkeypair', '-v', '-keystore', keystore, '-alias', alias, '-keyalg', 'RSA', '-keysize', '2048',
    '-validity', '10000', '-storepass', pass, '-keypass', pass, '-dname', 'CN=D.A. Lab, O=D.A. Lab, C=UA',
  ], { stdio: 'ignore' });
  writeFileSync(envFile, `DALAB_STORE_PASSWORD=${pass}\nDALAB_KEY_PASSWORD=${pass}\n`);
  console.log('Created signing key: dalab-release.keystore (keep it with signing.local.env)');
}
const env = Object.fromEntries(
  readFileSync(envFile, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => l.split(/=(.*)/s).slice(0, 2)),
);

const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const gradlew = path.join(root, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
execFileSync(gradlew, [
  'assembleRelease', '--no-daemon', '-q',
  `-PDALAB_KEYSTORE=${keystore}`, `-PDALAB_KEY_ALIAS=${alias}`,
  `-PDALAB_STORE_PASSWORD=${env.DALAB_STORE_PASSWORD}`, `-PDALAB_KEY_PASSWORD=${env.DALAB_KEY_PASSWORD}`,
], { cwd: path.join(root, 'android'), stdio: 'inherit', shell: process.platform === 'win32' });

mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', `DA-Lab-${version}.apk`);
copyFileSync(path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), out);
console.log('APK:', out);
