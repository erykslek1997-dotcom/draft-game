import { useState, type ReactNode } from 'react';
import { updateSettings, useSettings, type DraftSpeed, type Settings } from '../settings';
import { setSoundMuted, soundMuted } from '../audio/context';
import { PHOTO_CREDITS } from '../data/photoCredits';
import { headshotUrl } from '../data/headshots';
import { Btn, Dialog } from './frame';

/** Settings → Photo credits: who took the Wikimedia Commons photos, the license, the source and what we changed. */
function PhotoCredits({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Photo credits" onClose={onClose}>
      <p className="lead">These player photos come from Wikimedia Commons. Each was cropped, resized and had its background removed.</p>
      <ul className="phc">
        {PHOTO_CREDITS.map((c) => (
          <li key={c.player}>
            <img src={headshotUrl(c.player) ?? undefined} alt="" />
            <div>
              <b>{c.player}</b>
              <span>“{c.title}”</span>
              <span>Photo: {c.author}</span>
              <span>
                {c.licenseUrl ? (
                  <a href={c.licenseUrl} target="_blank" rel="noreferrer">
                    {c.license}
                  </a>
                ) : (
                  c.license
                )}{' '}
                ·{' '}
                <a href={c.source} target="_blank" rel="noreferrer">
                  Source
                </a>
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="phc-n">Our edited versions keep the same license as the original photo. The photographers and players do not endorse this game.</p>
      <p className="phc-n">
        Videos are made with Mediabunny and FFmpeg:{' '}
        <a href={`${import.meta.env.BASE_URL}video-licenses.txt`} target="_blank" rel="noreferrer">
          licenses and source
        </a>
        .
      </p>
    </Dialog>
  );
}

/** Settings (mockup `alltime.html#settings`): draft speed, vibration, motion and the table sound. */
export function NightSettings({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const [muted, setMuted] = useState(soundMuted);
  const [credits, setCredits] = useState(false);
  const opt = <K extends keyof Settings>(key: K, value: Settings[K], label: string) => (
    <button key={String(value)} type="button" role="radio" aria-checked={s[key] === value} className={s[key] === value ? 'on' : undefined} onClick={() => updateSettings({ [key]: value } as Partial<Settings>)}>
      {label}
    </button>
  );
  const speeds: [DraftSpeed, string][] = [
    ['calm', 'Calm'],
    ['fast', 'Fast'],
    ['instant', 'Instant'],
  ];
  if (credits) return <PhotoCredits onClose={() => setCredits(false)} />;
  return (
    <Dialog title="Settings" onClose={onClose}>
      <div className="set-r">
        <b>Draft speed</b>
        <div className="set-opts" role="radiogroup" aria-label="Draft speed">
          {speeds.map(([v, l]) => opt('draftSpeed', v, l))}
        </div>
        <p>
          {s.draftSpeed === 'calm'
            ? 'Every CPU pick has a moment to read, the first round slowest.'
            : s.draftSpeed === 'fast'
              ? 'About three times quicker; you can still follow the board.'
              : 'The CPU picks straight through to your turn.'}{' '}
          All-Time and Mini, right away.
        </p>
      </div>
      <div className="set-r">
        <b>Vibration</b>
        <div className="set-opts" role="radiogroup" aria-label="Vibration">
          {opt('vibration', 'on', 'On')}
          {opt('vibration', 'off', 'Off')}
        </div>
        <p>A short buzz when you are on the clock, when you pick and when a game ends. Phones that support it.</p>
      </div>
      <div className="set-r">
        <b>Motion</b>
        <div className="set-opts" role="radiogroup" aria-label="Motion">
          {opt('motion', 'full', 'Full')}
          {opt('motion', 'reduced', 'Reduced')}
        </div>
        <p>Reduced skips card flips and slides; numbers still count up.</p>
      </div>
      <div className="set-r">
        <b>Sound</b>
        <div className="set-opts" role="radiogroup" aria-label="Sound">
          {(
            [
              [false, 'On'],
              [true, 'Off'],
            ] as const
          ).map(([m, l]) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={muted === m}
              className={muted === m ? 'on' : undefined}
              onClick={() => {
                setSoundMuted(m);
                setMuted(m);
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <p>The deck of Draw Five and the hall in the highlights.</p>
      </div>
      <div className="set-r">
        <b>Share anonymous game data</b>
        <div className="set-opts" role="radiogroup" aria-label="Share anonymous game data">
          {opt('shareData', 'on', 'On')}
          {opt('shareData', 'off', 'Off')}
        </div>
        <p>
          Which modes you open, who you draft and errors that stop a screen, with no account or device attached. It helps tune the ratings and fix bugs.{' '}
          <a href={`${import.meta.env.BASE_URL}privacy.html`}>Privacy</a>
        </p>
      </div>
      <button type="button" className="phc-row" onClick={() => setCredits(true)}>
        <b>Photo credits</b>
        <span aria-hidden>›</span>
      </button>
    </Dialog>
  );
}

/** How to play (mockup `alltime.html#howto`): a lead and numbered rules. */
export function NightHowTo({ lead, rules, onClose }: { lead: ReactNode; rules: [string, ReactNode][]; onClose: () => void }) {
  return (
    <Dialog title="How to play" onClose={onClose}>
      <p className="lead">{lead}</p>
      <ol className="rules">
        {rules.map(([t, b], i) => (
          <li key={t}>
            <span>{i + 1}</span>
            <div>
              <b>{t}</b>
              <p>{b}</p>
            </div>
          </li>
        ))}
      </ol>
      <Btn onClick={onClose}>Got it</Btn>
    </Dialog>
  );
}

/** A yes / no question (mockup `alltime.html#leave`). */
export function NightConfirm({ title, lead, yes, no, onYes, onNo }: { title: ReactNode; lead: ReactNode; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return (
    <Dialog title={title} small>
      <p className="lead">{lead}</p>
      <div className="btn2">
        <Btn onClick={onNo}>{no}</Btn>
        <Btn kind="line" onClick={onYes}>
          {yes}
        </Btn>
      </div>
    </Dialog>
  );
}
