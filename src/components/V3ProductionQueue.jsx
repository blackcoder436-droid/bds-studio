import React, { useEffect, useState } from 'react';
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
  Bot,
  RotateCcw,
  Unlock,
  AlertTriangle,
  FileText,
  History,
  Save,
} from 'lucide-react';

function minsAgo(iso) {
  if (!iso) return '';
  const diff = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return diff === 0 ? 'just now' : `${diff}m ago`;
}

export default function V3ProductionQueue({
  episodes,
  productionStandard,
  onSaveProductionStandard,
  onRefresh,
  onCreateEpisode,
  onUpdateEpisode,
  onDeleteEpisode,
  onClearAllEpisodes,
  onOpenAnimationReview,
  onOpenUnifiedEditor,
  onOpenThumbnail,
}) {
  const [filter, setFilter] = useState('all'); // all | pending | claimed | uploaded | approved | attention
  const [addOpen, setAddOpen] = useState(false);
  const [stdOpen, setStdOpen] = useState(false);
  const [stdVersionInput, setStdVersionInput] = useState('');
  const [stdTextInput, setStdTextInput] = useState('');
  const [stdSaving, setStdSaving] = useState(false);
  const [selectedHistoryIdx, setSelectedHistoryIdx] = useState(-1);
  const [newTitle, setNewTitle] = useState('');
  const [newEn, setNewEn] = useState('');
  const [newSayadaw, setNewSayadaw] = useState('မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး');
  const [newSlot, setNewSlot] = useState('06:00');
  const [dailyCap, setDailyCap] = useState(6);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [notice, setNotice] = useState('');

  // Auto-refresh queue every 30s so user sees production progress without reloading
  useEffect(() => {
    const timer = setInterval(() => {
      if (onRefresh) onRefresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [onRefresh]);

  const counts = {
    pending: episodes.filter((e) => !e.skipped && (e.production_status || 'pending') === 'pending').length,
    claimed: episodes.filter((e) => !e.skipped && e.production_status === 'claimed').length,
    uploaded: episodes.filter((e) => !e.skipped && e.production_status === 'uploaded').length,
    approved: episodes.filter((e) => !e.skipped && (e.production_status === 'approved' || e.approved)).length,
    attention: episodes.filter((e) => !e.skipped && e.needs_attention).length,
  };

  const visible = episodes.filter((e) => {
    const st = e.production_status || (e.approved ? 'approved' : 'pending');
    if (filter === 'pending') return !e.skipped && st === 'pending';
    if (filter === 'claimed') return !e.skipped && st === 'claimed';
    if (filter === 'uploaded') return !e.skipped && st === 'uploaded';
    if (filter === 'approved') return !e.skipped && (st === 'approved' || e.approved);
    if (filter === 'attention') return !e.skipped && Boolean(e.needs_attention);
    return true;
  });

  const showNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 5000);
  };

  const handleBulkAutoProduce = async () => {
    setBulkBusy(true);
    try {
      const r = await fetch('/api/episodes/bulk-auto-produce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dailyCap }),
      });
      const d = await r.json();
      if (r.ok) {
        showNotice(`AI Auto-Produce queued ${d.queued_count} episode(s) (cap: ${dailyCap}). Production accounts will pick up on next poll.`);
        if (onRefresh) onRefresh();
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleAutoProduceSingle = async (ep) => {
    const st = ep.production_status || 'pending';
    if (st === 'claimed' || st === 'uploaded') {
      const ok = window.confirm(
        `Episode "${ep.burmeseTitle}" သည် လက်ရှိ ${st} ဖြစ်နေပါသည်။ Queue (pending) ထဲ ပြန်ထည့်ပြီး အသစ်ထုတ်ခိုင်းမလား?`
      );
      if (!ok) return;
    }
    const r = await fetch(`/api/episodes/${ep.id}/auto-produce`, { method: 'POST' });
    if (r.ok) {
      showNotice(`Queued "${ep.burmeseTitle}" for AI Auto-Produce.`);
      if (onRefresh) onRefresh();
    }
  };

  const handleRedo = async (ep) => {
    const reason = window.prompt(
      `Redo reason for "${ep.burmeseTitle}" (ဥပမာ - camera push-in ပါနေတယ်၊ static camera ပြန်ထုတ်):`,
      ep.redo_reason || ''
    );
    if (reason === null) return;
    const r = await fetch(`/api/episodes/${ep.id}/redo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason.trim() || 'QA failed — regenerate per scene_spec' }),
    });
    if (r.ok) {
      showNotice(`Marked "${ep.burmeseTitle}" for Redo -> returned to pending queue.`);
      if (onRefresh) onRefresh();
    }
  };

  const handleReleaseClaim = async (ep) => {
    const r = await fetch(`/api/episodes/${ep.id}/release-claim`, { method: 'POST' });
    if (r.ok) {
      showNotice(`Released claim on "${ep.burmeseTitle}" -> back to pending.`);
      if (onRefresh) onRefresh();
    }
  };

  const openStandardEditor = () => {
    if (!stdOpen && productionStandard) {
      setStdTextInput(productionStandard.standard_text || '');
      const m = String(productionStandard.version || 'v6').match(/^v(\d+)(?:\.(\d+))?$/i);
      const nextVer = m ? `v${Number(m[1]) + 1}` : `${productionStandard.version || 'v6'}.1`;
      setStdVersionInput(nextVer);
      setSelectedHistoryIdx(-1);
    }
    setStdOpen((v) => !v);
  };

  const handleSaveStandard = async () => {
    if (!stdVersionInput.trim() || !stdTextInput.trim() || !onSaveProductionStandard) return;
    setStdSaving(true);
    try {
      const res = await onSaveProductionStandard({
        version: stdVersionInput.trim(),
        standard_text: stdTextInput.trim(),
      });
      if (res?.ok) {
        showNotice(`Global Production Standard updated to ${res.production_standard.version} — all production accounts will read this on next claim.`);
        setStdOpen(false);
      } else {
        showNotice(`Error saving standard: ${res?.reason || 'unknown'}`);
      }
    } finally {
      setStdSaving(false);
    }
  };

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
      {/* Queue Summary Header (Section 1.5) */}
      <div
        className="card"
        style={{
          marginBottom: 12,
          padding: '10px 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className={`btn btn-xs ${filter === 'all' ? 'btn-primary' : ''}`} onClick={() => setFilter('all')}>
            All ({episodes.length})
          </button>
          <button className={`btn btn-xs ${filter === 'pending' ? 'btn-primary' : ''}`} onClick={() => setFilter('pending')}>
            Pending: {counts.pending}
          </button>
          <button className={`btn btn-xs ${filter === 'claimed' ? 'btn-primary' : ''}`} onClick={() => setFilter('claimed')}>
            Claimed: {counts.claimed}
          </button>
          <button className={`btn btn-xs ${filter === 'uploaded' ? 'btn-primary' : ''}`} onClick={() => setFilter('uploaded')}>
            Uploaded (QA): {counts.uploaded}
          </button>
          <button className={`btn btn-xs ${filter === 'approved' ? 'btn-primary' : ''}`} onClick={() => setFilter('approved')}>
            Approved: {counts.approved}
          </button>
          {counts.attention > 0 && (
            <button
              className={`btn btn-xs ${filter === 'attention' ? 'btn-danger' : ''}`}
              style={{ borderColor: '#ef4444', color: '#fca5a5' }}
              onClick={() => setFilter('attention')}
            >
              <AlertTriangle size={11} /> Needs attention: {counts.attention}
            </button>
          )}
        </div>

        {/* BDS-Style AI Auto-Produce Bulk Control */}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 4, fontSize: 11.5, color: 'var(--muted)' }}>
            <span>Daily Cap:</span>
            <input
              type="number"
              min={1}
              max={30}
              className="input"
              value={dailyCap}
              onChange={(e) => setDailyCap(Math.max(1, Number(e.target.value) || 6))}
              style={{ width: 52, padding: '3px 6px', fontSize: 12, textAlign: 'center' }}
            />
          </div>
          <button
            className="btn btn-xs"
            disabled={bulkBusy}
            onClick={handleBulkAutoProduce}
            style={{
              background: 'linear-gradient(135deg, #06b6d4, #8b5cf6)',
              color: '#ffffff',
              borderColor: 'rgba(139, 92, 246, 0.7)',
              fontWeight: 700,
              padding: '6px 12px',
            }}
          >
            <Bot size={13} /> {bulkBusy ? 'Queueing...' : `AI Auto-Produce All Pending (Max ${dailyCap})`}
          </button>
          <button className="btn btn-xs" onClick={openStandardEditor} style={{ borderColor: 'var(--gold)', color: 'var(--gold)' }}>
            <FileText size={12} /> Standard: {productionStandard?.version || 'v6'}
          </button>
          <button className="btn btn-primary btn-xs" onClick={() => setAddOpen((v) => !v)}>
            <Plus size={13} /> Add Episode
          </button>
          {episodes.length > 0 && onClearAllEpisodes && (
            <button
              className="btn btn-xs btn-danger"
              onClick={async () => {
                const ok = window.confirm(
                  `Queue ထဲက episode (${episodes.length}) ခုလုံး ဖျက်မှာ သေချာလား?\n(Upload လုပ်ထားတဲ့ MP4/MP3 Library နဲ့ 5TB Google Drive Backup တွေ လုံးဝမပျက်ပါ။)`
                );
                if (!ok) return;
                await onClearAllEpisodes();
              }}
              title="Clear entire Production Queue to start fresh (1 episode per day)"
            >
              <Trash2 size={12} /> Clear All ({episodes.length})
            </button>
          )}
          <button className="btn btn-xs" onClick={onRefresh} title="Auto-refreshes every 30s">
            <RefreshCw size={12} /> Sync
          </button>
        </div>
      </div>

      {notice && (
        <div
          className="card"
          style={{
            marginBottom: 12,
            padding: '8px 14px',
            borderColor: 'rgba(6, 182, 212, 0.5)',
            background: 'rgba(6, 182, 212, 0.1)',
            fontSize: 12.5,
            color: '#67e8f9',
          }}
        >
          🤖 {notice}
        </div>
      )}

      {/* Global Production Standard Editor + Version History (Section 4) */}
      {stdOpen && productionStandard && (
        <div className="card" style={{ marginBottom: 14, borderColor: 'rgba(245, 194, 107, 0.5)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
            <div>
              <strong style={{ fontSize: 14, color: 'var(--gold)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <FileText size={15} /> Global Production Standard ({productionStandard.version})
              </strong>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                Updated by <strong>{productionStandard.updated_by}</strong> •{' '}
                {productionStandard.updated_at ? new Date(productionStandard.updated_at).toLocaleString() : ''} •{' '}
                {(stdTextInput || '').length.toLocaleString()} chars (No truncation — up to 10,000+ chars)
              </div>
            </div>
            <button className="btn btn-xs" onClick={() => setStdOpen(false)}>Close</button>
          </div>

          <div className="v3-split-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <textarea
                className="textarea"
                rows={12}
                value={stdTextInput}
                onChange={(e) => setStdTextInput(e.target.value)}
                style={{ fontSize: 12, lineHeight: 1.55, fontFamily: 'monospace' }}
                placeholder="Global Production Standard text..."
              />
              <div className="row" style={{ gap: 8 }}>
                <div style={{ width: 130 }}>
                  <input
                    className="input"
                    value={stdVersionInput}
                    onChange={(e) => setStdVersionInput(e.target.value)}
                    placeholder="New version (e.g. v7)"
                  />
                </div>
                <button
                  className="btn btn-gold btn-xs"
                  disabled={stdSaving || !stdVersionInput.trim() || !stdTextInput.trim()}
                  onClick={handleSaveStandard}
                  style={{ padding: '7px 14px' }}
                >
                  <Save size={13} /> {stdSaving ? 'Saving...' : `Save as ${stdVersionInput || 'New Version'}`}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 5 }}>
                <History size={13} color="#22d3ee" /> Version History ({(productionStandard.history || []).length})
              </strong>
              {(productionStandard.history || []).length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  No archived versions yet. Saving a new version archives the current one here.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                  {productionStandard.history.map((h, i) => (
                    <button
                      key={`${h.version}-${i}`}
                      className={`btn btn-xs ${selectedHistoryIdx === i ? 'btn-primary' : ''}`}
                      style={{ justifyContent: 'space-between', textAlign: 'left' }}
                      onClick={() => setSelectedHistoryIdx(selectedHistoryIdx === i ? -1 : i)}
                    >
                      <span><strong>{h.version}</strong> ({h.updated_by})</span>
                      <span style={{ fontSize: 10.5, opacity: 0.8 }}>{(h.standard_text || '').length} ch</span>
                    </button>
                  ))}
                </div>
              )}
              {selectedHistoryIdx >= 0 && productionStandard.history?.[selectedHistoryIdx] && (
                <div style={{ marginTop: 4 }}>
                  <div style={{ fontSize: 11, color: 'var(--gold)', marginBottom: 4 }}>
                    Archived {productionStandard.history[selectedHistoryIdx].version} ({new Date(productionStandard.history[selectedHistoryIdx].updated_at).toLocaleString()}):
                  </div>
                  <textarea
                    className="textarea"
                    rows={6}
                    readOnly
                    value={productionStandard.history[selectedHistoryIdx].standard_text}
                    style={{ fontSize: 11, lineHeight: 1.45 }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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

      {/* Responsive Episode Cards Grid */}
      <div className="v3-queue-grid">
        {visible.map((ep) => {
          const prodStatus = ep.production_status || (ep.approved ? 'approved' : 'pending');
          const animStatus = ep.animation?.status || 'pending';
          const audioStatus = ep.audio?.status || 'pending';
          const subsCount = ep.subtitles?.segments?.length || 0;
          const exportStatus = ep.export?.status || 'pending';
          const lastLog = (ep.production_logs || []).slice(-1)[0];

          const statusBadgeStyle =
            prodStatus === 'approved'
              ? { bg: 'rgba(34,197,94,0.16)', border: 'rgba(34,197,94,0.5)', color: '#4ade80', label: 'APPROVED ✓' }
              : prodStatus === 'uploaded'
                ? { bg: 'rgba(168,85,247,0.18)', border: 'rgba(168,85,247,0.5)', color: '#d8b4fe', label: `Waiting Master Brain QA${ep.produced_by ? ` (${ep.produced_by})` : ''}` }
                : prodStatus === 'claimed'
                  ? {
                      bg: 'rgba(59,130,246,0.18)',
                      border: 'rgba(59,130,246,0.5)',
                      color: '#93c5fd',
                      label: `Producing… by ${ep.claimed_by || 'worker'} · claimed ${minsAgo(ep.claimed_at)} · hb ${minsAgo(ep.heartbeat_at)}`,
                    }
                  : {
                      bg: 'rgba(245,158,11,0.16)',
                      border: 'rgba(245,158,11,0.5)',
                      color: '#fcd34d',
                      label: ep.queued_at ? `Queued (${minsAgo(ep.queued_at)}) — waiting for production account` : 'Pending — ready to queue',
                    };

          return (
            <div
              key={ep.id}
              className="card"
              style={{
                opacity: ep.skipped ? 0.55 : 1,
                borderColor: ep.needs_attention
                  ? 'rgba(239, 68, 68, 0.65)'
                  : prodStatus === 'approved'
                    ? 'rgba(34, 197, 94, 0.35)'
                    : 'var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              {/* Card Header */}
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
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

                <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <span
                    style={{
                      background: statusBadgeStyle.bg,
                      border: `1px solid ${statusBadgeStyle.border}`,
                      color: statusBadgeStyle.color,
                      borderRadius: 999,
                      padding: '3px 9px',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    {statusBadgeStyle.label}
                  </span>
                  {ep.needs_attention && (
                    <span
                      style={{
                        background: 'rgba(239,68,68,0.2)',
                        border: '1px solid #ef4444',
                        color: '#fca5a5',
                        borderRadius: 999,
                        padding: '3px 8px',
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      Needs Attention ({ep.attempt_count}/3)
                    </span>
                  )}
                </div>
              </div>

              {/* Redo Reason Banner */}
              {ep.redo_reason && (
                <div
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    background: 'rgba(239, 68, 68, 0.14)',
                    border: '1px solid rgba(239, 68, 68, 0.45)',
                    color: '#fca5a5',
                    fontSize: 11.5,
                  }}
                >
                  <strong>Redo:</strong> {ep.redo_reason}
                </div>
              )}

              {/* Card Body: Mini Preview + Status Pills + Scene Spec summary */}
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

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                    <span className={`pill ${animStatus === 'approved' ? 'ok' : ''}`}>Anim: {animStatus}</span>
                    <span className={`pill ${audioStatus === 'ready' ? 'ok' : ''}`}>MP3: {audioStatus}</span>
                    <span className={`pill ${subsCount > 0 ? 'ok' : ''}`}>Subs: {subsCount > 0 ? `${subsCount}` : 'pending'}</span>
                    <span className={`pill ${exportStatus === 'done' ? 'ok' : ''}`}>Video: {exportStatus}</span>
                    <span className="pill">Attempts: {ep.attempt_count || 0}/3</span>
                  </div>
                  {ep.scene_spec?.place && (
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      Scene: {ep.scene_spec.place} ({ep.scene_spec.time_of_day}) • {ep.scene_spec.colour}
                    </div>
                  )}
                  <div style={{ fontSize: 10.5, color: 'var(--dim)' }}>
                    ID: <code>{ep.id}</code>
                    {lastLog ? ` • Last: ${lastLog.from}→${lastLog.to} (${lastLog.actor}${lastLog.note ? `: ${lastLog.note}` : ''})` : ''}
                  </div>
                </div>
              </div>

              {/* Card Action Bar */}
              <div
                className="row"
                style={{
                  justifyContent: 'space-between',
                  paddingTop: 10,
                  borderTop: '1px solid var(--border)',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-xs"
                    disabled={prodStatus === 'approved'}
                    onClick={() => handleAutoProduceSingle(ep)}
                    style={{
                      background: prodStatus === 'approved' ? undefined : 'linear-gradient(135deg, rgba(6,182,212,0.22), rgba(139,92,246,0.28))',
                      borderColor: prodStatus === 'approved' ? undefined : 'rgba(139,92,246,0.6)',
                      color: prodStatus === 'approved' ? undefined : '#e9d5ff',
                    }}
                    title="Queue this episode for Production Muse accounts"
                  >
                    <Bot size={12} /> AI Auto-Produce
                  </button>

                  <button
                    className={`btn btn-xs ${ep.approved ? '' : 'btn-primary'}`}
                    onClick={() =>
                      onUpdateEpisode(ep.id, {
                        approved: !ep.approved,
                        production_status: !ep.approved ? 'approved' : 'pending',
                        skipped: false,
                      })
                    }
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

                  {prodStatus !== 'approved' && (
                    <button className="btn btn-xs" onClick={() => handleRedo(ep)} title="Reject & request Redo with reason">
                      <RotateCcw size={12} color="#f87171" /> Redo
                    </button>
                  )}

                  {prodStatus === 'claimed' && (
                    <button className="btn btn-xs" onClick={() => handleReleaseClaim(ep)} title="Force release stale/stuck claim">
                      <Unlock size={12} color="#fbbf24" /> Release Claim
                    </button>
                  )}

                  <button className="btn btn-xs" onClick={() => onOpenAnimationReview(ep)}>
                    <Film size={12} color="#22d3ee" /> 1. Anim
                  </button>
                  <button className="btn btn-xs" onClick={() => onOpenUnifiedEditor(ep)}>
                    <Sliders size={12} color="#f5c26b" /> 2. Editor
                  </button>
                  <button className="btn btn-xs" onClick={() => onOpenThumbnail(ep)}>
                    <ImageIcon size={12} /> 3. Thumb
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

      {episodes.length === 0 && (
        <div
          className="card"
          style={{
            marginTop: 14,
            padding: '32px 20px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            borderColor: 'rgba(245, 194, 107, 0.35)',
          }}
        >
          <strong className="font-serif-my" style={{ fontSize: 16, color: 'var(--gold)' }}>
            တစ်နေ့ ၁ ပုဒ် စနစ်တကျ ထုတ်လုပ်ရန် အသင့်ဖြစ်ပါပြီ
          </strong>
          <div style={{ fontSize: 12.5, color: 'var(--muted)', maxWidth: 460 }}>
            Queue ရှင်းလင်းသွားပါပြီ — ဒီနေ့ထုတ်မယ့် တရားတော် ၁ ပုဒ်တည်းကိုပဲ ထည့်ပြီး Animation → MP3 (Verify) → AI SRT → 1080p Export → YouTube အပြီးတင်ပါ။
          </div>
          <button className="btn btn-primary" onClick={() => setAddOpen(true)}>
            <Plus size={14} /> Add Today&apos;s Dhamma Episode
          </button>
        </div>
      )}
    </div>
  );
}
