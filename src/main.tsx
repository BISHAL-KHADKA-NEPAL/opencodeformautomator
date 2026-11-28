import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from './context/AuthContext';
import App from './App';
import AdminPage from './pages/Admin';
import DashboardPage from './pages/Dashboard';
import './index.css';

// Tiny router: /admin is the access-code console, /dashboard is the user's quota page.
const path = window.location.pathname.replace(/\/+$/, '') || '/';
const isAdminRoute = path === '/admin';
const isDashboardRoute = path === '/dashboard';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      {isAdminRoute ? <AdminPage /> : isDashboardRoute ? <DashboardPage /> : <App />}
    </AuthProvider>
  </StrictMode>,
);
