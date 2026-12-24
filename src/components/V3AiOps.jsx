import React, { useEffect, useState } from 'react';
import { Activity, HardDrive, Trash2, RefreshCw, Bot, CheckCircle2, RotateCcw, Clock } from 'lucide-react';

function minsAgo(iso) {
  if (!iso) return 'never';
  const diff = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (diff === 0) return 'just now';
  if (diff < 60) return `${diff}m ago`;
  const h = Math.floor(diff / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

export default function V3AiOps() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [cleanMsg, setCleanMsg] = useState('');

  const load = async () => {
    try {
      const r = await fetch('/api/ai-ops');
      const d = await r.json();
      if (r.ok) setData(d);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  const handleCleanup = async () => {
    setCleaning(true);
    setCleanMsg('');
    try {
      const r = await fetch('/api/system/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempMaxHours: 1, exportMaxDays: 7 }),
      });
      const d = await r.json();
      if (r.ok) {
        setCleanMsg(`Cleaned ${d.removed_files} old file(s), freed ${d.freed_mb} MB.`);
        await load();
      }
    } finally {
      setCleaning(false);
    }
  };

  if (loading && !data) {
    return <div className="hub-page" style={{ padding: 24, color: 'var(--muted)' }}>Loading AI Ops...</div>;
  }

  const workers = data?.workers || [];
  const timeline = data?.timeline || [];
  const disk = data?.disk || {};

  return (
    <div className="hub-page" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Bar: Standard Version + VPS Disk Monitor */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 14 }}>
        <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <strong style={{ fontSize: 15, color: 'var(--gold)', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Activity size={16} color="#22d3ee" /> AI Ops &amp; Worker Health Monitor
            </strong>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
              Global Standard: <strong style={{ color: 'var(--gold)' }}>{data?.standard_version || 'v6'}</strong> • Auto-refreshes every 30s
            </div>
          </div>
          <button className="btn btn-xs" onClick={load}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
              <HardDrive size={15} color="#f5c26b" /> VPS Studio Storage: {disk.total_mb ?? 0} MB
            </strong>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>
              Uploads: {disk.uploads_mb ?? 0} MB ({disk.uploads_files ?? 0}) • Outputs: {disk.outputs_mb ?? 0} MB ({disk.outputs_files ?? 0}) • 5TB Drive Backed Up: <strong style={{ color: '#4ade80' }}>{data?.archived_episodes ?? 0} ep</strong>
            </div>
            {cleanMsg && <div style={{ fontSize: 11.5, color: '#4ade80', marginTop: 3 }}>✅ {cleanMsg}</div>}
          </div>
          <button className="btn btn-xs" disabled={cleaning} onClick={handleCleanup} title="Deletes temp frames >1h & non-active exports >7d">
            <Trash2 size={12} /> {cleaning ? 'Cleaning...' : 'Clean Old Outputs'}
          </button>
        </div>
      </div>

      {/* Worker Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
        {workers.map((w) => {
          const isMaster = w.account === 'master-brain' || w.account === 'user';
          const quotaPct = Math.min(100, Math.round((w.today_uploads / 3) * 100));
          return (
            <div
              key={w.account}
              className="card"
              style={{
                borderColor: w.active_claim ? 'rgba(59,130,246,0.55)' : 'var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Bot size={14} color={isMaster ? '#f5c26b' : '#22d3ee'} /> {w.account}
                </strong>
                <span className={`pill ${w.active_claim ? 'ok' : ''}`} style={{ fontSize: 10.5 }}>
                  {w.active_claim ? 'PRODUCING' : 'IDLE'}
                </span>
              </div>

              {!isMaster && (
                <div>
                  <div className="row" style={{ justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
                    <span style={{ color: 'var(--muted)' }}>Today&apos;s Daily Quota</span>
                    <strong>{w.today_uploads} / 3</strong>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${quotaPct}%` }} />
                  </div>
                </div>
              )}

              <div className="row" style={{ gap: 8, fontSize: 11.5, color: 'var(--muted)', flexWrap: 'wrap' }}>
                <span>Produced: <strong style={{ color: 'var(--text)' }}>{w.total_produced}</strong></span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <CheckCircle2 size={11} color="#4ade80" /> {w.approved_count}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <RotateCcw size={11} color="#f87171" /> {w.redo_count}
                </span>
              </div>

              {w.active_claim && (
                <div style={{ fontSize: 11, padding: '5px 8px', borderRadius: 6, background: 'rgba(59,130,246,0.14)', color: '#93c5fd' }}>
                  Working on <strong>{w.active_claim.title}</strong> ({minsAgo(w.active_claim.claimed_at)})
                </div>
              )}

              <div style={{ fontSize: 11, color: 'var(--dim)', display: 'flex', alignItems: 'center', gap: 4 }}>
                <Clock size={11} /> Last active: {minsAgo(w.last_active)}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Timeline Feed */}
      <div className="card">
        <strong style={{ fontSize: 14, color: 'var(--gold)', display: 'block', marginBottom: 10 }}>
          Live AI &amp; Admin Activity Timeline ({timeline.length})
        </strong>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 380, overflowY: 'auto' }}>
          {timeline.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>No activity logged yet.</div>
          )}
          {timeline.map((item, i) => (
            <div
              key={`${item.ts}-${i}`}
              className="row"
              style={{
                justifyContent: 'space-between',
                padding: '6px 10px',
                borderRadius: 6,
                background: 'var(--panel-2)',
                fontSize: 12,
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="pill" style={{ fontSize: 10.5 }}>{item.actor}</span>
                <strong>{item.title}</strong>
                <span style={{ color: '#22d3ee' }}>{item.action}</span>
                {item.note && <span style={{ color: 'var(--muted)', maxWidth: 480, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>— {item.note}</span>}
              </div>
              <span style={{ fontSize: 11, color: 'var(--dim)', whiteSpace: 'nowrap' }}>
                {minsAgo(item.ts)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
