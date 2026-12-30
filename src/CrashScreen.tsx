import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BRAND } from './brand';
import { readDraftSaveSummary } from './draftSaveSummary';
import { trackEvent } from './online/telemetry';
import './crash.css';

/** The browser's own words for a part of the game that didn't arrive: no connection, or files replaced by a new version. */
const NOT_LOADED = /dynamically imported module|importing a module script|module script failed|error loading|failed to fetch|load failed|networkerror|preload css/i;

/**
 * 2026-12-24, the launch safeguards: an error while drawing a screen used to leave the page empty. Now the player
 * reads what happened and has one way on. Its styles are its own, so it looks right whatever broke.
 */
export class CrashScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    const message = String(error instanceof Error ? error.message : error).slice(0, 300);
    trackEvent('crash', NOT_LOADED.test(message) ? 'load' : 'render', { message, at: info.componentStack?.trim().split('\n').slice(0, 4).map((l) => l.trim().slice(0, 120)) });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const load = NOT_LOADED.test(error.message);
    let saved = false;
    try {
      saved = readDraftSaveSummary() !== null;
    } catch {
      // no storage: nothing saved to speak of
    }
    return (
      <main className="crash" role="alert">
        <b>{BRAND}</b>
        <h1>{load ? 'This part didn’t load' : 'Something broke'}</h1>
        <p>
          {load ? 'Check your connection, then reload. If the game was just updated, that brings the new version.' : 'An error stopped this screen.'}
          {saved && ' Your All-Time draft is saved: continue it from the menu.'}
        </p>
        <button type="button" autoFocus onClick={() => (load ? window.location.reload() : window.location.assign(import.meta.env.BASE_URL))}>
          {load ? 'Reload' : 'Back to the menu'}
        </button>
      </main>
    );
  }
}
