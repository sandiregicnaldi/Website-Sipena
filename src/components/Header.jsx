import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogIn, LogOut, User as UserIcon, LayoutDashboard, Search, ShieldCheck, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import './Header.css';

const Header = () => {
  const { user, logout, isLoggedIn, isAuthor, isAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMenuOpen(false);
    navigate('/');
  };

  const closeMenu = () => setMenuOpen(false);

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  return (
    <header className="header">
      <div className="container header-inner">
        {/* LEFT: Logo & Navigation */}
        <div className="header-left">
          <Link to="/" className="logo-link" style={{ textDecoration: 'none' }}>
            <div className="brand-text">
              <span className="brand-title">SiPena</span>
              <span className="brand-subtitle">(Sistem Informasi Penerbitan)</span>
            </div>
          </Link>
          <nav className="main-nav">
            <ul className="nav-list">
              <li><Link to="/" className={`nav-item ${isActive('/') ? 'active' : ''}`}>Home</Link></li>
              <li><Link to="/buku" className={`nav-item ${isActive('/buku') ? 'active' : ''}`}>Buku</Link></li>
              <li><Link to="/penulis" className={`nav-item ${isActive('/penulis') ? 'active' : ''}`}>Penulis</Link></li>
              <li><Link to="/event" className={`nav-item ${isActive('/event') || isActive('/kegiatan') ? 'active' : ''}`}>Kegiatan</Link></li>
              <li><Link to="/panduan-penerbitan" className={`nav-item ${isActive('/panduan-penerbitan') ? 'active' : ''}`}>Panduan</Link></li>
              <li><Link to="/tentang" className={`nav-item ${isActive('/tentang') ? 'active' : ''}`}>Tentang</Link></li>
              <li><Link to="/faq" className={`nav-item ${isActive('/faq') ? 'active' : ''}`}>FAQ</Link></li>
            </ul>
          </nav>
        </div>

        {/* RIGHT */}
        <div className="header-right">
          <div className="search-bar">
            <input type="text" placeholder="Cari buku, penulis..." className="search-input" />
            <Search size={18} className="search-icon" />
          </div>

          <Link to={isLoggedIn ? "/profil-saya" : "/login"} state={isLoggedIn ? undefined : { from: '/profil-saya' }} className="btn-terbitkan">TERBITKAN BUKU</Link>

          <div className="auth-section">
            {isLoggedIn ? (
              <div className="user-dropdown">
                <span className="user-greeting">
                  <UserIcon size={18} /> {user.username}
                </span>
                <div className="user-dropdown-menu">
                  {isAdmin && (
                    <>
                      <Link to="/admin" className="dropdown-item">
                        <ShieldCheck size={14} /> Admin SiPena
                      </Link>
                      <Link to="/admin/manajemen" className="dropdown-item">
                        <LayoutDashboard size={14} /> Manajemen Penerbitan
                      </Link>
                    </>
                  )}
                  {!isAdmin && (
                    <Link to="/profil-saya" className="dropdown-item">
                      <LayoutDashboard size={14} /> Profil Saya
                    </Link>
                  )}
                  <button onClick={handleLogout} className="dropdown-item text-danger">
                    <LogOut size={14} /> Keluar
                  </button>
                </div>
              </div>
            ) : (
              <Link to="/login" state={{ from: location }} className="login-link">
                <UserIcon size={18} /> Masuk
              </Link>
            )}
          </div>

          {/* Hamburger Button — mobile only */}
          <button
            className="hamburger-btn"
            onClick={() => setMenuOpen(prev => !prev)}
            aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
          >
            {menuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile Menu Overlay */}
      {menuOpen && (
        <div className="mobile-menu">
          <nav className="mobile-nav">
            <Link to="/" className={`mobile-nav-item ${isActive('/') ? 'active' : ''}`} onClick={closeMenu}>Home</Link>
            <Link to="/buku" className={`mobile-nav-item ${isActive('/buku') ? 'active' : ''}`} onClick={closeMenu}>Buku</Link>
            <Link to="/penulis" className={`mobile-nav-item ${isActive('/penulis') ? 'active' : ''}`} onClick={closeMenu}>Penulis</Link>
            <Link to="/event" className={`mobile-nav-item ${isActive('/event') || isActive('/kegiatan') ? 'active' : ''}`} onClick={closeMenu}>Kegiatan</Link>
            <Link to="/panduan-penerbitan" className={`mobile-nav-item ${isActive('/panduan-penerbitan') ? 'active' : ''}`} onClick={closeMenu}>Panduan</Link>
            <Link to="/tentang" className={`mobile-nav-item ${isActive('/tentang') ? 'active' : ''}`} onClick={closeMenu}>Tentang</Link>
            <Link to="/faq" className={`mobile-nav-item ${isActive('/faq') ? 'active' : ''}`} onClick={closeMenu}>FAQ</Link>

            <div className="mobile-menu-divider" />

            <Link to={isLoggedIn ? "/profil-saya" : "/login"} state={isLoggedIn ? undefined : { from: '/profil-saya' }} className="mobile-nav-item mobile-terbitkan" onClick={closeMenu}>
              TERBITKAN BUKU
            </Link>

            <div className="mobile-menu-divider" />

            {isLoggedIn ? (
              <>
                <span className="mobile-nav-user">
                  <UserIcon size={16} /> {user.username}
                </span>
                {isAdmin && (
                  <Link to="/admin" className="mobile-nav-item" onClick={closeMenu}>
                    <ShieldCheck size={14} /> Panel Admin
                  </Link>
                )}
                {!isAdmin && (
                  <Link to="/profil-saya" className="mobile-nav-item" onClick={closeMenu}>
                    <LayoutDashboard size={14} /> Profil Saya
                  </Link>
                )}
                <button className="mobile-nav-item mobile-logout-btn" onClick={handleLogout}>
                  <LogOut size={14} /> Keluar
                </button>
              </>
            ) : (
              <Link to="/login" state={{ from: location }} className="mobile-nav-item" onClick={closeMenu}>
                <UserIcon size={16} /> Masuk
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
};

export default Header;
