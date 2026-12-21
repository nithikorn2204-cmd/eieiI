import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import TechnicianApp from './portals/TechnicianApp.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TechnicianApp />
  </StrictMode>,
);
