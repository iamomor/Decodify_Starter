import { settings } from '@/systems/Settings';
import { StreetAudio, mixChannels } from './StreetAudio';
import { language, setLanguage, t, th } from './localization';
import { hintMode } from './inputHints';
import { chapterPreferences, setChapterPreference } from './preferences';
import { cycleDifficulty, getDifficulty, setDifficulty, difficultyModes } from './difficulty';

/** Shared functional settings; does not own or resume the underlying scene. */
export function settingsView(
  audio: StreetAudio,
  redraw: (languageChanged?: boolean) => void,
  allowDifficulty = true,
): HTMLDivElement {
  // Fieldsets have special intrinsic sizing that can paint past a flex scroll
  // boundary on phones. Keep the semantic fieldsets inside a normal scroller.
  const root = document.createElement('div');
  root.className = 'khadok-settings';
  // Settings are rebuilt on toggles and language changes. Keep the selected
  // control under the same thumb instead of returning to the first slider.
  const refresh = (languageChanged = false) => {
    const index = [...root.querySelectorAll('button')].findIndex(b => b === document.activeElement);
    const scroller = root.closest('.khadok-menu') ?? root;
    const offset = scroller.scrollTop;
    redraw(languageChanged);
    const next = document.querySelector<HTMLElement>('.khadok-settings');
    if (!next) return;
    (next.closest('.khadok-menu') ?? next).scrollTop = offset;
    if (index >= 0) next.querySelectorAll('button')[index]?.focus({ preventScroll: true });
  };
  root.setAttribute('aria-label', t('settingsIntro'));
  const section = (title: string) => {
    const group = document.createElement('fieldset'),
      legend = document.createElement('legend');
    legend.textContent = title;
    group.append(legend);
    group.className = 'khadok-setting-card';
    root.append(group);
    return group;
  };
  const toggle = (group: HTMLElement, label: string, checked: boolean, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label + ' · ' + t(checked ? 'stateOn' : 'stateOff');
    b.setAttribute('aria-pressed', String(checked));
    b.className = 'khadok-setting-toggle';
    b.onclick = run;
    group.append(b);
  };
  const sound = section(t('audioSettings'));
  for (const channel of mixChannels) {
    const label = document.createElement('label');
    label.textContent = t(channel);
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.setAttribute('aria-label', t(channel));
    slider.value = String(Math.round(audio.getLevel(channel) * 100));
    const output = document.createElement('output');
    output.textContent = slider.value + '%';
    slider.setAttribute('aria-valuetext', output.textContent);
    slider.oninput = () => {
      audio.setLevel(channel, Number(slider.value) / 100);
      output.textContent = slider.value + '%';
      slider.setAttribute('aria-valuetext', output.textContent);
    };
    label.append(slider, output);
    sound.append(label);
  }
  toggle(sound, t('masterMute'), settings.muted, () => {
    settings.toggleMute();
    refresh();
  });
  const accessibility = section(t('accessibilitySettings')),
    prefs = chapterPreferences();
  toggle(accessibility, t('reduce'), settings.reducedFx, () => {
    settings.toggleReducedFx();
    refresh();
  });
  for (const [key, label] of [
    ['effects', 'visualEffects'],
    ['captions', 'ambientCaptions'],
    ['assisted', 'timingAssist'],
  ] as const)
    toggle(accessibility, t(label), prefs[key], () => {
      setChapterPreference(key, !prefs[key]);
      refresh();
    });
  const help = document.createElement('p');
  help.textContent = t('essentialCaptions');
  accessibility.append(help);
  const languages = section(t('language'));
  const lang = document.createElement('button');
  lang.type = 'button';
  lang.lang = language === 'bn' ? 'en' : 'bn';
  lang.textContent = language === 'bn' ? 'English' : 'বাংলা';
  lang.setAttribute('aria-label', t('language') + ': ' + lang.textContent);
  lang.onclick = () => {
    setLanguage(language === 'bn' ? 'en' : 'bn');
    refresh(true);
  };
  languages.append(lang);
  if (allowDifficulty) {
    const difficulty = document.createElement('button');
    difficulty.type = 'button';
    difficulty.textContent = t('difficulty', { mode: t(getDifficulty()) });
    difficulty.onclick = () => {
      cycleDifficulty();
      refresh();
    };
    languages.append(difficulty);
    const choices = document.createElement('div');
    choices.className = 'khadok-difficulty-choices';
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', t('difficultyOptions'));
    for (const mode of difficultyModes) {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.textContent = t(mode);
      choice.setAttribute('aria-pressed', String(getDifficulty() === mode));
      choice.onclick = () => {
        setDifficulty(mode);
        refresh();
      };
      choices.append(choice);
    }
    languages.append(choices);
  }
  const controls = section(t('movement'));
  const text = document.createElement('p');
  text.textContent = [
    ...(hintMode() === 'touch'
      ? [t('tutorialTouch'), t('tutorialTap')]
      : [t('tutorialMove'), t('tutorialJump'), t('tutorialTalk')]),
    th('settingsControls'),
    th('settingsAbilityControls'),
  ].join(' ');
  controls.append(text);
  return root;
}
