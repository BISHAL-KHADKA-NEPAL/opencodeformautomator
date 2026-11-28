import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from './context/AuthContext';
import App from './App';
import AdminPage from './pages/Admin';
import './index.css';

// Tiny router: the admin console is a separate page at /admin.
const path = window.location.pathname.replace(/\/+$/, '') || '/';
const isAdminRoute = path === '/admin';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      {isAdminRoute ? <AdminPage /> : <App />}
    </AuthProvider>
  </StrictMode>,
);
