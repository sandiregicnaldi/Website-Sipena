import React, { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { Lock, Eye, EyeOff, CheckCircle2, XCircle, ShieldCheck, ArrowRight, ArrowLeft } from 'lucide-react';
import { BACKEND_URL } from '../lib/api';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const emailParam = searchParams.get('email') || '';
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState(token ? 'form' : 'no-token'); // 'form' | 'success' | 'no-token'
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (newPassword.length < 8) {
      setErrorMessage('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ newPassword, token }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Tautan reset kata sandi tidak valid atau telah kedaluwarsa.');
      }

      setStatus('success');
    } catch (err) {
      setErrorMessage(err.message || 'Gagal mereset kata sandi. Silakan minta tautan baru.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{
      minHeight: '80vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      background: 'linear-gradient(135deg, #f8fafc 0%, #eef2ff 100%)',
    }}>
      <div style={{
        maxWidth: '460px',
        width: '100%',
        background: '#ffffff',
        borderRadius: '16px',
        boxShadow: '0 10px 30px -5px rgba(0, 0, 0, 0.08)',
        padding: '36px 32px',
        border: '1px solid #e2e8f0',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginBottom: '22px' }}>
          <ShieldCheck size={26} color="#0066dc" />
          <span style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>SiPena Perpusnas Press</span>
        </div>

        {status === 'no-token' && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ display: 'inline-flex', background: '#fee2e2', borderRadius: '50%', padding: '12px', marginBottom: '16px' }}>
              <XCircle size={40} color="#dc2626" />
            </div>
            <h2 style={{ fontFamily: "'Lora', Georgia, serif", fontSize: '1.4rem', fontWeight: 700, color: '#0f172a', marginBottom: '8px' }}>
              Tautan Tidak Valid
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.92rem', lineHeight: 1.55, marginBottom: '24px' }}>
              Token reset kata sandi tidak ditemukan. Silakan ajukan permintaan reset kata sandi baru melalui halaman Masuk.
            </p>
            <Link
              to="/login"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: '#0066dc',
                color: '#ffffff',
                padding: '10px 20px',
                borderRadius: '10px',
                fontWeight: 600,
                fontSize: '0.92rem',
                textDecoration: 'none',
              }}
            >
              <ArrowLeft size={16} /> Kembali ke Halaman Masuk
            </Link>
          </div>
        )}

        {status === 'success' && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ display: 'inline-flex', background: '#dcfce7', borderRadius: '50%', padding: '12px', marginBottom: '16px' }}>
              <CheckCircle2 size={44} color="#16a34a" />
            </div>
            <h2 style={{ fontFamily: "'Lora', Georgia, serif", fontSize: '1.4rem', fontWeight: 700, color: '#15803d', marginBottom: '8px' }}>
              Kata Sandi Diperbarui!
            </h2>
            <p style={{ color: '#475569', fontSize: '0.92rem', lineHeight: 1.55, marginBottom: '24px' }}>
              Kata sandi akun Anda berhasil diubah. Silakan masuk kembali menggunakan kata sandi baru Anda.
            </p>
            <button
              type="button"
              onClick={() => navigate('/login', { replace: true })}
              style={{
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                background: '#0066dc',
                color: '#ffffff',
                border: 'none',
                padding: '12px 20px',
                borderRadius: '10px',
                fontWeight: 600,
                fontSize: '0.95rem',
                cursor: 'pointer',
              }}
            >
              Masuk ke Akun Saya <ArrowRight size={17} />
            </button>
          </div>
        )}

        {status === 'form' && (
          <form onSubmit={handleSubmit}>
            <h2 style={{ fontFamily: "'Lora', Georgia, serif", fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', marginBottom: '6px', textAlign: 'center' }}>
              Buat Kata Sandi Baru
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.88rem', lineHeight: 1.5, marginBottom: '22px', textAlign: 'center' }}>
              {emailParam ? (
                <>Atur kata sandi baru untuk akun <strong>{emailParam}</strong>.</>
              ) : (
                'Masukkan kata sandi baru yang kuat untuk mengamankan akun SiPena Anda.'
              )}
            </p>

            {errorMessage && (
              <div style={{
                background: '#fee2e2',
                border: '1px solid #fca5a5',
                color: '#991b1b',
                padding: '10px 14px',
                borderRadius: '10px',
                fontSize: '0.84rem',
                marginBottom: '16px',
                lineHeight: 1.4,
              }}>
                {errorMessage}
              </div>
            )}

            <div style={{ marginBottom: '14px' }}>
              <label htmlFor="reset-new-password" style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                Kata Sandi Baru
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={17} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  id="reset-new-password"
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  autoComplete="new-password"
                  required
                  style={{
                    width: '100%',
                    padding: '11px 42px 11px 38px',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.92rem',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  tabIndex={-1}
                  aria-label={showNew ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer',
                    padding: '4px',
                  }}
                >
                  {showNew ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label htmlFor="reset-confirm-password" style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                Konfirmasi Kata Sandi Baru
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={17} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  id="reset-confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  autoComplete="new-password"
                  required
                  style={{
                    width: '100%',
                    padding: '11px 42px 11px 38px',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.92rem',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  tabIndex={-1}
                  aria-label={showConfirm ? 'Sembunyikan konfirmasi kata sandi' : 'Tampilkan konfirmasi kata sandi'}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer',
                    padding: '4px',
                  }}
                >
                  {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                background: '#0066dc',
                color: '#ffffff',
                border: 'none',
                padding: '12px 20px',
                borderRadius: '10px',
                fontWeight: 600,
                fontSize: '0.95rem',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.7 : 1,
              }}
            >
              {isSubmitting ? 'Menyimpan Kata Sandi...' : 'Simpan Kata Sandi Baru'} <ArrowRight size={17} />
            </button>

            <div style={{ textAlign: 'center', marginTop: '16px' }}>
              <Link to="/login" style={{ color: '#64748b', fontSize: '0.85rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <ArrowLeft size={14} /> Kembali ke halaman masuk
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
