import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Search, BookOpen, Loader2, X, Sparkles, RotateCcw, ArrowRight } from 'lucide-react';
import { SipenaAPI } from '../lib/api';
import BookAuthorsModal, { isLongAuthor } from '../components/BookAuthorsModal';
import '../components/BookRow.css';
import './BooksPage.css';

const CATEGORIES = [
  'Semua',
  'Naskah Kuno Nusantara',
  'Non Fiksi',
  'Anak-anak',
  'Biografi & Memoar',
  'Ekonomi & Management',
  'Fiksi',
  'Hukum & Politik',
  'Humaniora',
  'Inkubator Literasi',
  'Kesehatan',
  'Komik',
  'Lifestyle',
  'Pedoman / Standar',
  'Prosiding',
  'Laporan',
  'Majalah / Jurnal',
  'Religi',
  'Perjalanan'
];

const CATEGORY_COLORS = {
  'Naskah Kuno Nusantara': '#78350f',
  'Non Fiksi': '#334155',
  'Anak-anak': '#0ea5e9',
  'Biografi & Memoar': '#8b5cf6',
  'Ekonomi & Management': '#059669',
  'Fiksi': '#e11d48',
  'Hukum & Politik': '#4f46e5',
  'Humaniora': '#d97706',
  'Inkubator Literasi': '#2563eb',
  'Kesehatan': '#10b981',
  'Komik': '#f59e0b',
  'Lifestyle': '#ec4899',
  'Pedoman / Standar': '#d97706',
  'Prosiding': '#dc2626',
  'Laporan': '#059669',
  'Majalah / Jurnal': '#0891b2',
  'Religi': '#0284c7',
  'Perjalanan': '#14b8a6',
  // Backward compatibility
  'Sastra': '#1e3a8a',
  'Sejarah': '#b91c1c',
  'Budaya': '#047857',
  'Anak': '#0ea5e9',
  'Hukum': '#6b21a8',
  'Pendidikan': '#92400e',
  'Umum': '#475569'
};

const BooksPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [books, setBooks] = useState([]);
  const [similarBooks, setSimilarBooks] = useState([]);
  const [similarMeta, setSimilarMeta] = useState(null);
  const [availableYears, setAvailableYears] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '');
  const [category, setCategory] = useState(() => searchParams.get('category') || 'Semua');
  const [year, setYear] = useState(() => searchParams.get('year') || 'ALL');
  const [sort, setSort] = useState(() => searchParams.get('sort') || 'terbaru');
  const [authorModal, setAuthorModal] = useState(null);

  const hasActiveFilter = Boolean(search.trim() || category !== 'Semua' || year !== 'ALL' || sort !== 'terbaru');

  // Debounce keyword input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(handler);
  }, [search]);

  // Sinkronisasi filter ke URL query params
  useEffect(() => {
    const nextParams = {};
    if (debouncedSearch) nextParams.search = debouncedSearch;
    if (category !== 'Semua') nextParams.category = category;
    if (year !== 'ALL') nextParams.year = year;
    if (sort !== 'terbaru') nextParams.sort = sort;
    setSearchParams(nextParams, { replace: true });
  }, [debouncedSearch, category, year, sort]);

  const fetchBooks = async () => {
    try {
      setLoading(true);
      const params = {
        page,
        limit: 12,
        search: debouncedSearch || undefined,
        category: category !== 'Semua' ? category : undefined,
        year: year !== 'ALL' ? year : undefined,
        sort: sort !== 'terbaru' ? sort : undefined,
      };

      const res = await SipenaAPI.getBooks(params);
      if (res && res.data) {
        setBooks(res.data);
        setTotalPages(res.pagination?.totalPages || 1);
        setTotal(res.pagination?.total || 0);
        if (Array.isArray(res.availableYears)) {
          setAvailableYears(res.availableYears);
        }
        setSimilarBooks(Array.isArray(res.similarBooks) ? res.similarBooks : []);
        setSimilarMeta(res.similarMeta || null);
      } else if (Array.isArray(res)) {
        setBooks(res);
        setTotal(res.length);
        setTotalPages(1);
        setSimilarBooks([]);
        setSimilarMeta(null);
      }
    } catch (err) {
      console.error('Failed to fetch books:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBooks();
  }, [page, category, year, sort, debouncedSearch]);

  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setCategory('Semua');
    setYear('ALL');
    setSort('terbaru');
    setPage(1);
  };

  return (
    <main className="books-page">
      {/* ── Luminous Modern Hero Header ── */}
      <div className="books-hero-header">
        <div className="container">
          <div className="books-hero-badge">
            <BookOpen size={14} /> Koleksi Literatur &amp; Naskah Digital
          </div>
          <h1 className="books-hero-title">Katalog Buku SiPena</h1>
          <p className="books-hero-subtitle">
            Jelajahi berbagai koleksi buku ilmiah, naskah kuno nusantara, dan literatur resmi terbitan Perpusnas Press.
          </p>
        </div>
      </div>

      <div className="container books-content">
        {/* Search & Category Filter Toolbar */}
        <div className="books-toolbar">
          {/* Category Pills */}
          <div className="books-categories-scroll">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => { setCategory(cat); setPage(1); }}
                className={`category-pill ${category === cat ? 'active' : ''}`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search & Metadata Filter Controls */}
          <div className="books-filter-controls">
            <div className="books-search-box">
              <Search size={17} className="search-icon" />
              <input
                type="text"
                placeholder="Cari judul, penulis, kategori, tahun, atau ISBN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearch('')}
                  title="Hapus pencarian"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <select
              className="books-filter-select"
              value={year}
              onChange={(e) => { setYear(e.target.value); setPage(1); }}
              aria-label="Filter tahun terbit"
            >
              <option value="ALL">Semua Tahun</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>{yr}</option>
              ))}
            </select>

            <select
              className="books-filter-select"
              value={sort}
              onChange={(e) => { setSort(e.target.value); setPage(1); }}
              aria-label="Urutkan buku"
            >
              <option value="terbaru">Urutkan: Terbaru</option>
              <option value="tahun_terbaru">Tahun Terbit Terbaru</option>
              <option value="terpopuler">Paling Banyak Dibaca</option>
              <option value="terbanyak_unduh">Paling Banyak Diunduh</option>
              <option value="judul">Judul (A–Z)</option>
            </select>

            {hasActiveFilter && (
              <button
                type="button"
                className="books-reset-btn"
                onClick={handleResetFilters}
                title="Reset semua filter pencarian"
              >
                <RotateCcw size={14} /> Reset
              </button>
            )}
          </div>
        </div>

        {/* Results Counter */}
        <div className="books-results-meta">
          <span>Menampilkan <strong>{books.length}</strong> dari <strong>{total}</strong> koleksi buku</span>
          {category !== 'Semua' && (
            <span className="active-cat-tag">Kategori: <strong>{category}</strong></span>
          )}
          {year !== 'ALL' && (
            <span className="active-cat-tag">Tahun: <strong>{year}</strong></span>
          )}
          {debouncedSearch && (
            <span className="active-cat-tag">Kata kunci: <strong>&ldquo;{debouncedSearch}&rdquo;</strong></span>
          )}
        </div>

        {/* Loading State */}
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '5rem 0', gap: '1rem' }}>
            <Loader2 size={36} className="animate-spin" color="var(--accent-color, #2563eb)" />
            <span style={{ color: 'var(--text-secondary)' }}>Memuat katalog buku dari database...</span>
          </div>
        ) : books.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '5rem 0', color: 'var(--text-secondary)' }}>
            <BookOpen size={48} style={{ margin: '0 auto 1rem', opacity: 0.4 }} />
            <h3>Tidak ada buku yang ditemukan</h3>
            <p>Coba gunakan kata kunci pencarian lain atau pilih kategori Semua.</p>
          </div>
        ) : (
          /* Book Grid */
          <div className="books-grid">
            {books.map((book) => {
              const bgColor = CATEGORY_COLORS[book.category] || '#1e3a8a';
              const authorText = book.authorName || book.author || 'Penulis Anonim';
              const hasMultipleAuthors = isLongAuthor(authorText);

              return (
                <Link to={`/buku/${book.id}`} key={book.id} className="row-card">
                  <div className="row-cover" style={{ backgroundColor: bgColor }}>
                    {book.coverUrl ? (
                      <img
                        src={book.coverUrl}
                        alt={book.title}
                        className="row-cover-img"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                          const fallbackSpan = e.currentTarget.parentElement?.querySelector('.row-cover-title');
                          if (fallbackSpan) fallbackSpan.style.display = 'block';
                        }}
                      />
                    ) : null}
                    <span className="row-cover-title" style={book.coverUrl ? { display: 'none' } : {}}>{book.title}</span>
                    <div className="row-cover-overlay">
                      <span className="overlay-play">▶ Baca</span>
                    </div>
                  </div>
                  <div className="row-info">
                    <p className="row-book-title">{book.title}</p>
                    <div className="row-author-container">
                      <p className="row-book-author" title={authorText}>{authorText}</p>
                      {hasMultipleAuthors && (
                        <button
                          type="button"
                          className="row-author-more-btn"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setAuthorModal({
                              id: book.id,
                              title: book.title,
                              author: authorText,
                              coverUrl: book.coverUrl
                            });
                          }}
                          title="Lihat seluruh daftar penulis"
                        >
                          Selengkapnya
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: '0.35rem' }}>
                      <span title="Jumlah pembaca">👁️ {book.readCount || 0}</span>
                      <span>•</span>
                      <span title="Jumlah unduhan">📥 {book.downloadCount || 0}</span>
                      {book.ratingAvg > 0 && (
                        <>
                          <span>•</span>
                          <span style={{ color: '#fbbf24', fontWeight: 600 }}>★ {book.ratingAvg.toFixed(1)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {/* Real Dynamic Pagination with Windowing */}
        {totalPages > 1 && (() => {
          const getPageNumbers = () => {
            if (totalPages <= 7) {
              return Array.from({ length: totalPages }, (_, i) => i + 1);
            }
            if (page <= 4) {
              return [1, 2, 3, 4, 5, '...', totalPages];
            }
            if (page >= totalPages - 3) {
              return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
            }
            return [1, '...', page - 1, page, page + 1, '...', totalPages];
          };

          return (
            <div className="pagination" style={{ marginTop: '2.5rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              <button
                className="page-btn"
                disabled={page <= 1}
                onClick={() => { setPage(prev => Math.max(1, prev - 1)); window.scrollTo(0, 0); }}
                title="Halaman Sebelumnya"
              >
                <ChevronLeft size={16} />
              </button>

              {getPageNumbers().map((p, idx) => (
                p === '...' ? (
                  <span key={`dots-${idx}`} style={{ padding: '0.4rem 0.6rem', color: '#64748b', fontWeight: 600 }}>...</span>
                ) : (
                  <button
                    key={p}
                    className={`page-btn ${p === page ? 'active' : ''}`}
                    onClick={() => { setPage(p); window.scrollTo(0, 0); }}
                  >
                    {p}
                  </button>
                )
              ))}

              <button
                className="page-btn"
                disabled={page >= totalPages}
                onClick={() => { setPage(prev => Math.min(totalPages, prev + 1)); window.scrollTo(0, 0); }}
                title="Halaman Berikutnya"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          );
        })()}
        {/* Pencocokan Buku Serupa / Jenis yang Sama berbasis indeks metadata */}
        {!loading && debouncedSearch && similarBooks.length > 0 && similarMeta && (
          <section className="similar-books-section">
            <div className="similar-books-header">
              <div>
                <div className="similar-books-badge">
                  <Sparkles size={13} /> Pencocokan Metadata Otomatis
                </div>
                <h2 className="similar-books-title">
                  Buku Serupa / Jenis yang Sama
                </h2>
                <p className="similar-books-subtitle">
                  Koleksi lain dalam kategori <strong>{similarMeta.primaryCategory}</strong> ({similarMeta.totalSimilar} judul tersedia) berdasarkan hasil pencarian Anda.
                </p>
              </div>
              <button
                type="button"
                className="similar-books-more-btn"
                onClick={() => {
                  setCategory(similarMeta.primaryCategory);
                  setSearch('');
                  setDebouncedSearch('');
                  setYear('ALL');
                  setPage(1);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                Lihat Semua {similarMeta.primaryCategory} <ArrowRight size={15} />
              </button>
            </div>

            <div className="books-grid">
              {similarBooks.map((book) => {
                const bgColor = CATEGORY_COLORS[book.category] || '#1e3a8a';
                const authorText = book.authorName || book.author || 'Penulis Anonim';
                return (
                  <Link to={`/buku/${book.id}`} key={book.id} className="row-card">
                    <div className="row-cover" style={{ backgroundColor: bgColor }}>
                      {book.coverUrl ? (
                        <img
                          src={book.coverUrl}
                          alt={book.title}
                          className="row-cover-img"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                            const fallbackSpan = e.currentTarget.parentElement?.querySelector('.row-cover-title');
                            if (fallbackSpan) fallbackSpan.style.display = 'block';
                          }}
                        />
                      ) : null}
                      <span className="row-cover-title" style={book.coverUrl ? { display: 'none' } : {}}>{book.title}</span>
                      <div className="row-cover-overlay">
                        <span className="overlay-play">▶ Baca</span>
                      </div>
                    </div>
                    <div className="row-info">
                      <p className="row-book-title">{book.title}</p>
                      <p className="row-book-author" title={authorText}>{authorText}</p>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.73rem', color: 'var(--text-tertiary)', marginTop: '0.35rem' }}>
                        {book.year && (
                          <span style={{ background: '#eff6ff', color: '#1d4ed8', padding: '0.1rem 0.45rem', borderRadius: '999px', fontWeight: 600 }}>
                            {book.year}
                          </span>
                        )}
                        <span>{book.category}</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Modal Daftar Seluruh Penulis */}
      <BookAuthorsModal
        isOpen={!!authorModal}
        data={authorModal}
        onClose={() => setAuthorModal(null)}
      />
    </main>
  );
};

export default BooksPage;
