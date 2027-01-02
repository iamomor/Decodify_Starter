import {pauseFact} from './pauseFact';
import { settings } from '@/systems/Settings';
import { input } from '@/systems/InputManager';
import { language, recapTextFor, resolveRecapText, t, th } from './localization';
import { hintMode, installHintModeTracking, onHintModeChange } from './inputHints';
import {
  SKIP_HOLD_MS,
  SKIP_MAX_ADVANCES,
  dialogueAdvanceIndex,
  hasExplicitSkip,
  sessionRecapLog,
  shouldAdvanceKey,
  tapAdvanceAllowed,
  type ActionKind,
  type PanelKind,
  type PanelMeta,
} from './dialogueAdvance';
import { castPortraits, saifulExpressions } from './castAssets';
import type { MarketSpeaker } from './marketDialogue';
import { marketCoverBackground, marketElevation } from './artAssets';
import { chapterPreferences } from './preferences';
import type { RhythmPhase } from './RhythmLesson';
import {khadokProgress} from './progress';
import {getDifficulty} from './difficulty';
import {installBackGuard} from './stage';
import {
  CAPTION_DISPLAY_MS,
  CAPTION_MIN_DISPLAY_MS,
  CaptionQueue,
  captionDecision,
  captionReadingMs,
  objectiveChipLabel,
  objectiveNeedsExpand,
  textSurfaceVisibility,
  bubblePlacement,
  type BubbleAnchor,
  visibleTextSurfaceCount,
  type QueuedCaption,
  type TextSurfaceVisibility,
} from './textSurface';
import { SmartChip } from './smartChip';

type TouchIntent = 'left' | 'right' | 'jump';

export interface PanelAction {
  label: string;
  run: () => void;
  /**
   * Explicit action metadata (Step 3 review): classification never
   * depends on the translated label. Absent kind is safe — the
   * action can be clicked, but tap-advance/skip never run it.
   */
  kind?: ActionKind;
}

function button(action: PanelAction): HTMLButtonElement {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = action.label;
  control.addEventListener('click', action.run);
  return control;
}

export class StreetOverlay {
  readonly root = document.createElement('main');
  private readonly hud = document.createElement('header');
  private readonly touch = document.createElement('nav');
  private readonly panel = document.createElement('section');
  private readonly tutorial = document.createElement('p');
  private readonly talkPrompt: HTMLButtonElement;
  private talkTarget: string | undefined;
  private readonly streetFeedback = document.createElement('div');
  private readonly caption = document.createElement('p');
  private readonly objective = document.createElement('button');
  private readonly objectiveAnnouncer = document.createElement('p');
  private objectiveFullText = '';
  private objectiveSource?: { key: string; values?: Record<string, string | number> };
  private objectiveExpanded = false;
  private readonly smartChip = new SmartChip();
  private guidanceText = '';
  private guidancePlayer?: {x:number;y:number};
  private guidanceTarget?: {x:number;y:number};
  private chipNow = 0;
  private readonly ghostTrail = document.createElement('div');
  private tutorialDesired = false;
  private bossCueDesired = false;
  private currentCaption?: QueuedCaption;
  private readonly captionQueue = new CaptionQueue();
  private captionElapsedMs = 0;
  private appliedSurfaceKey = '';
  private appliedGuidanceKey = '';
  private readonly fish = document.createElement('span');
  private readonly lives = document.createElement('p');
  private readonly earnedFish = document.createElement('span');
  private fireButton?: HTMLButtonElement;
  private fireHeld=false;
  private fireAction?:()=>void;
  private scentButton?:HTMLButtonElement;
  private localFish = false;
  private readonly mode = document.createElement('span');
  private slideButton?:HTMLButtonElement;
  private slideProgress?:HTMLProgressElement;
  private vanishButton?:HTMLButtonElement;
  private readonly bossHud=document.createElement('section');
  private readonly bossLabel=document.createElement('span');
  private readonly bossProgress=document.createElement('progress');
  private readonly bossCue=document.createElement('p');
  private readonly beatFeedback = document.createElement('p');
  private readonly echoButton: HTMLButtonElement;
  private abilityButton?: HTMLButtonElement;
  private abilityProgress?: HTMLProgressElement;
  private readonly beat = document.createElement('p');
  private readonly beatButton = button({ label: t('tap'), run: () => {} });
  private readonly held = new Map<number, TouchIntent[]>();
  private readonly lifecycle = new AbortController();
  private readonly touchScreen = matchMedia('(any-pointer: coarse)');
  private captionTime = 0;
  private ambientTarget?: string;
  private exitAction?: () => void;
  // Step 3: current modal panel, for tap-advance / hold-skip / recap.
  private currentPanel?: {
    title: string;
    lines: string[];
    actions: PanelAction[];
    kind: PanelKind;
    advanceIndex: number;
    shownAt: number;
  };
  // Session-level log (module singleton): survives overlay recreation
  // across chapter/scene transitions; still session-only, no save key.
  private readonly recapLog = sessionRecapLog;
  private skipping = false;
  // Hold-to-skip timer lifecycle: owned by the overlay, cancelled on
  // panel close/change/destroy so it can never fire into a later
  // panel or scene.
  private holdSkipTimer?: ReturnType<typeof setTimeout>;
  private holdSkipButtonEl?: HTMLButtonElement;
  private holdSkipPointerId?: number;
  // Multi-touch guard: pointers currently down on the dialogue panel.
  // If a second finger lands while one is down, neither release may
  // tap-advance (palm/second-finger accidents, double-advance).
  private readonly panelPointers = new Set<number>();
  private panelMultiTouch = false;
  // Space pressed to advance dialogue: its release is swallowed at
  // window level even if that press closed the final panel, so the
  // keyup cannot jump or re-activate a control in gameplay.
  private spaceAdvanceArmed = false;
  private pauseArgs?: { title: string; lines: string[]; actions: PanelAction[] };
  private readonly beatPips = document.createElement('span');

  constructor(
    actions: { interact: PanelAction; hint: PanelAction; pause: PanelAction; echo: PanelAction },
    chapterTitle = t('chapter'),
    minimal = false,
  ) {
    installHintModeTracking();
    const stopHintTracking = onHintModeChange(() => this.refreshHintText());
    this.lifecycle.signal.addEventListener('abort', stopHintTracking);
    this.root.className = 'khadok-interface';
    this.root.classList.toggle('khadok-minimal', minimal);
    this.root.lang = language;
    this.root.style.setProperty('--khadok-cover', marketCoverBackground);
    this.root.style.setProperty('--khadok-opening-mimo', 'url(' + castPortraits.mimo + ')');
    for (const url of [castPortraits.mimo, castPortraits.saiful, castPortraits.localCat]) {
      const portrait = new Image();
      portrait.src = url;
    }
    this.root.style.setProperty('--khadok-street', 'url(' + marketElevation + ')');
    this.setBackdrop(marketElevation);
    this.root.setAttribute('aria-label', chapterTitle);
    this.root.addEventListener('keydown', (event) => {
      if (
        event.code !== 'Escape' && event.code !== 'KeyP' &&
        (event.target as HTMLElement).matches('button, input') &&
        (event.code === 'Space' ||
          event.code === 'Enter' ||
          (event.target as HTMLElement).matches('input'))
      ) {
        event.stopPropagation();
      }
    });
    const card = document.createElement('div');
    const title = document.createElement('h1');
    title.textContent = chapterTitle;
    this.hud.className = 'khadok-hud';
    this.objective.type = 'button';
    this.objective.className = 'khadok-objective-chip';
    this.objective.setAttribute('aria-expanded', 'false');
    // Chip taps are consumed completely (down, up and click) so they can
    // never leak into gameplay movement/jump/talk input. Keyboard use is
    // the native button behaviour (Enter/Space), focus ring in stage.css.
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend'] as const)
      this.objective.addEventListener(type, (event) => event.stopPropagation());
    const toggleObjectiveChip = () => {
      if (!objectiveNeedsExpand(this.objectiveFullText)) return;
      this.objectiveExpanded = !this.objectiveExpanded;
      this.renderObjectiveChip();
    };
    this.objective.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleObjectiveChip();
    });
    // Game input captures Space globally, which would swallow native
    // button activation; handle Enter/Space explicitly on the chip.
    this.objective.addEventListener('keydown', (event) => {
      if (event.code !== 'Space' && event.code !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) toggleObjectiveChip();
    });
    this.objective.addEventListener('keyup', (event) => {
      if (event.code !== 'Space' && event.code !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
    });
    // Objective changes are announced politely; the chip itself is not a
    // live region, so screen readers hear each change exactly once.
    this.objectiveAnnouncer.className = 'khadok-visually-hidden';
    this.objectiveAnnouncer.setAttribute('aria-live', 'polite');
    this.objectiveAnnouncer.setAttribute('aria-atomic', 'true');
    this.ghostTrail.className = 'khadok-ghost-trail';
    this.ghostTrail.setAttribute('aria-hidden','true');
    this.ghostTrail.hidden = true;
    this.ghostTrail.append(document.createElement('i'),document.createElement('i'),document.createElement('i'));
    this.caption.className = 'khadok-caption';
    this.caption.setAttribute('role', 'status');
    this.caption.hidden = true;
    // Manual caption advance: tapping the caption moves to the next
    // queued line (never triggers gameplay input behind it).
    this.caption.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (this.currentCaption?.bubble) { this.currentCaption = undefined; this.captionTime = 0; this.startNextCaption(); }
      else if (this.captionQueue.length > 0) this.startNextCaption();
    });
    this.fish.className = 'khadok-fish';
    this.tutorial.className = 'khadok-tutorial';
    this.tutorial.hidden = true;
    const keyboard = document.createElement('span');
    keyboard.className = 'khadok-keyboard-help';
    const touch = document.createElement('span');
    touch.className = 'khadok-touch-help';
    this.tutorial.append(keyboard, touch);
    this.renderTutorial();
    this.lives.className = 'khadok-lives';
    this.lives.hidden = true;
    this.lives.setAttribute('role', 'status');
    card.append(title, this.objective, this.ghostTrail, this.objectiveAnnouncer, this.fish, this.lives, this.tutorial);
    const stats=document.createElement('div');stats.className='khadok-campaign-stats';
    this.earnedFish.className='khadok-earned-fish';this.mode.className='khadok-mode';
    stats.append(this.earnedFish,this.mode);card.append(stats);
    const buttons = document.createElement('div');
    buttons.className = 'khadok-hud-actions';
    if (!minimal) buttons.append(button(actions.interact), button(actions.hint));
    const pause = button(actions.pause);
    pause.dataset.message = 'pause';
    buttons.append(pause);
    this.echoButton = button(actions.echo);
    this.echoButton.className='khadok-echo-action';
    this.echoButton.hidden = true;
    buttons.append(this.echoButton);
    this.hud.append(card, buttons);

    this.touch.className = 'khadok-touch';
    this.touch.setAttribute('aria-label', t('movement'));
    // Thumb clusters: direction under the left thumb, jump cluster under the
    // right. Diagonal jumps stay (single-thumb diagonal is a real feature;
    // chord input via the pointer map also works).
    const leftCluster = document.createElement('div');
    leftCluster.className = 'khadok-touch-cluster khadok-touch-left';
    leftCluster.append(
      this.touchButton('←', t('left'), 'left'),
      this.touchButton('→', t('right'), 'right'),
    );
    const rightCluster = document.createElement('div');
    rightCluster.className = 'khadok-touch-cluster khadok-touch-right';
    rightCluster.append(
      this.touchButton('↖', t('jumpLeft'), 'left', 'jump'),
      this.touchButton('↑', t('jump'), 'jump'),
      this.touchButton('↗', t('jumpRight'), 'right', 'jump'),
    );
    this.touch.append(leftCluster, rightCluster);

    window.addEventListener(
      'keyup',
      (event) => {
        if (event.code !== 'Space' || !this.spaceAdvanceArmed) return;
        this.spaceAdvanceArmed = false;
        event.preventDefault();
        event.stopPropagation();
      },
      { capture: true, signal: this.lifecycle.signal },
    );
    this.panel.className = 'khadok-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.hidden = true;
    this.installDialogueAdvance();
    this.beat.className = 'khadok-beat';
    this.beat.setAttribute('role', 'status');
    this.beat.setAttribute('aria-atomic', 'true');
    this.talkPrompt = button(actions.interact);
    this.talkPrompt.className = 'khadok-talk-prompt';
    this.talkPrompt.hidden = true;
    this.streetFeedback.className = 'khadok-street-feedback';
    this.streetFeedback.append(this.talkPrompt, this.caption);
    this.root.append(this.hud, this.touch, this.streetFeedback, this.panel);
    this.bossHud.className='khadok-boss-hud';this.bossHud.hidden=true;
    this.bossProgress.max=6;this.bossCue.setAttribute('role','status');
    this.bossCue.className='khadok-boss-cue';this.bossCue.hidden=true;
    this.bossHud.append(this.bossLabel,this.bossProgress);this.hud.append(this.bossHud,this.bossCue);
    document.getElementById('game')?.append(this.root);
    // A phone call, rotation or app switch can swallow the last pointerup.
    // Never toggle a pause panel closed, or discard an open question.
    const options = { signal: this.lifecycle.signal };
    const release = () => {
      this.clearMovement();
      input.releaseAll();
    };
    const interrupt = () => {
      release();
      if (this.panel.hidden && this.root.isConnected && !document.querySelector('.khadok-handoff'))
        actions.pause.run();
    };
    let portrait = innerHeight > innerWidth;
    window.addEventListener('resize', () => {
      const next = innerHeight > innerWidth;
      if (next === portrait) return;
      portrait = next;
      if (!this.touchScreen.matches && !this.root.classList.contains('khadok-kitchen')) return;
      if (this.root.dataset.quizRide === 'true') release();
      else interrupt();
    }, options);
    window.addEventListener('blur', release, options);
    // A reload also emits visibilitychange. Don't commit an in-flight parcel
    // as delivered when the browser is discarding the document.
    let leaving = false;
    window.addEventListener('pagehide', event => { leaving = !event.persisted; }, options);
    window.addEventListener('pageshow', () => { leaving = false; }, options);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !leaving) interrupt();
    }, options);
    // Android/browser Back pauses instead of exiting the game; a second
    // Back while paused leaves normally.
    const removeBackGuard = installBackGuard(
      () => !this.panel.hidden,
      () => interrupt(),
    );
    this.lifecycle.signal.addEventListener('abort', removeBackGuard);
    this.updateLives(3);this.updateCampaignStats();this.applyTextSurfaces();
  }

  groupKitchenSkills(): void {
    const dock = document.createElement('div');
    dock.className = 'khadok-skill-dock';
    for (const b of [this.abilityButton, this.slideButton, this.fireButton, this.vanishButton])
      if (b) dock.append(b);
    this.hud.querySelector('.khadok-hud-actions')?.append(dock);
  }

  setBackdrop(url: string) {
    this.root.style.setProperty('--scene-art', 'url("' + url + '")');
  }

  private skillLabel(b: HTMLButtonElement, label: string, compact: string) {
    const text = hintMode() === 'touch' ? compact : label;
    if (b.textContent !== text) b.textContent = text;
    if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
  }

  updateCampaignStats():void{
    if(this.scentButton){this.scentButton.hidden=!khadokProgress.scentSense;const scent=th('liftSenseAction');if(this.scentButton.textContent!==scent)this.scentButton.textContent=scent;}
    const fish=t(this.root.dataset.bossActive==='true'?'fishReserve':'earnedFish',{count:khadokProgress.snapshot.bestFish}),mode=t('difficulty',{mode:t(getDifficulty())});
    if(this.earnedFish.textContent!==fish)this.earnedFish.textContent=fish;
    const hidden = this.localFish || !khadokProgress.echoMeow;
    if (this.earnedFish.hidden !== hidden) this.earnedFish.hidden = hidden;
    if(this.mode.textContent!==mode)this.mode.textContent=mode;
  }
  addScent(run:()=>void):void{this.scentButton=button({label:th('liftSenseAction'),run});this.scentButton.hidden=!khadokProgress.scentSense;this.hud.querySelector('.khadok-hud-actions')?.append(this.scentButton);}
  addFishFire(run:()=>void):void {
    this.fireAction=run;
    this.fireButton=button({label:th('fishFire'),run:()=>{}});
    this.fireButton.onclick = event => { if (!event.detail) run(); };
    this.fireButton.className='khadok-fish-fire';this.fireButton.hidden=true;
    this.fireButton.addEventListener('pointerdown',event=>{
      event.preventDefault();this.fireHeld=true;
      this.fireButton!.setPointerCapture(event.pointerId);run();
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])
      this.fireButton.addEventListener(event,()=>{this.fireHeld=false;});
    this.hud.querySelector('.khadok-hud-actions')?.append(this.fireButton);
  }
  updateFishFire(active:boolean,cooldown:number):void {
    if(!this.fireButton)return;
    if (this.fireButton.hidden === active) this.fireButton.hidden = !active;
    if(!active)this.fireHeld=false;
    if (!active) return;
    const disabled = cooldown > 0 && !this.fireHeld;
    if (this.fireButton.disabled !== disabled) this.fireButton.disabled = disabled;
    const label=t(cooldown>0?'fishReturning':'fishFire');
    this.skillLabel(this.fireButton, label, t('touchFish'));
  }
  addSlidePunch(run:()=>void):void{
    this.slideButton=button({label:th('slideAction'),run:()=>{}});this.slideButton.className='khadok-slide-action';this.slideButton.hidden=true;
    this.slideButton.addEventListener('pointerdown',event=>{event.preventDefault();if(!this.slideButton?.disabled)run();});
    this.slideButton.addEventListener('click',event=>{if(event.detail===0)run();});
    this.slideProgress=document.createElement('progress');this.slideProgress.className='khadok-slide-progress';this.slideProgress.max=1200;this.slideProgress.hidden=true;
    this.slideProgress.setAttribute('aria-label',t('slideRecovery'));
    this.hud.querySelector('.khadok-hud-actions')?.append(this.slideButton,this.slideProgress);
  }
  updateSlidePunch(unlocked:boolean,cooldown:number):void{
    if(!this.slideButton||!this.slideProgress)return;
    if (this.slideButton.hidden === unlocked) this.slideButton.hidden=this.slideProgress.hidden=!unlocked;
    if (!unlocked) return;
    if (this.slideButton.disabled !== (cooldown > 0)) this.slideButton.disabled = cooldown > 0;
    this.skillLabel(this.slideButton,t(cooldown>0?'slideWait':'slideAction'),t('touchPunch'));
    if (this.slideProgress.value !== 1200-cooldown) this.slideProgress.value=1200-cooldown;
  }
  updateBoss(hp:number|undefined,cue=''):void{
    const active=String(hp!==undefined);if(this.root.dataset.bossActive!==active)this.root.dataset.bossActive=active;
    this.bossHud.hidden = hp === undefined;
    this.bossCueDesired = hp !== undefined;
    this.applyTextSurfaces();
    if(hp===undefined)return;
    const label=t('shaonHealth',{count:hp,total:6});if(this.bossLabel.textContent!==label)this.bossLabel.textContent=label;
    if(this.bossProgress.value!==hp)this.bossProgress.value=hp;
    if(this.bossProgress.getAttribute('aria-label')!==label)this.bossProgress.setAttribute('aria-label',label);
    if(this.bossCue.textContent!==cue)this.bossCue.textContent=cue;
  }
  showKnockout():void{
    this.root.dataset.bossKo='true';
    const badge=document.createElement('strong');badge.className='khadok-ko-title';badge.setAttribute('aria-label','K.O.');
    for(const [index,letter]of ['K','O'].entries()){const glyph=document.createElement('span');glyph.textContent=letter;glyph.style.setProperty('--ko-index',String(index));glyph.setAttribute('aria-hidden','true');badge.append(glyph);}
    const stage=document.createElement('div');stage.className='khadok-ko-stage';stage.setAttribute('aria-hidden','true');
    for(let i=0;i<9;i++){const ray=document.createElement('i');ray.style.setProperty('--ray',String(i));stage.append(ray);}
    const card=this.panel.querySelector('.khadok-card');card?.prepend(stage,badge);
    badge.querySelectorAll('span').forEach(glyph=>glyph.textContent+='.' );
    badge.classList.add('khadok-ko-impact');
    card?.querySelectorAll('.khadok-actions button').forEach(b=>{if(b.textContent===t('exitChallenge'))b.remove();});
    const paragraphs=card?.querySelectorAll(':scope > p');if(paragraphs&&paragraphs.length>2)paragraphs[paragraphs.length-1].remove();
  }

  showDeathCard():void {
    this.panel.dataset.defeat='true';
    const art=document.createElement('div');art.className='khadok-proof-life';art.setAttribute('aria-hidden','true');
    art.innerHTML='<svg viewBox="0 0 220 150"><path d="M52 126 Q35 90 45 55 L40 18 68 36 Q98 21 125 35 L151 18 145 58 Q161 81 150 125 L128 115 109 128 88 116 69 128Z" fill="#fff4db" stroke="#173e3e" stroke-width="4"/><path d="M67 66l15 13m0-13L67 79m43-13 15 13m0-13-15 13M85 95q12 13 25 0" stroke="#173e3e" stroke-width="4" fill="none"/><path d="M166 120q32-30 18-55" stroke="#f0b7a7" stroke-width="3" fill="none"/><ellipse cx="180" cy="44" rx="20" ry="27" fill="#f1acba"/><path d="M178 70l-6 8h12z" fill="#f1acba"/></svg>';
    this.panel.querySelector('.khadok-card')?.prepend(art);
  }

  private touchButton(glyph: string, label: string, ...intents: TouchIntent[]): HTMLButtonElement {
    const control = button({ label: glyph, run: () => {} });
    control.setAttribute('aria-label', label);
    control.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (this.held.has(event.pointerId)) return;
      control.setPointerCapture(event.pointerId);
      this.held.set(event.pointerId, intents);
      for (const intent of intents) input.setTouch(intent, true);
    });
    const release = (event: PointerEvent) => {
      if (!this.held.delete(event.pointerId)) return;
      for (const intent of intents) {
        if (![...this.held.values()].some((held) => held.includes(intent)))
          input.setTouch(intent, false);
      }
    };
    control.addEventListener('pointerup', release);
    control.addEventListener('pointercancel', release);
    control.addEventListener('lostpointercapture', release);
    return control;
  }

  clearMovement(): void {
    this.fireHeld=false;
    for (const intents of this.held.values())
      for (const intent of intents) input.setTouch(intent, false);
    this.held.clear();
    input.clearTransient();
  }

  private renderTutorial(): void {
    const keyboard = this.tutorial.querySelector('.khadok-keyboard-help');
    const touch = this.tutorial.querySelector('.khadok-touch-help');
    if (keyboard)
      keyboard.textContent = [t('tutorialMove'), t('tutorialJump'), t('tutorialTalk')].join(' ');
    if (touch) touch.textContent = [t('tutorialTouch'), t('tutorialTap')].join(' ');
  }

  /**
   * Touch/keyboard switch (or language change): re-word every visible
   * instruction surface that came from a locale key. Tutorial and
   * prompt key glyphs swap in CSS via html[data-hint-mode]; skill
   * buttons re-label on their next per-frame update.
   */
  private refreshHintText(announceObjective = false): void {
    if (this.objectiveSource)
      this.setObjective(
        th(
          this.objectiveSource.key as Parameters<typeof th>[0],
          this.objectiveSource.values,
        ),
        // Input-mode switches only re-word the same task: update the
        // visible text and accessible label without re-announcing the
        // whole objective to screen readers. Language changes pass
        // announceObjective=true (intentional user action).
        announceObjective,
      );
    const resolve = (caption?: QueuedCaption) => {
      if (caption?.source)
        caption.text = th(
          caption.source.key as Parameters<typeof th>[0],
          caption.source.values,
        );
    };
    resolve(this.currentCaption);
    for (const queued of this.captionQueue.pending) resolve(queued);
    const tapHint = this.panel.querySelector('.khadok-tap-hint');
    if (tapHint) tapHint.textContent = t(hintMode() === 'touch' ? 'tapAdvance' : 'keyAdvance');
    if (this.currentCaption)
      this.caption.replaceChildren(
        this.currentCaption.portrait ? this.portrait(this.currentCaption.portrait) : '',
        this.currentCaption.text,
      );
  }

  setTutorialVisible(visible: boolean): void {
    this.tutorialDesired = visible;
    this.applyTextSurfaces();
  }

  setTalkTarget(target: 'saiful' | 'cat' | undefined): void {
    this.setInteractionPrompt(
      target ? t(target === 'saiful' ? 'talkSaiful' : 'talkCat') : undefined,
    );
  }

  setInteractionPrompt(target: string | undefined): void {
    if (target === this.talkTarget) return;
    this.talkTarget = target;
    if (target) {
      const key = document.createElement('kbd');
      key.textContent = t('talkKey');
      this.talkPrompt.replaceChildren(key, ' ' + target);
    }
    this.applyTextSurfaces();
  }

  setEchoAvailable(available: boolean): void {
    if (this.echoButton.hidden === available) this.echoButton.hidden = !available;
  }

  addPounce(run: () => void): void {
    this.abilityButton = button({ label: t('pounceAction'), run });
    this.abilityButton.className='khadok-pounce-action';
    this.abilityButton.hidden = true;
    this.abilityProgress = document.createElement('progress');
    this.abilityProgress.className='khadok-pounce-progress';
    this.abilityProgress.max = 950;
    this.abilityProgress.setAttribute('aria-label', t('pounceRecovery'));
    this.abilityProgress.hidden = true;
    this.hud.querySelector('.khadok-hud-actions')?.append(this.abilityButton, this.abilityProgress);
  }

  updatePounce(available: boolean, cooldown: number,readyLabel?:string): void {
    if (!this.abilityButton || !this.abilityProgress) return;
    if (this.abilityButton.hidden === available) this.abilityButton.hidden = this.abilityProgress.hidden = !available;
    if (!available) return;
    if (this.abilityButton.disabled !== (cooldown > 0)) this.abilityButton.disabled = cooldown > 0;
    const text = cooldown>0?t('pounceWait'):(readyLabel??t('pounceAction'));
    this.skillLabel(this.abilityButton,text,readyLabel ? t('touchSprint') : text);
    if (this.abilityProgress.value !== 950 - cooldown) this.abilityProgress.value = 950 - cooldown;
  }
  addVanish(run:()=>void){this.vanishButton=button({label:th('vanishAction'),run});this.vanishButton.className='khadok-vanish-action';this.vanishButton.hidden=true;this.hud.querySelector('.khadok-hud-actions')?.append(this.vanishButton);}
  updateVanish(unlocked:boolean,cooldown:number,active:boolean) {
    const b = this.vanishButton;
    if (!b) return;
    if (b.hidden === unlocked) b.hidden = !unlocked;
    if (!unlocked) return;
    const waiting = cooldown > 0 && !active;
    if (b.disabled !== waiting) b.disabled = waiting;
    const label = active ? t('vanishActive') : waiting
      ? t('vanishCountdown',{seconds:Math.ceil(cooldown/1000)}) : th('vanishAction');
    this.skillLabel(b,label,waiting ? label : t('touchVanish'));
    if (b.getAttribute('aria-pressed') !== String(active)) b.setAttribute('aria-pressed',String(active));
  }
  updateLadyDon(hp:number|undefined,cue=''){
    if(hp===undefined){if(this.root.dataset.bossActive==='true')this.updateBoss(undefined);return;}
    if(this.root.dataset.bossActive!=='true')this.root.dataset.bossActive='true';
    this.bossHud.hidden=false;
    this.bossCueDesired=true;
    this.applyTextSurfaces();
    if(this.bossProgress.max!==12)this.bossProgress.max=12;if(this.bossProgress.value!==hp)this.bossProgress.value=hp;const label=t('ladyHealth',{count:hp,total:12});if(this.bossLabel.textContent!==label){this.bossLabel.textContent=label;this.bossProgress.setAttribute('aria-label',label);}if(this.bossCue.textContent!==cue)this.bossCue.textContent=cue;
  }

  updateRhythmFeedback(text: string): void {
    this.beatFeedback.textContent = text;
  }

  /**
   * Objective from a locale key: instruction objectives re-word
   * themselves when the player switches between touch and keyboard.
   */
  updateObjectiveKey(
    key: Parameters<typeof th>[0],
    values?: Record<string, string | number>,
  ): void {
    this.objectiveSource = { key, values };
    this.setObjective(th(key, values));
  }

  updateObjective(text: string): void {
    this.objectiveSource = undefined;
    this.setObjective(text);
  }

  /**
   * announce=true for a task change (or intentional language change):
   * the live region speaks the new objective once. announce=false for
   * a wording-only change (touch/keyboard switch): chip text and
   * aria-label update silently, expanded state is kept, and the live
   * region is left untouched so hybrid-device players are not
   * interrupted with the same task again.
   */
  private setObjective(text: string, announce = true): void {
    if (text === this.objectiveFullText) return;
    this.objectiveFullText = text;
    if (announce) { this.objectiveExpanded = false; this.smartChip.objectiveChanged(this.chipNow); }
    this.renderObjectiveChip();
    if (text && announce) {
      // Clear first so a repeated objective is still announced.
      this.objectiveAnnouncer.textContent = '';
      requestAnimationFrame(() => {
        if (this.objectiveFullText === text) this.objectiveAnnouncer.textContent = text;
      });
    }
  }

  private renderObjectiveChip(): void {
    const full = this.objectiveFullText;
    const label = this.objectiveExpanded ? full : objectiveChipLabel(full);
    const text = full ? '◎ ' + label + this.guidanceText : '';
    if (this.objective.textContent !== text) this.objective.textContent = text;
    if (this.objective.getAttribute('aria-expanded') !== String(this.objectiveExpanded))
      this.objective.setAttribute('aria-expanded', String(this.objectiveExpanded));
    if (this.objective.getAttribute('aria-label') !== full)
      this.objective.setAttribute('aria-label', full);
    const expandable = String(objectiveNeedsExpand(full));
    if (this.objective.dataset.expandable !== expandable)
      this.objective.dataset.expandable = expandable;
    this.applyTextSurfaces();
  }


  /** Step 6: scenes report positions each frame; unknown target = no arrow. */
  updateGuidance(player?: {x:number;y:number}, target?: {x:number;y:number}): void {
    this.guidancePlayer = player; this.guidanceTarget = target;
    this.applyGuidance();
  }
  noteObjectiveProgress(): void { this.smartChip.noteProgress(this.chipNow); this.applyGuidance(); }
  private applyGuidance(): void {
    const g = this.smartChip.update(this.chipNow, this.guidancePlayer, this.guidanceTarget);
    const next = g.arrow ? ` ${g.arrow} ${g.distanceM}${t('chipDistanceUnit')}` : '';
    const faded = g.faded && !this.objectiveExpanded;
    if (next !== this.guidanceText) { this.guidanceText = next; this.renderObjectiveChip(); }
    // Guidance is reported every frame; only touch the DOM on real change
    // so steady movement does not force style recalculation each frame.
    const guidanceState = (g.arrow ? 'on' : 'off') + '|' + g.hint + '|' + faded + '|' + g.arrow;
    if (guidanceState !== this.appliedGuidanceKey) {
      this.appliedGuidanceKey = guidanceState;
      this.objective.dataset.guidance = g.arrow ? 'on' : 'off';
      this.objective.dataset.hint = g.hint;
      this.objective.classList.toggle('khadok-chip-faded', faded);
      this.objective.classList.toggle('khadok-chip-pulse', g.hint !== 'none');
      this.ghostTrail.dataset.dir = g.arrow;
    }
    const trail = g.hint === 'trail' && !this.objective.hidden;
    if (this.ghostTrail.hidden === trail) this.ghostTrail.hidden = !trail;
  }

  /**
   * Single policy source: textSurfaceVisibility() decides, this method
   * only applies the result to the DOM. CSS styles these states; it
   * never hides or shows a dialogue-related surface on its own.
   */
  private applyTextSurfaces(): TextSurfaceVisibility {
    const visibility = textSurfaceVisibility({
      panelOpen: !this.panel.hidden,
      objectiveActive: this.objectiveFullText.length > 0,
      objectiveSuppressed:
        this.root.dataset.quizRide === 'true' ||
        (this.root.classList.contains('khadok-kitchen') &&
          ['fight', 'door', 'cornered', 'rescue'].includes(
            this.root.dataset.kitchenPhase ?? '',
          )),
      captionActive: this.currentCaption !== undefined && !this.currentCaption.bubble,
      bubbleActive: this.currentCaption?.bubble === true,
      promptActive: this.talkTarget !== undefined,
      tutorialActive: this.tutorialDesired,
      bossCueActive: this.bossCueDesired,
    });
    const key = JSON.stringify(visibility);
    if (key !== this.appliedSurfaceKey) {
      this.appliedSurfaceKey = key;
      this.objective.hidden = !visibility.objectiveChip;
      this.caption.hidden = !visibility.caption;
      this.talkPrompt.hidden = !visibility.prompt;
      this.tutorial.hidden = !visibility.tutorial;
      this.bossCue.hidden = !visibility.bossCue;
      this.root.dataset.textSurfaces = String(visibleTextSurfaceCount(visibility));
      this.root.dataset.dialogueOpen = String(visibility.panel);
    }
    return visibility;
  }

  updateFish(count: number, total: number): void {
    this.localFish=true;
    const label = t('fish', { count, total });
    if (this.fish.textContent !== label) this.fish.textContent = label;
  }

  updateCollectibles(label: string): void {
    if (this.fish.textContent !== label) this.fish.textContent = label;
  }

  private livesKey = '';
  updateLives(remaining: number, total = 3): void {
    const key = remaining + '/' + total + '/' + language;
    if (key === this.livesKey && !this.lives.hidden) return;
    this.livesKey = key;
    this.lives.hidden = false;
    this.lives.setAttribute('aria-label', t('livesRemaining', { count: remaining, total }));
    const icons = Array.from({ length: total }, (_, index) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.dataset.filled = String(index < remaining);
      const path = document.createElementNS(svg.namespaceURI, 'path');
      path.setAttribute('d', 'M12 21 3.5 12.5C-3 5.5 6-2 12 5c6-7 15 0.5 8.5 7.5Z');
      svg.append(path); return svg;
    });
    const label = document.createElement('span');
    label.textContent = t('livesRemaining', { count: remaining, total });
    this.lives.replaceChildren(...icons, label);
  }

  /**
   * Protected caption (story, task, hint, feedback). Never silently
   * discarded: behind an open panel or a caption already showing it
   * queues and is displayed in order.
   */
  say(text: string, portrait?: string): void {
    this.requestCaption({ text, portrait, kind: 'protected', remainingMs: captionReadingMs(text, language) });
  }

  /**
   * Essential narrative caption (Step 4B): queued in order, shown
   * for its full content-aware reading duration, never superseded,
   * and recorded once in Pause -> Recap.
   */
  sayEssential(text: string, recapTitle: string, portrait?: string): void {
    this.recapLog.recordCaption(recapTextFor(recapTitle), recapTextFor(text));
    this.requestCaption({
      text, portrait, kind: 'protected', essential: true,
      remainingMs: captionReadingMs(text, language),
    });
  }

  /** Protected instruction caption from a locale key (see updateObjectiveKey). */
  sayKey(
    key: Parameters<typeof th>[0],
    values?: Record<string, string | number>,
    portrait?: string,
  ): void {
    this.requestCaption({
      text: th(key, values),
      portrait,
      kind: 'protected',
      remainingMs: captionReadingMs(th(key, values), language),
      source: { key, values },
    });
  }

  /** Record an essential line in recap without showing a caption
   * (e.g. lift goal, persistently visible on the objective chip). */
  recordCaption(text: string, recapTitle: string): void {
    this.recapLog.recordCaption(recapTextFor(recapTitle), recapTextFor(text));
  }

  /** Drop a queued caption whose text a panel now presents. */
  dropQueuedCaption(text: string): void {
    const q = this.captionQueue as unknown as { items: QueuedCaption[] };
    q.items = q.items.filter((c) => c.text !== text);
    if (this.currentCaption?.text === text) this.clearCaption();
  }

  /** Explicit scene supersede: clears the showing caption only. */
  clearCaption(): void {
    this.currentCaption = undefined;
    this.captionTime = 0;
    this.captionElapsedMs = 0;
    this.ambientTarget = undefined;
    this.applyTextSurfaces();
  }

  /** Ambient bark: may drop rather than interrupt or go stale. */
  sayAmbient(text: string, target: string, portrait?: string, anchor?: BubbleAnchor): void {
    if (this.root.classList.contains('khadok-minimal') && !chapterPreferences().captions) return;
    const shown = this.requestCaption({
      text,
      portrait,
      kind: 'ambient',
      bubble: true,
      anchor,
      remainingMs: Math.min(CAPTION_DISPLAY_MS, captionReadingMs(text, language)),
    });
    if (shown) { this.ambientTarget = target; this.recapLog.recordCaption(recapTextFor(target), recapTextFor(text)); }
  }

  get canShowAmbient(): boolean {
    // Ambient may supersede a caption only after it has had a fair
    // on-screen window (the pre-Step-1 priority window), so protected
    // lines are never replaced before they can be read.
    return (
      this.panel.hidden &&
      this.captionQueue.length === 0 &&
      (!this.currentCaption || this.captionElapsedMs >= CAPTION_MIN_DISPLAY_MS)
    );
  }

  setAmbientTarget(target?: string): void {
    if (this.ambientTarget && this.ambientTarget !== target) {
      this.ambientTarget = undefined;
      if (this.currentCaption?.kind === 'ambient' && this.captionElapsedMs >= CAPTION_MIN_DISPLAY_MS) {
        this.currentCaption = undefined;
        this.captionTime = 0;
        this.captionElapsedMs = 0;
        this.startNextCaption();
      }
    }
  }

  private requestCaption(caption: QueuedCaption): boolean {
    if (caption.kind === 'protected' && this.panel.hidden &&
        this.currentCaption?.kind === 'ambient') {
      this.showCaption(caption);
      return true;
    }
    const decision = captionDecision(
      caption.kind,
      !this.panel.hidden,
      this.currentCaption !== undefined || this.captionQueue.length > 0,
      caption.essential === true,
      this.currentCaption?.essential === true,
    );
    if (decision === 'drop') return false;
    if (decision === 'queue') {
      this.captionQueue.enqueue(caption);
      return false;
    }
    this.showCaption(caption);
    return true;
  }

  private showCaption(caption: QueuedCaption): void {
    this.currentCaption = caption;
    this.captionTime = caption.remainingMs;
    this.captionElapsedMs = 0;
    if (caption.kind === 'protected') this.ambientTarget = undefined;
    this.caption.replaceChildren(
      caption.portrait ? this.portrait(caption.portrait) : '',
      caption.text,
    );
    const bubble = caption.bubble === true && caption.kind === 'ambient';
    this.caption.classList.toggle('khadok-bubble', bubble);
    this.caption.dataset.bubble = String(bubble);
    if (bubble) {
      const place = bubblePlacement(caption.anchor);
      this.caption.style.setProperty('--bubble-x', `${place.x * 100}%`);
      this.caption.style.setProperty('--bubble-y', `${place.y * 100}%`);
      this.caption.dataset.tail = place.tail;
    }
    this.applyTextSurfaces();
  }

  private startNextCaption(): void {
    const next = this.panel.hidden ? this.captionQueue.shift() : undefined;
    if (next) this.showCaption(next);
    else {
      this.currentCaption = undefined;
      this.captionTime = 0;
      this.captionElapsedMs = 0;
      this.applyTextSurfaces();
    }
  }

  /** Panel opening suspends a protected caption; ambient may drop. */
  private suspendCaptionForPanel(): void {
    if (this.currentCaption?.kind === 'protected')
      this.captionQueue.requeueFront({
        ...this.currentCaption,
        remainingMs: Math.max(this.captionTime, CAPTION_MIN_DISPLAY_MS),
      });
    this.currentCaption = undefined;
    this.captionTime = 0;
    this.captionElapsedMs = 0;
    this.ambientTarget = undefined;
  }

  tick(delta: number): void {
    this.chipNow += Math.min(delta, 100);
    if (this.panel.hidden) this.applyGuidance();
    if(this.fireHeld)this.fireAction?.();
    this.updateCampaignStats();
    if (
      this.ambientTarget &&
      this.root.classList.contains('khadok-minimal') &&
      !chapterPreferences().captions &&
      this.currentCaption?.kind === 'ambient'
    ) {
      this.currentCaption = undefined;
      this.captionTime = 0;
      this.captionElapsedMs = 0;
      this.ambientTarget = undefined;
    }
    // Policy is re-applied every tick so scene-driven state (quiz ride,
    // kitchen phase) is picked up; DOM writes happen only on change.
    const visibility = this.applyTextSurfaces();
    if (!this.currentCaption) {
      if (this.captionQueue.length > 0 && this.panel.hidden) this.startNextCaption();
      return;
    }
    // Timer pauses while the policy hides the caption, so protected
    // lines are never lost behind a prompt/boss cue or a panel.
    if (!visibility.caption) return;
    const step = Math.min(delta, 100);
    this.captionElapsedMs += step;
    this.captionTime -= step;
    if (
      this.captionTime <= 0 ||
      (this.captionQueue.length > 0 && this.captionElapsedMs >= CAPTION_MIN_DISPLAY_MS &&
        (!this.currentCaption.essential || !this.captionQueue.pending[0]?.essential))
    )
      this.startNextCaption();
  }

  setExitAction(action?: () => void): void {
    this.exitAction = action;
  }
  refreshLanguage(chapterTitle = t('chapter')): void {
    this.root.lang = language;
    this.root.setAttribute('aria-label', chapterTitle);
    const pause = this.hud.querySelector<HTMLButtonElement>('[data-message="pause"]');
    if (pause) pause.textContent = t('pause');
    this.echoButton.textContent = t('echo');
    this.touch.setAttribute('aria-label', t('movement'));
    const labels = ['left', 'right', 'jumpLeft', 'jump', 'jumpRight'] as const;
    this.touch
      .querySelectorAll('button')
      .forEach((button, index) => button.setAttribute('aria-label', t(labels[index])));
    this.abilityProgress?.setAttribute('aria-label', t('pounceRecovery'));
    this.renderTutorial();
    // Intentional language change: announce the objective once in the
    // new language so screen-reader players hear where they stand.
    this.refreshHintText(true);
    this.talkTarget = undefined;
    this.applyTextSurfaces();
  }
  setPanelPortrait(url: string): void {
    const image = this.panel.querySelector<HTMLImageElement>('.khadok-card > .khadok-portrait');
    if (image) image.src = url;
  }

  private portrait(url: string): HTMLImageElement {
    const image = document.createElement('img');
    image.alt = '';
    image.src = url;
    image.className = 'khadok-portrait';
    return image;
  }

  private encounterPortraits(speaker: MarketSpeaker, expression = 0): HTMLElement {
    const cast = document.createElement('div');
    cast.className = 'khadok-encounter-cast';
    for (const character of ['saiful', 'mimo'] as const) {
      const figure = document.createElement('figure');
      figure.dataset.active = String(character === speaker);
      const visual = document.createElement('div');
      visual.className = 'khadok-encounter-portrait';
      visual.dataset.character = character;
      visual.setAttribute('aria-hidden', 'true');
      visual.style.backgroundImage =
        'url(' +
        (character === 'saiful' ? saifulExpressions[expression] : castPortraits[character]) +
        ')';
      const name = document.createElement('figcaption');
      name.textContent = t(character === 'saiful' ? 'saiful' : 'speakerMimo');
      figure.append(visual, name);
      cast.append(figure);
    }
    return cast;
  }

  /**
   * Tap/click anywhere advances ONLY while a dialogue panel is active.
   * The complete touch (down, up, click) is consumed on the panel so it
   * can never reach movement/jump/talk/chip input underneath; the
   * 250ms open-lock stops the opening tap chaining into an advance.
   * Buttons/inputs inside the panel keep their own actions.
   */
  private installDialogueAdvance(): void {
    const consume = (event: Event) => {
      if (event instanceof PointerEvent) {
        if (event.type === 'pointerdown') {
          if (this.panelPointers.size > 0 && !this.panelPointers.has(event.pointerId))
            this.panelMultiTouch = true;
          this.panelPointers.add(event.pointerId);
        } else if (event.type === 'pointerup' || event.type === 'pointercancel') {
          this.panelPointers.delete(event.pointerId);
        }
      }
      if (this.panel.hidden || !this.currentPanel || this.currentPanel.advanceIndex < 0) return;
      if ((event.target as HTMLElement).closest('button, input, a, label')) return;
      // stopPropagation only: preventDefault here would suppress the
      // click that completes the tap. The panel covers the stage and
      // touch controls are inert, so nothing underneath can react.
      event.stopPropagation();
    };
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend'] as const)
      this.panel.addEventListener(type, consume);
    this.panel.addEventListener('click', (event) => {
      if (this.panelMultiTouch) {
        // Multi-touch gesture: no advance and no button activation
        // from any finger. Reset once every pointer is up so the
        // next clean single tap works.
        if (this.panelPointers.size === 0) this.panelMultiTouch = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const panel = this.currentPanel;
      if (this.panel.hidden || !panel || panel.advanceIndex < 0) return;
      if ((event.target as HTMLElement).closest('button, input, a, label')) return;
      event.preventDefault();
      event.stopPropagation();
      if (!tapAdvanceAllowed(panel.shownAt, performance.now())) return;
      panel.actions[panel.advanceIndex].run();
    });
    this.panel.addEventListener('keydown', (event) => {
      const panel = this.currentPanel;
      if (this.panel.hidden || !panel || panel.advanceIndex < 0) return;
      if (!shouldAdvanceKey(event)) return;
      const target = event.target as HTMLElement;
      const button = target.closest('button');
      // Focused non-advance controls keep native Space/Enter activation.
      if (button && button.dataset.dialogueAdvance !== 'true') return;
      if (target.closest('input, a')) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'Space') this.spaceAdvanceArmed = true;
      if (!tapAdvanceAllowed(panel.shownAt, performance.now())) return;
      panel.actions[panel.advanceIndex].run();
    });
    this.panel.addEventListener('keyup', (event) => {
      if (event.code !== 'Space') return;
      const panel = this.currentPanel;
      if (this.panel.hidden || !panel || panel.advanceIndex < 0) return;
      const button = (event.target as HTMLElement).closest('button');
      if (button && button.dataset.dialogueAdvance !== 'true') return;
      // Swallow the release so it cannot activate a button or jump.
      event.preventDefault();
      event.stopPropagation();
    });
  }

  /**
   * Deliberate skip: advance through the remaining dialogue panels of
   * this sequence, recording every skipped panel in the recap log.
   * Stops at gameplay (panel closes), any non-dialogue panel (quiz,
   * choice, task gate, pause — advanceIndex is -1 by metadata), or
   * the safety cap. Only explicit advance actions run, so required
   * tasks and rewards behind choice/task panels cannot be bypassed
   * or duplicated by skipping. Protected captions queued
   * behind panels are untouched and resume as before.
   */
  private skipDialogue(): void {
    if (this.skipping) return;
    this.skipping = true;
    let advanced = 0;
    try {
      while (
        !this.panel.hidden &&
        this.currentPanel &&
        this.currentPanel.advanceIndex >= 0 &&
        advanced < SKIP_MAX_ADVANCES
      ) {
        const panel = this.currentPanel;
        advanced += 1;
        panel.actions[panel.advanceIndex].run();
        if (this.currentPanel === panel) break; // scene did not move on
      }
    } finally {
      this.skipping = false;
    }
    if (advanced > 1 && this.panel.hidden) this.say(t('skippedRecap'));
  }

  /** Cancel any pending hold-to-skip (panel close/change/destroy). */
  private cancelHoldSkip(): void {
    if (this.holdSkipTimer) clearTimeout(this.holdSkipTimer);
    this.holdSkipTimer = undefined;
    this.holdSkipPointerId = undefined;
    this.holdSkipButtonEl?.classList.remove('khadok-holding');
    this.holdSkipButtonEl = undefined;
  }

  private holdSkipButton(): HTMLButtonElement {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'khadok-hold-skip';
    control.textContent = t('holdSkip');
    control.setAttribute('aria-label', t('holdSkip'));
    let held = false;
    const cancel = () => this.cancelHoldSkip();
    control.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      // A second finger on the hold button neither restarts nor
      // owns the hold; only the first pointer can complete/cancel it.
      if (this.holdSkipTimer) return;
      held = false;
      const panelAtPress = this.currentPanel;
      this.cancelHoldSkip();
      this.holdSkipPointerId = event.pointerId;
      this.holdSkipButtonEl = control;
      control.classList.add('khadok-holding');
      this.holdSkipTimer = setTimeout(() => {
        this.holdSkipTimer = undefined;
        // Fire only into the exact panel the hold started on.
        if (this.currentPanel !== panelAtPress || this.panel.hidden) return;
        held = true;
        cancel();
        this.skipDialogue();
      }, SKIP_HOLD_MS);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const)
      control.addEventListener(type, (event) => {
        event.stopPropagation();
        // Only the owning pointer's release cancels the hold; a
        // second finger lifting must not kill the first finger's hold.
        if (event.pointerId === this.holdSkipPointerId) cancel();
      });
    control.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      // Keyboard/screen-reader activation (detail 0) is deliberate by
      // definition; a short pointer tap must never skip.
      if (event.detail === 0 && !held) this.skipDialogue();
      held = false;
    });
    return control;
  }

  /**
   * Record story lines a scene-level skip jumps over (cinematics
   * without panels), so recap preserves the complete intended story.
   */
  recordSkippedStory(title: string, lines: string[]): void {
    this.recapLog.record(recapTextFor(title), lines.map(recapTextFor), true);
  }

  /** Pause recap: every seen/skipped dialogue line this session. */
  private showRecap(): void {
    // Re-render in the currently active language from stored keys.
    const lines = this.recapLog.displayLines(resolveRecapText);
    this.panel.dataset.recap = 'true';
    this.showPanel(
      t('recapTitle'),
      lines.length ? lines : [t('recapEmpty')],
      [
        {
          label: t('backToPause'),
          kind: 'blocked',
          run: () => {
            if (this.pauseArgs)
              this.showPanel(this.pauseArgs.title, this.pauseArgs.lines, this.pauseArgs.actions, {
                kind: 'system',
              });
          },
        },
      ],
      { kind: 'system' },
    );
  }


  showPanel(
    title: string,
    lines: string[],
    actions: PanelAction[],
    options?: {
      beat?: () => void;
      volume?: HTMLElement;
      content?: HTMLElement;
      shot?: number;
      reward?: boolean;
      portrait?: string;
      speaker?: MarketSpeaker;
      expression?: number;
      feastPortrait?: boolean;
      /**
       * Explicit panel kind. Absent means 'system': clickable, but
       * never tap-advanced or skipped through. Dialogue panels must
       * opt in with kind:'dialogue' plus one advance action.
       */
      kind?: PanelKind;
      /**
       * Story panels an explicit skip action jumps over without
       * showing. Recorded into recap as skipped when that action
       * runs, so opening skips preserve the complete intended story.
       */
      skipStory?: { title: string; lines: string[] }[];
    },
  ): void {
    // A new panel replaces the old: any pending hold-skip dies here.
    this.cancelHoldSkip();
    delete this.root.dataset.bossKo;
    delete this.panel.dataset.defeat;
    this.clearMovement();
    this.hud.inert = this.touch.inert = this.talkPrompt.inert = true;
    // Dialogue open = panel is the only text surface. The policy in
    // textSurface.ts decides; applyTextSurfaces() applies it to the DOM.
    // A protected caption is suspended and resumed after the panel.
    this.suspendCaptionForPanel();
    const card = document.createElement('div');
    card.className = 'khadok-card';
    this.panel.dataset.motion = String(!settings.reducedFx);
    this.panel.toggleAttribute('data-feast-portrait', options?.feastPortrait === true);
    const heading = document.createElement('h2');
    heading.id = 'khadok-panel-title';
    heading.textContent = title;
    this.panel.setAttribute('aria-labelledby', heading.id);
    card.append(heading);
    if (options?.speaker) card.append(this.encounterPortraits(options.speaker, options.expression));
    if (options?.speaker) {
      const subtitle = document.createElement('div');
      subtitle.className = 'khadok-encounter-copy';
      card.append(subtitle);
    }
    if (options?.portrait) card.append(this.portrait(options.portrait));
    const linesEl = document.createElement('div');
    linesEl.className = 'khadok-panel-lines';
    linesEl.id = 'khadok-panel-lines';
    for (const line of lines) {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      linesEl.append(paragraph);
    }
    (card.querySelector('.khadok-encounter-copy') ?? card).append(linesEl);
    // Screen readers announce title + story lines for the modal.
    this.panel.setAttribute('aria-describedby', linesEl.id);
    if (options?.beat) {
      this.beatButton.onclick = options.beat;
      this.beatFeedback.textContent = '';
      this.beatFeedback.setAttribute('role', 'status');
      this.beatPips.className = 'khadok-beat-pips';
      this.beatPips.setAttribute('aria-hidden', 'true');
      card.append(this.beatFeedback, this.beatPips, this.beat, this.beatButton);
    }
    if(title===t('paused'))card.append(pauseFact());
    if (options?.volume) card.append(options.volume);
    if (options?.content) card.append(options.content);
    const choices = document.createElement('div');
    choices.className = 'khadok-actions';
    const meta: PanelMeta = {
      kind: options?.kind,
      lineCount: lines.length,
      actionKinds: actions.map((action) => action.kind),
      hasContent: options?.content !== undefined,
      hasVolume: options?.volume !== undefined,
      hasBeat: options?.beat !== undefined,
    };
    const advanceIndex = dialogueAdvanceIndex(meta);
    // Explicit skip actions record the unseen story they jump over
    // before running, so recap always holds the complete sequence.
    const wiredActions = actions.map((action) =>
      action.kind === 'skip' && options?.skipStory?.length
        ? {
            ...action,
            run: () => {
              for (const unseen of options.skipStory!)
                this.recapLog.record(
                  recapTextFor(unseen.title),
                  unseen.lines.map(recapTextFor),
                  true,
                );
              action.run();
            },
          }
        : action,
    );
    this.currentPanel = {
      title,
      lines,
      actions: wiredActions,
      kind: options?.kind ?? 'system',
      advanceIndex,
      shownAt: performance.now(),
    };
    if (advanceIndex >= 0)
      this.recapLog.record(recapTextFor(title), lines.map(recapTextFor), this.skipping);
    if (title === t('paused')) this.pauseArgs = { title, lines, actions };
    const actionButtons = wiredActions.map(button);
    if (advanceIndex >= 0 && actionButtons[advanceIndex])
      actionButtons[advanceIndex].dataset.dialogueAdvance = 'true';
    choices.append(...actionButtons);
    let tapHint: HTMLParagraphElement | undefined;
    if (advanceIndex >= 0) {
      tapHint = document.createElement('p');
      tapHint.className = 'khadok-tap-hint';
      tapHint.textContent = t(hintMode() === 'touch' ? 'tapAdvance' : 'keyAdvance');
      if (!hasExplicitSkip(meta)) choices.append(this.holdSkipButton());
    }
    if (title === t('paused')) {
      // Mute must be one tap from pause, not buried in Settings.
      const mute = document.createElement('button');
      mute.type = 'button';
      mute.className = 'khadok-pause-mute';
      const syncMute = () => {
        mute.textContent = t(settings.muted ? 'unmute' : 'mute');
        mute.setAttribute('aria-pressed', String(settings.muted));
      };
      mute.addEventListener('click', () => {
        settings.toggleMute();
        syncMute();
      });
      syncMute();
      choices.append(mute);
      const recap = document.createElement('button');
      recap.type = 'button';
      recap.className = 'khadok-pause-recap';
      recap.textContent = t('recap');
      recap.addEventListener('click', () => this.showRecap());
      choices.append(recap);
    }
    if (this.exitAction)
      choices.append(button({ label: t('exitChallenge'), run: this.exitAction }));
    (card.querySelector('.khadok-encounter-copy') ?? card).append(choices);
    delete this.panel.dataset.shot;
    delete this.panel.dataset.reward;
    delete this.panel.dataset.encounter;
    if (options?.speaker) this.panel.dataset.encounter = options.speaker;
    if (options?.shot !== undefined) this.panel.dataset.shot = String(options.shot);
    if (options?.reward) this.panel.dataset.reward = 'true';
    this.panel.toggleAttribute('data-rhythm', Boolean(options?.beat));
    this.panel.replaceChildren(card);
    // Hint sits on the backdrop below the card: dialogue guidance
    // without changing card geometry or adding a text surface.
    if (tapHint) this.panel.append(tapHint);
    this.panel.hidden = false;
    this.applyTextSurfaces();
    card.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
    // Keep modal keyboard focus in the active card, including reverse Tab.
    this.panel.onkeydown = (event) => {
      if (event.key !== 'Tab') return;
      const controls = [...card.querySelectorAll<HTMLElement>('button:not(:disabled), input')];
      const first = controls[0],
        last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
  }

  updateBeat(
    hits: number,
    total: number,
    open: boolean,
    untimed: boolean,
    round: number,
    totalRounds: number,
  ): void {
    const beats = t('beat', {
      count: hits,
      total,
      cue: t(untimed ? 'ready' : open ? 'now' : 'wait'),
    });
    const message = t('round', { count: round, total: totalRounds, beats });
    if (this.beat.textContent !== message) this.beat.textContent = message;
    this.beat.dataset.ready = String(open || untimed);
    const signature = `${hits}/${total}/${open || untimed}`;
    if (this.beatPips.dataset.state !== signature) {
      this.beatPips.dataset.state = signature;
      this.beatPips.replaceChildren(
        ...Array.from({ length: total }, (_, i) => {
          const pip = document.createElement('i');
          pip.dataset.hit = String(i < hits);
          pip.dataset.current = String(i === hits && (open || untimed));
          return pip;
        }),
      );
    }
  }

  updateLesson(
    phase: RhythmPhase,
    practice: boolean,
    hits: number,
    total: number,
    open: boolean,
    untimed: boolean,
    round: number,
    totalRounds: number,
    demoBeat: number,
  ): void {
    const accepting = phase === 'input';
    this.updateBeat(hits, total, open, accepting && untimed, round, totalRounds);
    const heading = practice
      ? t('rhythmPractice')
      : t('rhythmMain', { count: round, total: totalRounds });
    const instruction = t(
      phase === 'demonstration'
        ? 'rhythmWatch'
        : phase === 'preparation'
          ? 'rhythmPrepare'
          : phase === 'retry'
            ? 'rhythmRetry'
            : phase === 'success'
              ? 'rhythmSuccess'
              : phase === 'input'
                ? untimed
                  ? 'rhythmUntimedInput'
                  : 'rhythmInput'
                : 'rhythmWatch',
    );
    this.beat.textContent =
      heading +
      ' · ' +
      instruction +
      (accepting
        ? ' · ' +
          t(untimed ? 'ready' : open ? 'now' : 'wait') +
          ' · ' +
          t('rhythmRemaining', { count: total - hits })
        : '');
    this.beat.dataset.phase = phase;
    this.beat.dataset.ready = String(accepting && (open || untimed));
    this.beatButton.disabled = phase !== 'ready' && !accepting;
    this.beatButton.textContent = t(phase === 'ready' ? 'rhythmStartDemo' : 'tap');
    if (phase === 'demonstration')
      [...this.beatPips.children].forEach((p, i) => {
        (p as HTMLElement).dataset.current = String(i === demoBeat && open);
      });
  }

  hidePanel(canvas: HTMLCanvasElement): void {
    this.cancelHoldSkip();
    // A Space keydown queued as jump behind the panel must not leak
    // into gameplay when the final dialogue closes.
    input.clearTransient();
    this.exitAction = undefined;
    this.currentPanel = undefined;
    delete this.panel.dataset.recap;
    this.panel.hidden = true;
    this.hud.inert = this.touch.inert = this.talkPrompt.inert = false;
    this.applyTextSurfaces();
    // Resume any protected caption queued/suspended behind the panel.
    if (!this.currentCaption && this.captionQueue.length > 0) this.startNextCaption();
    canvas.tabIndex = -1;
    canvas.focus({ preventScroll: true });
  }

  destroy(): void {
    this.cancelHoldSkip();
    this.spaceAdvanceArmed = false;
    this.lifecycle.abort();
    this.clearMovement();
    this.root.remove();
  }
}
