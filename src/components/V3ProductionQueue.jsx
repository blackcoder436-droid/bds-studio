import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Film,
  Sliders,
  Image as ImageIcon,
  SkipForward,
  Trash2,
  Plus,
  RefreshCw,
  Clock,
  Sparkles,
  Download,
} from 'lucide-react';

export default function V3ProductionQueue({
  episodes,
  onRefresh,
  onCreateEpisode,
  onUpdateEpisode,
  onDeleteEpisode,
  onOpenAnimationReview,
  onOpenUnifiedEditor,
  onOpenThumbnail,
}) {
  const [filter, setFilter] = useState('all'); // all | approved | pending
  const [addOpen, setAddOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newEn, setNewEn] = useState('');
  const [newSayadaw, setNewSayadaw] = useState('မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး');
  const [newSlot, setNewSlot] = useState('06:00');

  const approvedCount = episodes.filter((e) => e.approved && !e.skipped).length;
  const visible = episodes.filter((e) => {
    if (filter === 'approved') return e.approved && !e.skipped;
    if (filter === 'pending') return !e.approved && !e.skipped;
    return true;
  });

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await onCreateEpisode({
      slotTime: newSlot,
      burmeseTitle: newTitle.trim(),
      englishSubtitle: newEn.trim() || 'DHAMMA',
      sayadawName: newSayadaw.trim(),
    });
    setNewTitle('');
    setNewEn('');
    setAddOpen(false);
  };

  return (
    <div className="hub-page" style={{ padding: '14px 18px' }}>
      {/* Top Broadcast-Style Control Bar */}
      <div
        className="card"
        style={{
          marginBottom: 14,
          padding: '10px 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div className="row" style={{ gap: 8 }}>
          <button className={`btn btn-xs ${filter === 'all' ? 'btn-primary' : ''}`} onClick={() => setFilter('all')}>
            All ({episodes.length})
          </button>
          <button
            className={`btn btn-xs ${filter === 'approved' ? 'btn-primary' : ''}`}
            onClick={() => setFilter('approved')}
          >
            Approved ({approvedCount})
          </button>
          <button
            className={`btn btn-xs ${filter === 'pending' ? 'btn-primary' : ''}`}
            onClick={() => setFilter('pending')}
          >
            Pending ({episodes.length - approvedCount})
          </button>
          <span className="pill ok">
            <CheckCircle2 size={11} /> {approvedCount}/{episodes.length} Approved
          </span>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-primary btn-xs" onClick={() => setAddOpen((v) => !v)}>
            <Plus size={13} /> Add Episode Slot
          </button>
          <button className="btn btn-xs" onClick={onRefresh}>
            <RefreshCw size={12} /> Sync Muse MCP
          </button>
        </div>
      </div>

      {/* Inline Add Episode Form */}
      {addOpen && (
        <form className="card" onSubmit={handleAdd} style={{ marginBottom: 14 }}>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div style={{ width: 95 }}>
              <label className="label">Slot Time</label>
              <input className="input" value={newSlot} onChange={(e) => setNewSlot(e.target.value)} placeholder="06:00" />
            </div>
            <div style={{ flex: 1, minWidth: 180 }}>
              <label className="label">တရားတော်အမည် (Burmese)</label>
              <input
                className="input font-serif-my"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="ဥပမာ - မေတ္တာသုတ်"
                required
              />
            </div>
            <div style={{ flex: 1, minWidth: 160 }}>
              <label className="label">English Subtitle</label>
              <input
                className="input"
                value={newEn}
                onChange={(e) => setNewEn(e.target.value)}
                placeholder="METTA SUTTA"
              />
            </div>
            <div style={{ flex: 1, minWidth: 180 }}>
              <label className="label">ဆရာတော်ဘွဲ့</label>
              <input className="input" value={newSayadaw} onChange={(e) => setNewSayadaw(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary btn-xs" style={{ height: 34 }}>
              Create Slot
            </button>
            <button type="button" className="btn btn-xs" style={{ height: 34 }} onClick={() => setAddOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* 2-Column BDS Broadcast-Style Episode Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(520px, 1fr))', gap: 14 }}>
        {visible.map((ep) => {
          const animStatus = ep.animation?.status || 'pending';
          const audioStatus = ep.audio?.status || 'pending';
          const subsCount = ep.subtitles?.segments?.length || 0;
          const subsStatus = subsCount > 0 ? `${subsCount} cues` : 'pending';
          const exportStatus = ep.export?.status || 'pending';

          return (
            <div
              key={ep.id}
              className="card"
              style={{
                opacity: ep.skipped ? 0.55 : 1,
                borderColor: ep.approved ? 'rgba(34, 197, 94, 0.35)' : 'var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {/* Card Header: Time Slot + Title + Badges */}
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div className="row" style={{ gap: 10 }}>
                  <span
                    style={{
                      background: 'rgba(6, 182, 212, 0.16)',
                      border: '1px solid rgba(6, 182, 212, 0.4)',
                      color: '#22d3ee',
                      borderRadius: 6,
                      padding: '4px 8px',
                      fontSize: 12,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Clock size={11} /> {ep.slotTime || '06:00'}
                  </span>
                  <div>
                    <div className="font-serif-my" style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>
                      {ep.burmeseTitle}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                      {ep.englishSubtitle} • {ep.sayadawName || 'ကြာရိပ်ဓမ္မ'}
                    </div>
                  </div>
                </div>

                <div className="row" style={{ gap: 6 }}>
                  {ep.approved ? (
                    <span className="pill ok">APPROVED ✓</span>
                  ) : (
                    <span className="pill">PENDING</span>
                  )}
                  {exportStatus === 'done' && (
                    <span
                      className="pill ok"
                      style={{ background: 'rgba(245, 194, 107, 0.15)', color: '#f5c26b', borderColor: '#f5c26b' }}
                    >
                      READY
                    </span>
                  )}
                </div>
              </div>

              {/* Card Body: Mini Animation Preview + 4 Pipeline Status Pills */}
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div
                  style={{
                    width: 118,
                    height: 68,
                    borderRadius: 7,
                    overflow: 'hidden',
                    background: '#09090d',
                    border: '1px solid var(--border)',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {ep.animation?.url ? (
                    <video
                      src={ep.animation.url}
                      muted
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <Sparkles size={18} style={{ color: 'var(--dim)' }} />
                  )}
                </div>

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <span className={`pill ${animStatus === 'approved' ? 'ok' : ''}`}>
                      Anim: {animStatus}
                    </span>
                    <span className={`pill ${audioStatus === 'ready' ? 'ok' : ''}`}>
                      MP3: {audioStatus}
                    </span>
                    <span className={`pill ${subsCount > 0 ? 'ok' : ''}`}>
                      Subs: {subsStatus}
                    </span>
                    <span className={`pill ${exportStatus === 'done' ? 'ok' : ''}`}>
                      Video: {exportStatus}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--dim)' }}>
                    ID: <code>{ep.id}</code> • {ep.rounds || 1}x Round(s)
                  </div>
                </div>
              </div>

              {/* Card Action Bar (BDS Broadcast Admin style) */}
              <div
                className="row"
                style={{
                  justifyContent: 'space-between',
                  paddingTop: 10,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <div className="row" style={{ gap: 6 }}>
                  <button
                    className={`btn btn-xs ${ep.approved ? '' : 'btn-primary'}`}
                    onClick={() => onUpdateEpisode(ep.id, { approved: !ep.approved, skipped: false })}
                  >
                    {ep.approved ? (
                      <>
                        <XCircle size={12} /> Revoke
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={12} /> Approve
                      </>
                    )}
                  </button>

                  <button className="btn btn-xs" onClick={() => onOpenAnimationReview(ep)}>
                    <Film size={12} color="#22d3ee" /> 1. Animation Review
                  </button>

                  <button className="btn btn-xs" onClick={() => onOpenUnifiedEditor(ep)}>
                    <Sliders size={12} color="#f5c26b" /> 2. 3-in-1 Editor
                  </button>

                  <button className="btn btn-xs" onClick={() => onOpenThumbnail(ep)}>
                    <ImageIcon size={12} /> 3. Thumbnail
                  </button>

                  {ep.export?.downloadVideoUrl && (
                    <a className="btn btn-primary btn-xs" href={ep.export.downloadVideoUrl} download>
                      <Download size={12} /> MP4
                    </a>
                  )}
                </div>

                <div className="row" style={{ gap: 5 }}>
                  <button
                    className="btn btn-xs"
                    onClick={() => onUpdateEpisode(ep.id, { skipped: !ep.skipped })}
                    title="Skip slot"
                  >
                    <SkipForward size={12} /> {ep.skipped ? 'Unskip' : 'Skip'}
                  </button>
                  <button
                    className="btn btn-xs btn-danger"
                    onClick={() => onDeleteEpisode(ep.id)}
                    title="Delete episode"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
