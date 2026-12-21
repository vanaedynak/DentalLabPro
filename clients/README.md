# D.A. Lab — установщики для Windows и Android

Обе программы открывают живой сайт https://vanaedynak.github.io/DentalLabPro/,
поэтому обновления сайта сразу попадают в программы, переустанавливать не нужно.
Без интернета показывается страница «Немає з'єднання» с кнопкой «Спробувати ще раз».

Сборка (из папки `clients`, один раз `npm install`):

- Windows: `npm run win` → `dist/DA-Lab-Setup-<версия>.exe`
- Android: `npm run android` → `dist/DA-Lab-<версия>.apk` (нужны Android SDK и JDK 21)

Подпись APK: `dalab-release.keystore` и `signing.local.env` создаются при первой сборке
и не попадают в git. Их надо хранить: новую версию APK можно поставить поверх старой
только с тем же ключом. Версия берётся из `package.json` (для Android ещё `versionCode`
в `android/app/build.gradle`).
