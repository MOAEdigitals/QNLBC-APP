import React from 'react';
import { recordDiagnostic } from '../services/diagnostics';
import { CopyDiagnostics } from './CopyDiagnostics';

export class AppErrorBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { recordDiagnostic('app-runtime', { code: 'RENDER_FAILURE' }); }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="min-h-screen bg-slate-50 p-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-lg space-y-4">
        <h1 className="text-xl font-bold" role="alert">QNLBC could not display this screen.</h1>
        <p>Reload the app to try again.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="ui-primary" onClick={() => window.location.reload()}>Reload app</button>
          <CopyDiagnostics />
        </div>
      </div>
    </main>;
  }
}
