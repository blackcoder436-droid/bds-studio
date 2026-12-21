import React, { useState } from 'react';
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
} from 'lucide-react';

export default function V3AnimationReview({
  episode,
  library,
  onRefresh,
  onUpdateEpisode,
  onBackToQueue,
  onApproveAndOpenEditor,
}) {
  const [previewSpeed, setPreviewSpeed] = useState(episode.animation?.speed || 1.0);
  const [revisionNote, setRevisionNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [uploading, setUploading] = useState(false);

  const anim = episode.animation || {};
  const versions = anim.versions || [];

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

ပြင်ဆင်ရန် မှတ်ချက်: ${revisionNote.trim() || 'ရွှေရောင်ဗုဒ္ဓဆင်းတုတော် ငြိမ်နေပြီး တိမ်/မြူ/ရေလှိုင်း/ကြာပန်း ဖြည်းဖြည်းလှုပ်ရှားနေတဲ့ 16:9 10s seamless loop (စာသား/watermark လုံးဝမပါ)'}

ထုတ်ပြီးရင် MCP upload_animation နဲ့ တင်ပြီး update_episode(episode_id="${episode.id}", animation_id=...) နဲ့ တိုက်ရိုက် ချိတ်ပေးပါ။`;

  const saveNoteAndCopy = async () => {
    navigator.clipboard.writeText(museRevisionPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    if (revisionNote.trim()) {
      const notes = [...(anim.revisionNotes || []), { text: revisionNote.trim(), at: new Date().toLocaleTimeString() }];
      await onUpdateEpisode(episode.id, {
        animation: { ...anim, status: 'review', revisionNotes: notes },
      });
      setRevisionNote('');
    }
  };

  const handleApprove = async () => {
    await onUpdateEpisode(episode.id, {
      approved: true,
      animation: { ...anim, status: 'approved', speed: previewSpeed },
    });
    onApproveAndOpenEditor();
  };

  return (
    <div className="hub-page" style={{ padding: '14px 18px' }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="row">
          <button className="btn btn-xs" onClick={onBackToQueue}>
            <ArrowLeft size={13} /> Back to Queue
          </button>
          <strong className="font-serif-my" style={{ fontSize: 16, color: 'var(--gold)' }}>
            Animation Review — {episode.burmeseTitle}
          </strong>
          <span className={`pill ${anim.status === 'approved' ? 'ok' : ''}`}>
            Animation: {anim.status || 'pending'}
          </span>
        </div>

        <button className="btn btn-xs" onClick={onRefresh}>
          <RefreshCw size={12} /> Sync New Muse Version
        </button>
      </div>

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
              disabled={!anim.file}
              onClick={handleApprove}
              style={{ padding: '9px 16px' }}
            >
              <CheckCircle2 size={15} /> Approve Animation &amp; Open 3-in-1 Editor <ArrowRight size={15} />
            </button>
          </div>
        </div>

        {/* Right: Revision Request (Muse AI) + Library Picker */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 13.5, color: 'var(--gold)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <MessageSquare size={14} /> မကြိုက်တာရှိရင် Muse AI ကို ပြန်ပြင်ခိုင်းရန်
            </strong>
            <textarea
              className="textarea"
              rows={3}
              placeholder="ဥပမာ - တိမ်တွေ ပိုရွေ့စေချင်တယ်၊ ကြာပန်းအရောင် ပိုလင်းစေချင်တယ်..."
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
            />
            <button className="btn btn-primary btn-xs" onClick={saveNoteAndCopy} style={{ padding: '8px 12px' }}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied! Muse Chat မှာ Paste ချလိုက်ပါ' : 'Copy Revision Prompt for Muse AI'}
            </button>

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
