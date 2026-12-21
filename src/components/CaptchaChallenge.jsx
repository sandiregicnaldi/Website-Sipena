import React, { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import { RotateCw, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import { isTrialDemoMode } from '../utils/trialDemoMode';

const LOCAL_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateLocalCode(length = 4) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += LOCAL_CHARSET[Math.floor(Math.random() * LOCAL_CHARSET.length)];
  }
  return code;
}

/**
 * Komponen CAPTCHA Interaktif (4 Karakter Huruf & Angka Acak)
 * Mendukung tantangan dari backend (/api/auth/captcha-new) dengan fallback dinamis mandiri.
 */
const CaptchaChallenge = forwardRef(({ onVerifyChange, isError, errorMessage }, ref) => {
  const [challenge, setChallenge] = useState(null);
  const [userAnswer, setUserAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const canvasRef = useRef(null);

  const fetchChallenge = async () => {
    setLoading(true);
    setUserAnswer('');
    if (onVerifyChange) {
      onVerifyChange({ token: '', answer: '', isComplete: false });
    }

    try {
      if (isTrialDemoMode()) {
        throw new Error('Trial demo mode uses local captcha');
      }
      const res = await api.get('/auth/captcha-new');
      if (res.data && res.data.token && res.data.code) {
        setChallenge(res.data);
      } else {
        throw new Error('Invalid format');
      }
    } catch {
      const code = generateLocalCode(4);
      setChallenge({
        token: `local-${Date.now()}`,
        code,
        localAnswer: code,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchChallenge();
  }, []);

  // Render gambar kode CAPTCHA pada canvas dengan distorsi halus & garis derau
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !challenge?.code) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Latar belakang lembut biru keabu-abuan
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#eef4ff');
    grad.addColorStop(1, '#f8fafc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Garis derau tipis
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(37, 99, 235, 0.22)' : 'rgba(100, 116, 139, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.random() * w * 0.3, Math.random() * h);
      ctx.bezierCurveTo(
        Math.random() * w, Math.random() * h,
        Math.random() * w, Math.random() * h,
        w - Math.random() * w * 0.2, Math.random() * h
      );
      ctx.stroke();
    }

    // Titik derau halus
    for (let i = 0; i < 28; i++) {
      ctx.fillStyle = 'rgba(30, 58, 138, 0.16)';
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gambar 4 karakter huruf/angka dengan rotasi ringan
    const chars = String(challenge.code).split('');
    const step = w / (chars.length + 1);
    chars.forEach((ch, idx) => {
      ctx.save();
      const x = step * (idx + 1) + (Math.random() * 4 - 2);
      const y = h / 2 + (Math.random() * 6 - 3);
      const angle = (Math.random() * 24 - 12) * (Math.PI / 180);
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.font = '800 22px "Courier New", Consolas, monospace';
      ctx.fillStyle = idx % 2 === 0 ? '#1e3a8a' : '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  }, [challenge]);

  useImperativeHandle(ref, () => ({
    refresh: fetchChallenge,
  }), [fetchChallenge]);

  const handleInputChange = (e) => {
    const val = e.target.value.replace(/\s+/g, '').toUpperCase().slice(0, 6);
    setUserAnswer(val);

    if (onVerifyChange && challenge) {
      onVerifyChange({
        token: challenge.token,
        answer: val,
        isComplete: val.length > 0,
        localAnswer: challenge.localAnswer,
      });
    }
  };

  return (
    <div style={{
      marginTop: '6px',
      marginBottom: '4px',
      fontFamily: 'inherit',
    }}>
      {/* Baris Gambar CAPTCHA + Tombol Muat Ulang */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        marginBottom: '10px',
      }}>
        <div style={{
          border: '1px solid #cbd5e1',
          borderRadius: '8px',
          overflow: 'hidden',
          background: '#eef4ff',
          height: '44px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          userSelect: 'none',
          flexShrink: 0,
        }}>
          <canvas
            ref={canvasRef}
            width={152}
            height={44}
            aria-label="Gambar kode CAPTCHA"
            style={{ display: 'block', width: '152px', height: '44px' }}
          />
        </div>

        <button
          type="button"
          onClick={fetchChallenge}
          disabled={loading}
          title="Muat ulang kode CAPTCHA"
          style={{
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            cursor: 'pointer',
            padding: '0 12px',
            color: '#334155',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            borderRadius: '8px',
            height: '38px',
            fontSize: '0.8rem',
            fontWeight: 600,
            flexShrink: 0,
            transition: 'background 0.15s, border-color 0.15s',
          }}
        >
          <RotateCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Muat ulang</span>
        </button>
      </div>

      {/* Input Kode CAPTCHA */}
      <input
        type="text"
        id="captcha-answer-field"
        name="captcha_code_challenge"
        autoComplete="off"
        data-lpignore="true"
        data-1p-ignore="true"
        data-form-type="other"
        placeholder="Ketik 4 karakter CAPTCHA"
        value={userAnswer}
        onChange={handleInputChange}
        required
        style={{
          width: '100%',
          height: '42px',
          padding: '0 12px',
          fontSize: '0.9rem',
          letterSpacing: '0.12em',
          borderRadius: '8px',
          border: isError ? '1.5px solid #ef4444' : '1px solid #c7d7f0',
          outline: 'none',
          background: '#edf4ff',
          color: '#0f172a',
          boxSizing: 'border-box',
          fontWeight: 600,
          transition: 'border-color 0.15s, background-color 0.15s',
        }}
      />

      <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '6px' }}>
        Ketik 4 karakter huruf/angka di atas. Kode berlaku 5 menit dan hanya sekali pakai.
      </div>

      {isError && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', color: '#dc2626', fontSize: '0.8rem' }}>
          <AlertCircle size={14} style={{ flexShrink: 0 }} />
          <span>{errorMessage || 'Kode CAPTCHA belum tepat.'}</span>
        </div>
      )}
    </div>
  );
});

CaptchaChallenge.displayName = 'CaptchaChallenge';

export default CaptchaChallenge;
