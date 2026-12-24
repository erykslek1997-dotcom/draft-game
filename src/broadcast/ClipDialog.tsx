import { useEffect, useRef, useState } from 'react';
import { soundMuted } from '../audio/context';
import { BRAND, BRAND_SLUG } from '../brand';
import { Btn } from '../night/ui';
import { filmClip, NoFilm, type ClipOf } from './clip';
import './broadcast.css';

/** The best play as a film: it is made in front of you, and then a second tap sends it. (A phone opens its
 * share sheet only straight from a tap, and making the film takes longer than that.) */
export default function ClipDialog({ of, onClose }: { of: ClipOf; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [film, setFilm] = useState<{ file: File; url: string; still: string } | null>(null);
  const [failed, setFailed] = useState<'' | 'no' | 'again'>('');
  const [go, setGo] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const stop = new AbortController();
    let url = '';
    filmClip(of, canvas.current!, (part) => bar.current?.style.setProperty('width', `${part * 100}%`), stop.signal).then(
      (blob) => {
        if (stop.signal.aborted) return;
        const slug = of.short.join('-').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
        const file = new File([blob], `${BRAND_SLUG}-${slug}.mp4`, { type: 'video/mp4' });
        url = URL.createObjectURL(blob);
        setFilm({ file, url, still: canvas.current!.toDataURL('image/jpeg', 0.8) });
      },
      (e: unknown) => {
        if (stop.signal.aborted) return;
        console.error('the film', e);
        setFailed(e instanceof NoFilm ? 'no' : 'again');
      },
    );
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
    // one film per opening, and one more for each "Try again"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // the page under it closes on Escape too
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const share = film && navigator.canShare?.({ files: [film.file] });
  const save = () => {
    const a = document.createElement('a');
    a.href = film!.url;
    a.download = film!.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setSaved(true);
  };
  return (
    <div className="nt">
      <div className="drawer-dim" onClick={onClose} aria-hidden />
      <div className="modal sharem2 clip" role="dialog" aria-modal="true" aria-label="The best play">
        <div className="sm-head">
          <h3>The best play</h3>
          <button type="button" className="x" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="clip-v">
          {film ? <video src={film.url} poster={film.still} muted={soundMuted()} controls playsInline loop autoPlay /> : <canvas ref={canvas} />}
          {!film && !failed && (
            <div className="clip-bar">
              <i ref={bar} />
            </div>
          )}
        </div>
        {failed ? (
          <>
            <p className="clip-l">{failed === 'no' ? 'This browser can’t make a video. Try a newer one.' : 'The video did not come out.'}</p>
            <div className="btn2">
              {failed === 'again' && (
                <Btn
                  onClick={() => {
                    setFailed('');
                    setGo((n) => n + 1);
                  }}
                >
                  Try again
                </Btn>
              )}
              <Btn kind="line" onClick={onClose}>
                Close
              </Btn>
            </div>
          </>
        ) : film ? (
          <div className="btn2">
            {share && (
              <Btn onClick={() => void navigator.share({ files: [film.file], title: `${BRAND}: ${of.short.join(' v ')}` }).catch(() => undefined)}>Share video</Btn>
            )}
            <Btn kind={share ? 'line' : undefined} onClick={save}>
              {saved ? '✓ Saved' : 'Save video'}
            </Btn>
            {!share && (
              <Btn kind="line" onClick={onClose}>
                Close
              </Btn>
            )}
          </div>
        ) : (
          <p className="clip-l" aria-live="polite">
            Making the video…
          </p>
        )}
      </div>
    </div>
  );
}
