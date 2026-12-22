import React, { useState, useRef } from 'react';
import { X, Link2, Check, Mail, ChevronLeft, ChevronRight, Copy } from 'lucide-react';

// Crisp minimal monochrome brand SVGs matching the reference circular share sheet
const FacebookIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2C6.477 2 2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.879V14.89h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.989C18.343 21.129 22 16.99 22 12c0-5.523-4.477-10-10-10z" />
  </svg>
);

const WhatsAppIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
    <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
  </svg>
);

const ThreadsIcon = () => (
  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 12a7 7 0 1 0-2.2 5.1" />
    <path d="M16 12c0-2.5-1.5-4-4-4s-4 1.5-4 4 1.5 4 4 4c1.8 0 3.2-.9 3.7-2.2" />
    <path d="M16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1" />
  </svg>
);

const XIcon = () => (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const TelegramIcon = () => (
  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21.5 4.5L2.5 11.5l6.5 2.2 2.2 6.3 3.3-3.5 4.8 3.5L21.5 4.5z" />
    <path d="M9 13.7l9.5-7.2" />
  </svg>
);

const LinkedInIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
  </svg>
);

const ShareModal = ({ isOpen, onClose, title, author, url, onCopied }) => {
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef(null);

  if (!isOpen) return null;

  const shareUrl = url || window.location.href;
  const shareText = author
    ? `Baca buku "${title}" oleh ${author} di Portal SiPena Perpusnas Press`
    : `Baca "${title}" di Portal SiPena Perpusnas Press`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (onCopied) onCopied();
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const el = document.createElement('textarea');
      el.value = shareUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      if (onCopied) onCopied();
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const openShareWindow = (targetUrl) => {
    window.open(targetUrl, '_blank', 'noopener,noreferrer,width=640,height=600');
  };

  const channels = [
    {
      id: 'copy',
      label: copied ? 'Tersalin!' : 'Salin tautan',
      icon: copied ? <Check size={22} color="#16a34a" /> : <Link2 size={22} />,
      onClick: handleCopy,
      highlight: copied,
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: <WhatsAppIcon />,
      onClick: () => openShareWindow(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`),
    },
    {
      id: 'facebook',
      label: 'Facebook',
      icon: <FacebookIcon />,
      onClick: () => openShareWindow(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`),
    },
    {
      id: 'email',
      label: 'Email',
      icon: <Mail size={21} />,
      onClick: () => {
        window.location.href = `mailto:?subject=${encodeURIComponent(title || 'Buku SiPena Perpusnas Press')}&body=${encodeURIComponent(`${shareText}\n\n${shareUrl}`)}`;
      },
    },
    {
      id: 'threads',
      label: 'Threads',
      icon: <ThreadsIcon />,
      onClick: () => openShareWindow(`https://www.threads.net/intent/post?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`),
    },
    {
      id: 'x',
      label: 'X',
      icon: <XIcon />,
      onClick: () => openShareWindow(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`),
    },
    {
      id: 'telegram',
      label: 'Telegram',
      icon: <TelegramIcon />,
      onClick: () => openShareWindow(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`),
    },
    {
      id: 'linkedin',
      label: 'LinkedIn',
      icon: <LinkedInIcon />,
      onClick: () => openShareWindow(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`),
    },
  ];

  const scrollBy = (dx) => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({ left: dx, behavior: 'smooth' });
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(3px)',
        zIndex: 2000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          width: '100%',
          maxWidth: '520px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.25)',
          overflow: 'hidden',
          border: '1px solid #e2e8f0',
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '1.1rem 1.35rem 0.75rem',
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
              Bagikan Buku
            </h3>
            {title && (
              <p style={{
                margin: '0.2rem 0 0',
                fontSize: '0.8rem',
                color: '#64748b',
                maxWidth: '410px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}>
                {title}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            style={{
              background: '#f1f5f9',
              border: 'none',
              borderRadius: '50%',
              width: 32,
              height: 32,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#475569',
            }}
          >
            <X size={17} />
          </button>
        </div>

        {/* Horizontal Circular Channels Bar (matching reference) */}
        <div style={{ position: 'relative', padding: '0.75rem 1rem 1rem' }}>
          <button
            type="button"
            onClick={() => scrollBy(-220)}
            aria-label="Geser kiri"
            style={{
              position: 'absolute',
              left: '8px',
              top: '36%',
              transform: 'translateY(-50%)',
              zIndex: 5,
              width: 30,
              height: 30,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(15, 23, 42, 0.58)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
            }}
          >
            <ChevronLeft size={17} />
          </button>

          <div
            ref={scrollRef}
            style={{
              display: 'flex',
              gap: '0.85rem',
              overflowX: 'auto',
              padding: '0.35rem 1.75rem',
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
            }}
          >
            {channels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={ch.onClick}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.45rem',
                  minWidth: '70px',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '50%',
                    background: ch.highlight ? '#dcfce7' : '#f1f5f9',
                    color: ch.highlight ? '#16a34a' : '#0f172a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: ch.highlight ? '1px solid #86efac' : '1px solid #e2e8f0',
                    transition: 'transform 0.15s ease, background 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'scale(1.06)';
                    if (!ch.highlight) e.currentTarget.style.background = '#e2e8f0';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'scale(1)';
                    if (!ch.highlight) e.currentTarget.style.background = '#f1f5f9';
                  }}
                >
                  {ch.icon}
                </span>
                <span style={{
                  fontSize: '0.76rem',
                  fontWeight: 500,
                  color: ch.highlight ? '#15803d' : '#334155',
                  whiteSpace: 'nowrap',
                }}>
                  {ch.label}
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => scrollBy(220)}
            aria-label="Geser kanan"
            style={{
              position: 'absolute',
              right: '8px',
              top: '36%',
              transform: 'translateY(-50%)',
              zIndex: 5,
              width: 30,
              height: 30,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(15, 23, 42, 0.58)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
            }}
          >
            <ChevronRight size={17} />
          </button>
        </div>

        {/* Direct URL Copy Bar */}
        <div style={{
          padding: '0 1.35rem 1.25rem',
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '0.45rem 0.5rem 0.45rem 0.85rem',
          }}>
            <input
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.target.select()}
              style={{
                flex: 1,
                border: 'none',
                background: 'transparent',
                fontSize: '0.8rem',
                color: '#475569',
                outline: 'none',
                minWidth: 0,
              }}
            />
            <button
              type="button"
              onClick={handleCopy}
              className="btn btn-primary"
              style={{
                padding: '0.4rem 0.85rem',
                fontSize: '0.78rem',
                fontWeight: 600,
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                flexShrink: 0,
                background: copied ? '#16a34a' : undefined,
                borderColor: copied ? '#16a34a' : undefined,
              }}
            >
              {copied ? <><Check size={14} /> Tersalin</> : <><Copy size={14} /> Salin</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ShareModal;
