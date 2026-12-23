import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import {FirebaseProvider} from './components/FirebaseProvider.tsx';
import TechnicianApp from './portals/TechnicianApp.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <FirebaseProvider>
        <TechnicianApp />
      </FirebaseProvider>
    </ErrorBoundary>
  </StrictMode>,
);
