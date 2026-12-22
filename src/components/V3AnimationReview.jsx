import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Upload,
  Copy,
  Check,
  RefreshCw,
  Film,
  MessageSquare,
  Send,
  AlertTriangle,
} from 'lucide-react';

function minsAgo(iso) {
  if (!iso) return '';
  const diff = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return diff === 0 ? 'just now' : `${diff}m ago`;
}

export default function V3AnimationReview({
  episode,
  productionStandard,
  library,
  onRefresh,
  onUpdateEpisode,
  onBackToQueue,
  onApproveAndOpenEditor,
}) {
  const [previewSpeed, setPreviewSpeed] = useState(episode.animation?.speed || 1.0);
  const [revisionNote, setRevisionNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [submittingRev, setSubmittingRev] = useState(false);
  const [approving, setApproving] = useState(false);
  const [revFeedback, setRevFeedback] = useState('');
  const [uploading, setUploading] = useState(false);

  const anim = episode.animation || {};
  const versions = anim.versions || [];
  const prodStatus = episode.production_status || (episode.approved ? 'approved' : 'pending');

  // Auto-refresh every 30s so user sees pending -> claimed (prod-acc-01) -> uploaded live
  useEffect(() => {
    const timer = setInterval(() => {
      if (onRefresh) onRefresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [onRefresh]);

  const handleSelectLibraryAnim = async (item) => {
    const exists = versions.some((v) => v.file === item.filename);
    const nextVersions = exists
      ? versions
      : [...versions, { file: item.filename, url: item.url, label: `v${versions.length + 1}`, createdAt: Date.now() }];
    await onUpdateEpisode(episode.id, {
      animation: {
        ...anim,
        status: 'review',
        file: item.filename,
        url: item.url,
        mediaType: item.mediaType || 'video',
        versions: nextVersions,
      },
    });
  };

  const handleUploadNewAnim = async (file) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const resp = await fetch('/api/upload/media', { method: 'POST', body: form });
      const d = await resp.json();
      if (resp.ok) {
        await handleSelectLibraryAnim(d);
        onRefresh();
      }
    } finally {
      setUploading(false);
    }
  };

  const museRevisionPrompt = `ကြာရိပ်ဓမ္မ Studio Episode "${episode.burmeseTitle}" (episode_id="${episode.id}") အတွက် Animation ကို အောက်ပါအတိုင်း ပြင်ဆင်ပြီး ထပ်ထုတ်ပေးပါ —

ပြင်ဆင်ရန် မှတ်ချက်: ${revisionNote.trim() || episode.redo_reason || 'ရွှေရောင်ဗုဒ္ဓဆင်းတုတော် ငြိမ်နေပြီး တိမ်/မြူ/ရေလှိုင်း/ကြာပန်း ဖြည်းဖြည်းလှုပ်ရှားနေတဲ့ 16:9 10s seamless loop (စာသား/watermark လုံးဝမပါ)'}

ထုတ်ပြီးရင် MCP upload_animation နဲ့ တင်ပြီး update_episode(episode_id="${episode.id}", animation_id=...) နဲ့ တိုက်ရိုက် ချိတ်ပေးပါ။`;

  // Atomic Revision Submit -> server writes Revision History + production_status="pending" + redo_reason + queued_at + log
  const handleSubmitRevision = async () => {
    const text = revisionNote.trim();
    if (!text) return;
    if (prodStatus === 'approved' || episode.approved || episode.youtube?.status === 'uploaded') {
      const ok = window.confirm(
        `ဒီ episode ("${episode.burmeseTitle}") က approve / publish ပြီးသား ဖြစ်ပါတယ်။ တကယ် revision ပြန်လုပ်မှာလား?`
      );
      if (!ok) return;
    }
    setSubmittingRev(true);
    setRevFeedback('');
    try {
      const resp = await fetch(`/api/episodes/${episode.id}/revision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: text }),
      });
      const d = await resp.json();
      if (!resp.ok || !d.ok) {
        setRevFeedback(`Error: ${d.error || d.reason || 'Failed to submit revision'}`);
        return;
      }
      setRevisionNote('');
      const ownerNote = d.episode?.assigned_to ? ` (Owner: ${d.episode.assigned_to})` : '';
      setRevFeedback(`Revision queued (pending)${ownerNote} — Staggered cron (~5 min) အတွင်း owner account က အလိုအလျောက် ပြန်ထုတ်ပေးပါမယ်။`);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setRevFeedback(`Error: ${err.message || String(err)}`);
    } finally {
      setSubmittingRev(false);
    }
  };

  const copyPromptOnly = () => {
    navigator.clipboard?.writeText(museRevisionPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Atomic Approve -> syncs approved=true, animation.status="approved", production_status="approved", redo_reason=null, log
  const handleApprove = async () => {
    setApproving(true);
    try {
      const resp = await fetch(`/api/episodes/${episode.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speed: previewSpeed }),
      });
      if (resp.ok) {
        if (onRefresh) await onRefresh();
        onApproveAndOpenEditor();
      }
    } finally {
      setApproving(false);
    }
  };

  const ownerStaleHours = episode.queued_at ? (Date.now() - Date.parse(episode.queued_at)) / 3600000 : 0;
  const canReleaseOwner = Boolean(
    episode.assigned_to &&
    (ownerStaleHours > 2 || (episode.attempt_count || 0) >= 3)
  );
  const releaseOwnerReason =
    ownerStaleHours > 2
      ? `Owner ${episode.assigned_to} no pickup > 2h`
      : `Attempt ${episode.attempt_count || 0}/3 reached`;

  const handleReleaseOwner = async () => {
    const ok = window.confirm(`Release owner "${episode.assigned_to}" (${releaseOwnerReason}) so any production account can claim this redo?`);
    if (!ok) return;
    const resp = await fetch(`/api/episodes/${episode.id}/release-owner`, { method: 'POST' });
    if (resp.ok && onRefresh) await onRefresh();
  };

  const prodBadge = episode.needs_attention
    ? { bg: 'rgba(239,68,68,0.2)', border: '#ef4444', color: '#fca5a5', text: `Needs Attention (Attempt ${episode.attempt_count || 0})` }
    : prodStatus === 'approved'
      ? { bg: 'rgba(34,197,94,0.16)', border: 'rgba(34,197,94,0.5)', color: '#4ade80', text: 'Approved ✓' }
      : prodStatus === 'uploaded'
        ? { bg: 'rgba(168,85,247,0.18)', border: 'rgba(168,85,247,0.5)', color: '#d8b4fe', text: `Uploaded${episode.produced_by ? ` by ${episode.produced_by}` : ''} — Waiting QA` }
        : prodStatus === 'claimed'
          ? {
              bg: 'rgba(59,130,246,0.18)',
              border: 'rgba(59,130,246,0.5)',
              color: '#93c5fd',
              text: `Claimed — ${episode.claimed_by || 'worker'} (${minsAgo(episode.claimed_at)})`,
            }
          : {
              bg: 'rgba(245,158,11,0.16)',
              border: 'rgba(245,158,11,0.5)',
              color: '#fcd34d',
              text: episode.assigned_to
                ? `Pending — owner: ${episode.assigned_to}${episode.queued_at ? ` (${minsAgo(episode.queued_at)})` : ''}`
                : `Pending (Queued${episode.queued_at ? ` ${minsAgo(episode.queued_at)}` : ''} — waiting for production account)`,
            };

  return (
    <div className="hub-page" style={{ padding: '14px 18px' }}>
      {/* Header with Live MCP Production Status Badge */}
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button className="btn btn-xs" onClick={onBackToQueue}>
            <ArrowLeft size={13} /> Back to Queue
          </button>
          <strong className="font-serif-my" style={{ fontSize: 16, color: 'var(--gold)' }}>
            Animation Review — {episode.burmeseTitle}
          </strong>
          <span
            style={{
              background: prodBadge.bg,
              border: `1px solid ${prodBadge.border}`,
              color: prodBadge.color,
              borderRadius: 999,
              padding: '3px 10px',
              fontSize: 11.5,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            {episode.needs_attention && <AlertTriangle size={12} />}
            {prodBadge.text}
          </span>
          <span className="pill" style={{ fontSize: 11 }}>
            Attempt {episode.attempt_count || 0}
          </span>
          <span
            className="pill"
            style={{ fontSize: 11, borderColor: 'rgba(245, 194, 107, 0.45)', color: 'var(--gold)' }}
          >
            Standard: {productionStandard?.version || 'v6'}
          </span>
          {episode.standard_version_at_claim && (
            <span className="pill" style={{ fontSize: 11, color: '#93c5fd', borderColor: 'rgba(59,130,246,0.45)' }}>
              Claimed w/ {episode.standard_version_at_claim}
            </span>
          )}
        </div>

        <button className="btn btn-xs" onClick={onRefresh} title="Auto-refreshes every 30s">
          <RefreshCw size={12} /> Sync Live Status (30s auto)
        </button>
      </div>

      {/* Live Redo Reason Banner (visible when pending/claimed after a revision) */}
      {episode.redo_reason && (prodStatus === 'pending' || prodStatus === 'claimed') && (
        <div
          className="card"
          style={{
            marginBottom: 12,
            padding: '9px 14px',
            borderColor: 'rgba(245, 158, 11, 0.55)',
            background: 'rgba(245, 158, 11, 0.1)',
            fontSize: 12.5,
            color: '#fde68a',
          }}
        >
          <strong>Active Revision / Redo Reason:</strong> {episode.redo_reason}
          {episode.assigned_to && prodStatus === 'pending' && (
            <span style={{ marginLeft: 10, color: '#fcd34d' }}>
              (Owner-only redo: <strong>{episode.assigned_to}</strong>)
            </span>
          )}
          {prodStatus === 'claimed' && episode.claimed_by && (
            <span style={{ marginLeft: 10, color: '#93c5fd' }}>
              (Picked up by <strong>{episode.claimed_by}</strong> — claimed {minsAgo(episode.claimed_at)})
            </span>
          )}
          {canReleaseOwner && (
            <button
              className="btn btn-xs btn-danger"
              onClick={handleReleaseOwner}
              style={{ marginLeft: 12 }}
              title={releaseOwnerReason}
            >
              Reassign / Release Owner ({releaseOwnerReason})
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 0.75fr', gap: 16, alignItems: 'start' }}>
        {/* Left: Full 16:9 Clean Animation Player + Approval Gate */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '16 / 9',
              background: '#000',
              borderRadius: 8,
              overflow: 'hidden',
              border: '1px solid var(--border)',
            }}
          >
            {anim.url ? (
              <video
                key={anim.url}
                src={anim.url}
                controls
                autoPlay
                loop
                muted
                playsInline
                ref={(el) => {
                  if (el) el.playbackRate = previewSpeed;
                }}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--dim)',
                }}
              >
                <Film size={36} style={{ opacity: 0.45, marginBottom: 8 }} />
                <div>Animation မရွေးရသေးပါ — ညာဘက်မှ Muse Library ရွေးပါ (သို့) Upload တင်ပါ</div>
              </div>
            )}
          </div>

          {/* Version Switcher & Speed Check */}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="row" style={{ gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>Versions:</span>
              {versions.map((v) => (
                <button
                  key={v.file}
                  className={`btn btn-xs ${anim.file === v.file ? 'btn-primary' : ''}`}
                  onClick={() =>
                    onUpdateEpisode(episode.id, {
                      animation: { ...anim, file: v.file, url: v.url },
                    })
                  }
                >
                  {v.label}
                </button>
              ))}
              {versions.length === 0 && <span style={{ fontSize: 11.5, color: 'var(--dim)' }}>None yet</span>}
            </div>

            <div className="row">
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>Speed Check:</span>
              {[0.75, 1.0, 1.25].map((sp) => (
                <button
                  key={sp}
                  className={`btn btn-xs ${previewSpeed === sp ? 'btn-primary' : ''}`}
                  onClick={() => setPreviewSpeed(sp)}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div
            className="row"
            style={{
              justifyContent: 'space-between',
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
            }}
          >
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              ဘုရားမျက်နှာတော် မပျက်၊ Loop ချောပြီး စိတ်တိုင်းကျမှ Approve နှိပ်ပါ
            </span>
            <button
              className="btn btn-primary"
              disabled={!anim.file || approving}
              onClick={handleApprove}
              style={{ padding: '9px 16px' }}
            >
              <CheckCircle2 size={15} /> {approving ? 'Approving...' : 'Approve Animation & Open 3-in-1 Editor'} <ArrowRight size={15} />
            </button>
          </div>
        </div>

        {/* Right: Atomic Revision Submit (Auto-Produce Re-Queue) + Library Picker */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 13.5, color: 'var(--gold)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <MessageSquare size={14} /> မကြိုက်တာရှိရင် Revision တင်ပြီး Auto-Produce ပြန်ခိုင်းရန်
            </strong>
            <textarea
              className="textarea"
              rows={3}
              placeholder="ဥပမာ - camera zoom ပါနေတယ်၊ ငြိမ်အောင်ပြန်ထုတ်ပေးပါ / ကြာပန်းအရောင် ပိုလင်းစေချင်တယ်..."
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
            />
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn btn-primary btn-xs"
                disabled={!revisionNote.trim() || submittingRev}
                onClick={handleSubmitRevision}
                style={{ flex: 1, padding: '8px 12px' }}
              >
                <Send size={13} />
                {submittingRev ? 'Submitting & Re-Queueing...' : 'Submit Revision & Re-Queue (Auto-Produce)'}
              </button>
              <button
                className="btn btn-xs"
                onClick={copyPromptOnly}
                style={{ padding: '8px 10px' }}
                title="Optional manual copy for Muse chat"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </div>

            {revFeedback && (
              <div
                style={{
                  fontSize: 11.5,
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: revFeedback.startsWith('Error') ? 'rgba(239,68,68,0.15)' : 'rgba(34,197,94,0.14)',
                  color: revFeedback.startsWith('Error') ? '#fca5a5' : '#86efac',
                }}
              >
                {revFeedback}
              </div>
            )}

            {(anim.revisionNotes || []).length > 0 && (
              <div style={{ fontSize: 11.5, color: 'var(--muted)', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <strong>Revision History:</strong>
                {anim.revisionNotes.map((n, i) => (
                  <div key={i} style={{ marginTop: 4 }}>
                    • [{n.at}] {n.text}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 13.5, color: 'var(--gold)' }}>
                Animation Library ({library.animations.length})
              </strong>
              <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
                <Upload size={12} /> {uploading ? '...' : 'Upload MP4'}
                <input
                  type="file"
                  accept="video/*"
                  hidden
                  onChange={(e) => e.target.files?.[0] && handleUploadNewAnim(e.target.files[0])}
                />
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
              {library.animations.map((item) => (
                <button
                  key={item.filename}
                  onClick={() => handleSelectLibraryAnim(item)}
                  style={{
                    border: `2px solid ${anim.file === item.filename ? 'var(--accent)' : 'var(--border)'}`,
                    borderRadius: 7,
                    overflow: 'hidden',
                    background: 'var(--panel-2)',
                    padding: 0,
                    cursor: 'pointer',
                    textAlign: 'left',
                    color: 'var(--text)',
                  }}
                >
                  <video src={item.url} muted style={{ width: '100%', height: 68, objectFit: 'cover', display: 'block' }} />
                  <div
                    style={{
                      padding: '4px 6px',
                      fontSize: 11,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.originalName}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
