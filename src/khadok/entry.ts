import { reloadChapter } from './sceneHandoff';
import type Phaser from 'phaser';
import { settings } from '@/systems/Settings';
import { SCENES } from '@/config/game';
import { KHADOK_SCENE, LOBBY_SCENE } from './campaign';
import { STAIR_SCENE } from './stairCourse';
import { LIFT_SCENE } from './liftState';
import { KITCHEN_SCENE } from './kitchenState';
import { readLobbyCheckpoint, lobbyStorage } from './lobbyState';
import { language, setLanguage, t } from './localization';
import { cycleDifficulty, getDifficulty } from './difficulty';
import { khadokProgress } from './progress';
import { readStreetCheckpoint, writeStreetCheckpoint, type StreetCheckpoint } from './streetState';
import { marketCoverBackground } from './artAssets';
import './khadok.css';
import './definitive.css';
import './mobile.css';
import './stage.css';
import {
  installStageService,
  needsRotateGate,
  requestPlayDisplay,
  rotateGateDismissed,
  showRotateGate,
} from './stage';
import { settingsView } from './settingsView';
import { StreetAudio } from './StreetAudio';
import { chapterTwoPreview } from './developmentPreview';
import { saveTransferView } from './saveTransferView';
import { forgetStreetCheckpoint } from './streetState';
import { enterPartTwo } from './partTwoEntry';
import { sessionRecapLog } from './dialogueAdvance';

export function mountKhadokEntry(title: Phaser.Scene): void {
  installStageService();
  const menuAudio = new StreetAudio();
  const updateMusic = () => menuAudio.sync('intro');
  title.events.on('update', updateMusic);
  title.events.once('shutdown', () => {
    title.events.off('update', updateMusic);
    menuAudio.destroy();
  });
  const host = document.getElementById('game');
  if (!host) return;
  const menu = document.createElement('main');
  menu.className = 'khadok-menu';
  menu.setAttribute('aria-label', t('title'));
  menu.lang = language;
  menu.style.setProperty('--khadok-cover', marketCoverBackground);
  let opening = false;
  let displayGatePromise: Promise<void> | null = null;
  // Landscape-first: on the first Play tap, await the actual fullscreen /
  // landscape-lock outcome before launching, so a late rotation cannot flip
  // orientation after the scene starts (which pauses it) and a denied or
  // unsupported request still gets the designed rotate gate once. The gate
  // always resolves — rotate, or tap the portrait escape — never traps.
  function displayGate(): Promise<void> {
    displayGatePromise ??= (async () => {
      const outcome = await requestPlayDisplay().catch(() => 'denied' as const);
      if (needsRotateGate(outcome) && !rotateGateDismissed()) {
        await new Promise<void>((resolve) =>
          showRotateGate(
            { title: t('rotateTitle'), body: t('rotateBody'), portrait: t('rotatePortrait') },
            resolve,
          ),
        );
      }
    })();
    return displayGatePromise;
  }
  async function launchPartTwo() {
    if (opening || !khadokProgress.rooftopReached) return;
    opening = true;
    await displayGate();
    try {
      await enterPartTwo(title);
    } catch (error) {
      opening = false;
      setStatus(t('loadError'));
      status.append(button(t('retry'), () => reloadChapter('KhadokPartTwo')));
    }
  }
  const loading = document.createElement('section');
  loading.className = 'khadok-loading';
  loading.lang = language;
  loading.style.setProperty('--khadok-cover', marketCoverBackground);
  const loadingTitle = document.createElement('h1');
  const loadingChapter = document.createElement('p');
  const loadingMessage = document.createElement('p');
  loadingMessage.setAttribute('role', 'status');
  const progress = document.createElement('progress');
  progress.max = 1;
  loading.append(loadingTitle, loadingChapter, loadingMessage, progress);

  async function launch(
    checkpoint?: StreetCheckpoint,
    chapter: 1 | 2 | 3 | 4 | 5 = 1,
  ): Promise<void> {
    khadokProgress.refresh();
    if (
      opening ||
      (chapter === 2 && !khadokProgress.echoMeow) ||
      (chapter === 3 && !khadokProgress.pounce) ||
      (chapter === 4 && !khadokProgress.liftUnlocked) ||
      (chapter === 5 && !khadokProgress.kitchenUnlocked)
    )
      return;
    opening = true;
    await displayGate();
    loading.lang = language;
    loadingTitle.textContent = t('title');
    loadingChapter.textContent = t(
      chapter === 5
        ? 'chapterFive'
        : chapter === 4
          ? 'chapterFour'
          : chapter === 3
            ? 'chapterThree'
            : chapter === 2
              ? 'chapterTwo'
              : 'chapter',
    );
    loadingMessage.textContent = t('loading');
    progress.setAttribute('aria-label', t('loading'));
    progress.removeAttribute('value');
    const content = menu.querySelector<HTMLElement>('.khadok-menu-content');
    if (content) content.inert = true;
    menu.append(loading);
    try {
      const [Scene] = await Promise.all([
        chapter === 5
          ? import('./KitchenScene').then((module) => module.KitchenScene)
          : chapter === 4
            ? import('./LiftScene').then((module) => module.LiftScene)
            : chapter === 3
              ? import('./StairScene').then((module) => module.StairScene)
              : chapter === 2
                ? import('./LobbyScene').then((module) => module.LobbyScene)
                : import('./KhadokScene').then((module) => module.KhadokScene),
        language === 'bn'
          ? document.fonts.load('600 16px "Noto Sans Bengali"', 'মিমো')
          : Promise.resolve(),
      ]);
      if (!title.scene.isActive()) return;
      const manager = title.scene.manager;
      const key =
        chapter === 5
          ? KITCHEN_SCENE
          : chapter === 4
            ? LIFT_SCENE
            : chapter === 3
              ? STAIR_SCENE
              : chapter === 2
                ? LOBBY_SCENE
                : KHADOK_SCENE;
      if (chapter === 5) khadokProgress.beginKitchen();
      if (chapter === 4) khadokProgress.beginLift();
      if (!manager.keys[key]) manager.add(key, Scene);
      if (chapter === 1 && !checkpoint) {
        // Start-over/new campaign without refresh: recap is scoped to
        // the run, so the previous run's dialogue is cleared here.
        // Resume/checkpoint and later-chapter launches keep it.
        sessionRecapLog.clear();
        writeStreetCheckpoint(null);
      }
      menu.parentElement?.append(loading);
      manager.getScene(key).events.once('shutdown', () => loading.remove());
      title.scene.start(key, { checkpoint, loading: { element: loading, progress } });
    } catch (error) {
      console.error(error);
      opening = false;
      loading.remove();
      setStatus(t('loadError'));
      if (content) content.inert = false;
      status.append(
        ' ',
        button(t('retry'), () => {
          const retry = new URL(location.href);
          retry.searchParams.set(
            'khadok-retry',
            chapter === 5
              ? 'kitchen'
              : chapter === 4
                ? 'lift'
                : chapter === 3
                  ? 'stairs'
                  : chapter === 2
                    ? 'lobby'
                    : checkpoint
                      ? 'resume'
                      : 'new',
          );
          location.replace(retry);
        }),
      );
    }
  }

  function button(label: string, action: () => void): HTMLButtonElement {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = label;
    item.addEventListener('click', action);
    return item;
  }

  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.hidden = true;
  function setStatus(message: string): void {
    status.textContent = message;
    status.hidden = false;
  }

  function show(section: 'home' | 'chapters' | 'settings' | 'credits', focus = true): void {
    khadokProgress.refresh();
    const newSection = menu.dataset.section !== section;
    menu.dataset.section = section;
    const content = document.createElement('div');
    content.className = 'khadok-menu-content';
    const heading = document.createElement('h1');
    const subtitle = document.createElement('p');
    const actions = document.createElement('nav');
    actions.setAttribute('aria-label', t('menu'));
    if (section === 'home') {
      heading.textContent = t('title');
      subtitle.textContent = t('chapter');
      const checkpoint = readStreetCheckpoint();
      const resume = button(t('resumeGame'), () => {
        if (khadokProgress.partTwo) {
          void launchPartTwo();
          return;
        }
        if (khadokProgress.kitchenUnlocked && khadokProgress.kitchen) {
          void launch(undefined, 5);
          return;
        }
        if (khadokProgress.liftUnlocked && khadokProgress.lift) {
          void launch(undefined, 4);
          return;
        }
        if (khadokProgress.pounce && khadokProgress.stairs) {
          void launch(undefined, 3);
          return;
        }
        if (
          khadokProgress.pendingPortal ||
          (khadokProgress.echoMeow && readLobbyCheckpoint(lobbyStorage()))
        )
          void launch(undefined, 2);
        else if (checkpoint) void launch(checkpoint);
        else if (khadokProgress.echoMeow) void launch(undefined, 2);
        else show('chapters');
      });
      resume.disabled = !checkpoint && !khadokProgress.echoMeow;
      // Single journey entry: this button opens chapter select (resume /
      // start over / play chapter / locked chapters) in every save state.
      // A separate Chapters button duplicated this exact output.
      const newGame = button(t('newGame'), () => {
        show('chapters');
        if (checkpoint) setStatus(t('startOverPrompt'));
      });
      actions.append(
        newGame,
        resume,
        button(t('settings'), () => show('settings')),
        button(t('credits'), () => show('credits')),
        button(t('fullscreen'), () => {
          if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
          else if (document.documentElement.dataset.input === 'coarse')
            void requestPlayDisplay();
          else void document.documentElement.requestFullscreen?.().catch(() => {});
        }),
      );
    } else {
      heading.textContent = {
        chapters: t('chapters'),
        settings: t('settings'),
        credits: t('credits'),
      }[section];
      if (section === 'chapters') {
        subtitle.textContent = t('chapterProgressionHelp');
        const checkpoint = readStreetCheckpoint();
        if (checkpoint)
          actions.append(button(t('resumeCheckpoint'), () => void launch(checkpoint)));
        actions.append(button(checkpoint ? t('startOver') : t('playChapter'), () => void launch()));
        const lobby = button(
          t(khadokProgress.echoMeow ? 'playChapterTwo' : 'lockedChapterTwo'),
          () => void launch(undefined, 2),
        );
        lobby.disabled = !khadokProgress.echoMeow;
        actions.append(lobby);
        const stairs = button(t('playChapterThree'), () => void launch(undefined, 3));
        stairs.disabled = !khadokProgress.pounce;
        actions.append(stairs);
        const lift = button(t('playChapterFour'), () => void launch(undefined, 4));
        lift.disabled = !khadokProgress.liftUnlocked;
        actions.append(lift);
        const kitchen = button(t('playChapterFive'), () => void launch(undefined, 5));
        kitchen.disabled = !khadokProgress.kitchenUnlocked;
        actions.append(kitchen);
        const runner = button(t('partTwoPlay'), () => void launchPartTwo());
        runner.disabled = !khadokProgress.rooftopReached;
        actions.append(runner);
        for (const button of [lobby, stairs, lift, kitchen, runner]) {
          button.dataset.locked = String(button.disabled);
          if (button.disabled) {
            button.title = t('chapterLockedHint');
            button.setAttribute('aria-description', t('chapterLockedHint'));
            const lock = document.createElement('span');
            lock.className = 'khadok-chapter-lock';
            lock.textContent = '🔒 ';
            lock.setAttribute('aria-hidden', 'true');
            button.prepend(lock);
          }
        }
      }
      if (section === 'settings') {
        const view = settingsView(menuAudio, () => {
          menu.lang = language;
          menu.setAttribute('aria-label', t('title'));
          show('settings');
        });
        view.append(
          saveTransferView(() => {
            forgetStreetCheckpoint();
            khadokProgress.refresh();
          }),
        );
        content.append(view);
      }
      if (section === 'credits') {
        subtitle.textContent = t('creditIntro');
        const credits = document.createElement('section');
        credits.className = 'khadok-credits';
        credits.lang = 'en';
        for (const [label, names] of [
          ['A Work from Team', ['WeCantCode']],
          ['Developed by', ['Md. Iftee Raiyan']],
          ['Alongside', ['Mohd. Omor Faruk', 'Ahnaf Chowdhury', 'Apurbo Kumar Shill']],
        ] as const) {
          const block = document.createElement('div');
          block.className = 'khadok-credit-group';
          const role = document.createElement('p');
          role.className = 'khadok-credit-label';
          role.textContent = label;
          block.append(role);
          for (const name of names) {
            const person = document.createElement('h2');
            person.textContent = name;
            block.append(person);
          }
          credits.append(block);
        }
        const affiliation = document.createElement('p');
        affiliation.className = 'khadok-credit-affiliation';
        for (const line of [
          'Department of Computer Science and Engineering',
          'East West University',
          'Bangladesh',
        ]) {
          const span = document.createElement('span');
          span.textContent = line;
          affiliation.append(span);
        }
        credits.append(affiliation);
        const legal = document.createElement('details');
        const label = document.createElement('summary');
        label.textContent = t('acknowledgments');
        const notice = document.createElement('p');
        notice.textContent = t('thirdPartyNotice');
        const link = document.createElement('a');
        link.href = 'THIRD_PARTY_NOTICES.txt';
        link.textContent = t('licenseNotices');
        link.target = '_blank';
        link.rel = 'noopener';
        legal.append(label, notice, link);
        credits.append(legal);
        content.append(credits);
      }
      actions.append(button(t('back'), () => show('home')));
    }
    status.hidden = true;
    content.prepend(heading, subtitle);
    content.append(actions, status);
    menu.replaceChildren(content);
    if (newSection) menu.scrollTop = 0;
    if (focus) {
      if (section === 'settings' || section === 'credits') {
        // Focusing the (below-the-fold) Back button made Enter exit settings
        // immediately and left focus invisible. Land on the heading instead.
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      } else {
        actions
          .querySelector<HTMLButtonElement>('button:not([disabled])')
          ?.focus({ preventScroll: true });
      }
    }
  }

  menu.addEventListener('keydown', (event) => {
    event.stopPropagation();
  });
  host.append(menu);
  show('home');
  // Warm the likely next chapter chunk while the player reads the menu so
  // Play starts without a network wait. Skipped on Data Saver / 2G, and
  // failures are silent: launch() retries the import on tap as before.
  const connection = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  if (!connection?.saveData && !/2g/.test(connection?.effectiveType ?? '')) {
    const warm = () => {
      const next = khadokProgress.kitchenUnlocked
        ? import('./KitchenScene')
        : khadokProgress.liftUnlocked
          ? import('./LiftScene')
          : khadokProgress.pounce
            ? import('./StairScene')
            : khadokProgress.echoMeow
              ? import('./LobbyScene')
              : import('./KhadokScene');
      void next.catch(() => {});
    };
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 3000 });
    else setTimeout(warm, 1200);
  }
  if (chapterTwoPreview) requestAnimationFrame(() => void launch(undefined, 2));
  const retry = new URL(location.href);
  const pending = retry.searchParams.get('khadok-retry');
  if (pending === 'part-two') {
    retry.searchParams.delete('khadok-retry');
    history.replaceState(history.state, '', retry);
    requestAnimationFrame(() => void launchPartTwo());
  }
  if (
    pending === 'new' ||
    pending === 'resume' ||
    pending === 'lobby' ||
    pending === 'stairs' ||
    pending === 'lift' ||
    pending === 'kitchen'
  ) {
    retry.searchParams.delete('khadok-retry');
    history.replaceState(history.state, '', retry);
    requestAnimationFrame(
      () =>
        void launch(
          pending === 'resume' ? (readStreetCheckpoint() ?? undefined) : undefined,
          pending === 'kitchen'
            ? 5
            : pending === 'lift'
              ? 4
              : pending === 'stairs'
                ? 3
                : pending === 'lobby'
                  ? 2
                  : 1,
        ),
    );
  }
  title.events.once('shutdown', () => menu.remove());
}
