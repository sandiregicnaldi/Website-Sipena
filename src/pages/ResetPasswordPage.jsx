import React, { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Lock, Eye, EyeOff, ArrowRight, ArrowLeft, CheckCircle2, ShieldAlert } from 'lucide-react';
import { BACKEND_URL } from '../lib/api';
import './LoginPage.css';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const emailParam = searchParams.get('email') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!token) {
      setErrorMsg('Tautan reset kata sandi tidak valid atau token tidak ditemukan.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('Kata sandi baru minimal harus terdiri dari 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok dengan kata sandi baru.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          newPassword,
          token,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        let msg = data.message || data.error || 'Gagal mengatur ulang kata sandi.';
        if (/invalid|expired|token/i.test(msg)) {
          msg = 'Tautan reset kata sandi tidak valid atau sudah kedaluwarsa. Silakan ajukan ulang di halaman Lupa Kata Sandi.';
        }
        throw new Error(msg);
      }

      setSuccess(true);
    } catch (err) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat mengatur ulang kata sandi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="login-split-page">
      {/* Left Panel: Gedung Perpusnas RI */}
      <section className="login-hero-panel" aria-label="Gedung Perpustakaan Nasional RI">
        <div className="login-hero-overlay" />
        <div className="login-hero-content">
          <div className="login-hero-eyebrow">PERPUSNAS PRESS • PENERBIT RESMI PERPUSTAKAAN NASIONAL RI</div>
          <h1 className="login-hero-title">
            Layanan penerbitan,
            <br />
            dalam satu akses.
          </h1>
          <p className="login-hero-subtitle">
            Atur ulang kata sandi akun SiPena Anda dengan aman untuk kembali mengakses layanan penerbitan.
          </p>
        </div>
      </section>

      {/* Right Panel: Form Reset Password */}
      <section className="login-form-panel">
        <div className="login-form-inner">
          <div className="login-brand-bar">
            <img
              src="/images/logo-perpusnas-press.png"
              alt="Logo Perpusnas Press"
              className="login-brand-logo"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
            <span className="login-brand-divider" />
            <span className="login-brand-name">Perpusnas Press, Penerbit Resmi Perpustakaan Nasional RI</span>
          </div>

          <div className="login-header">
            <div className="login-system-label">SISTEM INFORMASI PENERBITAN</div>
            <h2>{success ? 'Kata sandi diperbarui' : 'Buat kata sandi baru'}</h2>
            <p>
              {success
                ? 'Kata sandi akun Anda telah berhasil diatur ulang. Silakan masuk menggunakan kata sandi baru.'
                : emailParam
                  ? `Masukkan kata sandi baru untuk akun ${emailParam}.`
                  : 'Masukkan kata sandi baru yang kuat (minimal 8 karakter).'}
            </p>
          </div>

          {success ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                padding: '14px 16px',
                borderRadius: '10px',
                fontSize: '0.86rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                lineHeight: 1.5,
              }}>
                <CheckCircle2 size={20} color="#059669" style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  <strong>Berhasil!</strong> Kata sandi Anda sudah tersimpan. Anda sekarang dapat masuk kembali ke SiPena.
                </span>
              </div>
              <Link to="/login" className="login-btn" style={{ textDecoration: 'none' }}>
                Masuk ke Halaman Login <ArrowRight size={17} />
              </Link>
            </div>
          ) : (
            <form className="login-form" onSubmit={handleSubmit}>
              {errorMsg && (
                <div style={{
                  background: '#fee2e2',
                  border: '1px solid #fca5a5',
                  color: '#991b1b',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  fontSize: '0.84rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  lineHeight: 1.4,
                }}>
                  <ShieldAlert size={18} color="#dc2626" style={{ flexShrink: 0 }} />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="form-group">
                <label htmlFor="reset-new-password">Kata Sandi Baru</label>
                <div className="input-with-icon">
                  <Lock size={18} className="input-icon" />
                  <input
                    id="reset-new-password"
                    type={showNew ? 'text' : 'password'}
                    placeholder="Minimal 8 karakter"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    style={{ paddingRight: '2.85rem' }}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  >
                    {showNew ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="reset-confirm-password">Konfirmasi Kata Sandi Baru</label>
                <div className="input-with-icon">
                  <Lock size={18} className="input-icon" />
                  <input
                    id="reset-confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    placeholder="Ketik ulang kata sandi baru"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    style={{ paddingRight: '2.85rem' }}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Sembunyikan konfirmasi kata sandi' : 'Tampilkan konfirmasi kata sandi'}
                  >
                    {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="login-btn" disabled={isSubmitting || !token}>
                {isSubmitting ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'} <ArrowRight size={17} />
              </button>

              <div className="login-bottom-links">
                <Link to="/login" className="login-back-home">
                  <ArrowLeft size={14} /> Kembali ke halaman masuk
                </Link>
              </div>
            </form>
          )}

          <div className="login-panel-footer">
            © 2026 Perpustakaan Nasional RI • SiPena.
          </div>
        </div>
      </section>
    </main>
  );
}
