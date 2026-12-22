import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Outlet, Navigate } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import Home from './pages/Home';
import ScrollToTop from './components/ScrollToTop';
import ErrorBoundary from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import { EventProvider } from './context/EventContext';
import { TentangProvider } from './context/TentangContext';
import { PanduanProvider } from './context/PanduanContext';
import { FAQProvider } from './context/FAQContext';
import { DialogProvider } from './context/DialogContext';

// ── Code-Splitting (React.lazy) agar halaman publik tetap ringan & cepat ──
const BooksPage          = lazy(() => import('./pages/BooksPage'));
const BookDetail         = lazy(() => import('./pages/BookDetail'));
const AuthorsPage        = lazy(() => import('./pages/AuthorsPage'));
const AuthorProfile      = lazy(() => import('./pages/AuthorProfile'));
const EventsPage         = lazy(() => import('./pages/EventsPage'));
const EventDetail        = lazy(() => import('./pages/EventDetail'));
const LoginPage          = lazy(() => import('./pages/LoginPage'));
const VerifyEmailPage    = lazy(() => import('./pages/VerifyEmailPage'));
const ResetPasswordPage  = lazy(() => import('./pages/ResetPasswordPage'));
const AuthorDashboard    = lazy(() => import('./pages/AuthorDashboard'));
const TentangKami        = lazy(() => import('./pages/TentangKami'));
const FAQPage            = lazy(() => import('./pages/FAQPage'));
const PanduanPenerbitan  = lazy(() => import('./pages/PanduanPenerbitan'));
const AdminLayout        = lazy(() => import('./pages/admin/AdminLayout'));
const ManagementLayout   = lazy(() => import('./pages/admin/manajemen/ManagementLayout'));

const PageLoader = () => (
  <div style={{
    minHeight: '60vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.75rem',
    color: '#64748b',
    fontSize: '0.9rem',
  }}>
    <div style={{
      width: 34,
      height: 34,
      border: '3px solid #cbd5e1',
      borderTopColor: '#0066dc',
      borderRadius: '50%',
      animation: 'spin 0.8s linear infinite',
    }} />
    <span>Memuat halaman...</span>
  </div>
);

// Wrapper: public pages use Header + Footer
const PublicLayout = () => (
  <div className="app-container">
    <Header />
    <ErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </ErrorBoundary>
    <Footer />
  </div>
);

function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <EventProvider>
          <TentangProvider>
            <PanduanProvider>
              <FAQProvider>
                <DialogProvider>
                  <Router>
                    <ScrollToTop />
                    <Suspense fallback={<PageLoader />}>
                      <Routes>
                        {/* ── Dedicated Workspace: Manajemen Penerbitan ── */}
                        <Route path="/admin/manajemen/*" element={<ManagementLayout />} />
                        <Route path="/manajemen/*" element={<Navigate to="/admin/manajemen" replace />} />

                        {/* ── Admin SiPena Portal ── */}
                        <Route path="/admin/*" element={<AdminLayout />} />

                        {/* ── Standalone Auth Pages (Full-screen Split Layout) ── */}
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/reset-password" element={<ResetPasswordPage />} />

                        {/* ── Public routes (Header + Footer via PublicLayout) ── */}
                        <Route element={<PublicLayout />}>
                          <Route path="/"            element={<Home />} />
                          <Route path="/verify-email" element={<VerifyEmailPage />} />
                          <Route path="/buku"        element={<BooksPage />} />
                          <Route path="/buku/:id"    element={<BookDetail />} />
                          <Route path="/penulis"     element={<AuthorsPage />} />
                          <Route path="/penulis/:id" element={<AuthorProfile />} />
                          <Route path="/event"       element={<EventsPage />} />
                          <Route path="/event/:id"   element={<EventDetail />} />
                          <Route path="/kegiatan"    element={<Navigate to="/event" replace />} />
                          <Route path="/kegiatan/:id" element={<EventDetail />} />
                          <Route path="/profil-saya" element={<AuthorDashboard />} />
                          <Route path="/dasbor-penulis" element={<Navigate to="/profil-saya" replace />} />
                          <Route path="/dashboard"   element={<Navigate to="/profil-saya" replace />} />
                          <Route path="/penulis/dashboard" element={<Navigate to="/profil-saya" replace />} />
                          <Route path="/tentang"            element={<TentangKami />} />
                          <Route path="/faq"                element={<FAQPage />} />
                          <Route path="/panduan-penerbitan" element={<PanduanPenerbitan />} />
                        </Route>
                      </Routes>
                    </Suspense>
                  </Router>
                </DialogProvider>
              </FAQProvider>
            </PanduanProvider>
          </TentangProvider>
        </EventProvider>
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
