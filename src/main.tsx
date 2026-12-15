import { CopyFeedbackToast } from './components/CopyFeedbackToast';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { AppDialogHost } from './components/AppDialogHost';
import './index.css';
import { installInputAssistance } from './utils/inputAssistance';
import { installFormViewport } from './utils/formViewport';
import { installActionMenuPlacement } from './utils/actionMenuPlacement';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { recordDiagnostic } from './services/diagnostics';

const removeInputAssistance = installInputAssistance();
if (import.meta.hot) import.meta.hot.dispose(removeInputAssistance);

const removeFormViewport = installFormViewport();
if (import.meta.hot) import.meta.hot.dispose(removeFormViewport);
const removeActionMenuPlacement = installActionMenuPlacement();
if (import.meta.hot) import.meta.hot.dispose(removeActionMenuPlacement);
const reportRejection =() => recordDiagnostic('app-runtime', { code: 'UNHANDLED_REJECTION' });
window.addEventListener('unhandledrejection', reportRejection);
if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('unhandledrejection', reportRejection));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
      <AppDialogHost />
    </AppErrorBoundary>
    <CopyFeedbackToast />
  </StrictMode>,
);
