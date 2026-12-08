import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/auth/AuthProvider';
import { queryClient as queryClientOrigin } from '@/lib/queryClient';
import { applyTheme, getInitialTheme } from '@/lib/theme';
import App from '@/App';
import LoadingScreen from '@/components/LoadingScreen';
import '@/index.css';
import 'modern-normalize/css/modern-normalize.css';

applyTheme(getInitialTheme());

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root is missing from index.html');

// Use the queryClient from the origin module to avoid conflict
const queryClient = queryClientOrigin;

// State to manage loading screen completion
const [showApp, setShowApp] = React.useState(false);

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          {/* Loading screen - auto-hides after 2.5s, then App renders */}
          <LoadingScreen
            autoHideAfter={2500}
            onComplete={() => setShowApp(true)}
            subtitle="Preparing your examination environment..."
          />
          {showApp ? <App /> : null}
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);