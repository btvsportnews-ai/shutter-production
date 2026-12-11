import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './styles.css';
import App from './App.jsx';
import { AppProvider } from './lib/auth.jsx';
import { ToastProvider } from './components/ui.jsx';
import { configured } from './lib/supabase.js';
import Setup from './pages/Setup.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {configured ? (
      <BrowserRouter>
        <ToastProvider>
          <AppProvider><App /></AppProvider>
        </ToastProvider>
      </BrowserRouter>
    ) : <Setup />}
  </StrictMode>,
);
