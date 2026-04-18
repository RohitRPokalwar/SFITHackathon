import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { getAtRiskCustomers, getCustomerDetail, getCustomerHistory, explainCustomer, getCustomerTimeline, getAbilityWillingness, getCustomerContext, getLatestStream } from '../api/client';
import Loader from './ui/Loader';

/* ═══════════════════════════════════════════
   LIVE FLAGGING — Customer Risk Monitor v2.0
   Sparklines + Expandable Signals + Enhanced Modal
   ═══════════════════════════════════════════ */

// ── Micro Sparkline (5-point SVG) ──
function MicroSparkline({ data = [], color = '#ff4757' }) {
  if (data.length < 2) {
    return <span style={{ fontFamily: 'DM Mono', fontSize: 10, color: '#5a5a7a' }}>—</span>;
  }
  const pts = data.slice(-5);
  const min = Math.min(...pts), max = Math.max(...pts) || 1;
  const w = 40, h = 20, pad = 2;
  const points = pts.map((v, i) => {
    const x = pad + (i / (pts.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / (max - min || 1)) * (h - pad * 2);
    return `${x},${y}`;
  }).join(' ');

  const rising = pts[pts.length - 1] > pts[0];
  const flat = Math.abs(pts[pts.length - 1] - pts[0]) < 0.05;
  const c = flat ? '#5a5a7a' : rising ? '#ff4757' : '#06ffa5';

  return (
    <svg width={w} height={h} style={{ display: 'block' }}>
      <polyline points={points} fill="none" stroke={c} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ── Expandable Signal Tags ──
function SignalPills({ signals = [], expanded, onToggle }) {
  const allSignals = signals.length > 0
    ? signals
    : ['Salary Delay', 'High Utilization'];

  if (!expanded) {
    return (
      <span className="signal-pill" onClick={onToggle} title="Click to expand">
        {allSignals.length} signal{allSignals.length !== 1 ? 's' : ''}
      </span>
    );
  }

  const severityColor = (sig) => {
    const s = sig.toLowerCase();
    if (s.includes('bounce') || s.includes('debit') || s.includes('default')) return '#ff4757';
    if (s.includes('delay') || s.includes('utilization') || s.includes('spike')) return '#ff6b35';
    if (s.includes('upi') || s.includes('lender')) return '#f59e0b';
    return '#a78bfa';
  };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, cursor: 'pointer' }} onClick={onToggle}>
      {allSignals.map((sig, i) => (
        <span key={i} style={{
          fontFamily: "'DM Mono', monospace", fontSize: 10, padding: '2px 6px', borderRadius: 4,
          background: `${severityColor(sig)}15`, color: severityColor(sig),
          border: `1px solid ${severityColor(sig)}30`,
        }}>
          {sig.replace(/_/g, ' ')}
        </span>
      ))}
    </div>
  );
}

// ── SVG Risk Gauge with Animated Needle ──
function RiskGauge({ score, size = 200 }) {
  const [animScore, setAnimScore] = useState(0);
  const cx = size / 2, cy = size / 2 + 10;
  const r = size / 2 - 20;
  const sweepAngle = 270;
  const startAngle = 135;

  useEffect(() => {
    let start = null;
    const animate = (ts) => {
      if (!start) start = ts;
      const p = Math.min((ts - start) / 1500, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      setAnimScore(ease * score);
      if (p < 1) requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  }, [score]);

  const scoreAngle = startAngle + (animScore / 100) * sweepAngle;

  const arcPath = (start, end) => {
    const s = (start * Math.PI) / 180;
    const e = (end * Math.PI) / 180;
    const sx = cx + r * Math.cos(s), sy = cy + r * Math.sin(s);
    const ex = cx + r * Math.cos(e), ey = cy + r * Math.sin(e);
    const large = end - start > 180 ? 1 : 0;
    return `M ${sx} ${sy} A ${r} ${r} 0 ${large} 1 ${ex} ${ey}`;
  };

  const needleLen = r - 10;
  const na = (scoreAngle * Math.PI) / 180;
  const nx = cx + needleLen * Math.cos(na);
  const ny = cy + needleLen * Math.sin(na);

  const riskColor = score >= 70 ? '#ff4757' : score >= 40 ? '#ff6b35' : '#06ffa5';
  const highRisk = score >= 70;

  return (
    <div style={{ textAlign: 'center', position: 'relative' }}>
      <svg width={size} height={size / 2 + 40} viewBox={`0 0 ${size} ${size / 2 + 40}`}>
        {/* Background arc */}
        <path d={arcPath(startAngle, startAngle + sweepAngle)} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" strokeLinecap="round" />
        {/* Green zone 0-40 */}
        <path d={arcPath(startAngle, startAngle + sweepAngle * 0.4)} fill="none" stroke="#06ffa520" strokeWidth="12" strokeLinecap="round" />
        {/* Amber zone 40-70 */}
        <path d={arcPath(startAngle + sweepAngle * 0.4, startAngle + sweepAngle * 0.7)} fill="none" stroke="#ff6b3520" strokeWidth="12" strokeLinecap="round" />
        {/* Red zone 70-100 */}
        <path d={arcPath(startAngle + sweepAngle * 0.7, startAngle + sweepAngle)} fill="none" stroke="#ff475720" strokeWidth="12" strokeLinecap="round" />
        {/* Active arc */}
        <path d={arcPath(startAngle, scoreAngle)} fill="none" stroke={riskColor} strokeWidth="12" strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 8px ${riskColor}80)`, transition: 'all 0.3s ease' }} />
        {/* Needle */}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={riskColor} strokeWidth="3" strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 4px ${riskColor})` }} />
        <circle cx={cx} cy={cy} r="6" fill={riskColor} />
        {/* Score */}
        <text x={cx} y={cy - 16} textAnchor="middle" fill={riskColor} fontFamily="'Syne', sans-serif" fontWeight="800" fontSize="32">
          {animScore.toFixed(0)}
        </text>
        <text x={cx} y={cy + 4} textAnchor="middle" fill="#5a5a7a" fontFamily="'DM Sans', sans-serif" fontSize="11">
          RISK SCORE
        </text>
      </svg>
      {highRisk && (
        <div style={{
          position: 'absolute', inset: 0, borderRadius: '50%', pointerEvents: 'none',
          animation: 'sonarPingRed 2s ease-out infinite',
        }} />
      )}
    </div>
  );
}



// ── Circular Progress Ring ──
function ProgressRing({ value, label, color, size = 100 }) {
  const r = (size - 12) / 2;
  const circumference = 2 * Math.PI * r;
  const [anim, setAnim] = useState(0);

  useEffect(() => {
    let start = null;
    const animate = (ts) => {
      if (!start) start = ts;
      const p = Math.min((ts - start) / 1200, 1);
      setAnim(p * value);
      if (p < 1) requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  }, [value]);

  const offset = circumference * (1 - anim / 100);

  return (
    <div style={{ textAlign: 'center' }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="10" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="10"
          strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.3s ease', filter: `drop-shadow(0 0 6px ${color}60)` }} />
        <text x={size / 2} y={size / 2 - 4} textAnchor="middle" fill={color}
          fontFamily="'Syne', sans-serif" fontWeight="800" fontSize="22">
          {anim.toFixed(0)}%
        </text>
        <text x={size / 2} y={size / 2 + 14} textAnchor="middle" fill="#5a5a7a"
          fontFamily="'DM Sans', sans-serif" fontSize="10">
          {label}
        </text>
      </svg>
    </div>
  );
}

// ── PDF Generator (preserved from original) ──
async function generateCustomerPDF(detail, explanation, history) {
  const { default: html2pdf } = await import('html2pdf.js');
  const d = detail?.scored_details || detail || {};
  const riskScore = d.ensemble_prob || d.risk_score || 0;
  const riskColor = riskScore >= 0.70 ? '#ff4757' : riskScore >= 0.40 ? '#ff6b35' : '#06ffa5';
  const riskLevel = d.risk_level || (riskScore >= 0.70 ? 'HIGH' : riskScore >= 0.40 ? 'MEDIUM' : 'LOW');
  const dateStr = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });

  const html = `<div style="font-family:'Segoe UI',sans-serif;background:#0a0a1a;color:#e0e0f0;padding:32px;">
    <h1 style="color:#00d4ff;margin:0 0 8px;">Praeventix Customer Report</h1>
    <p style="color:#6a6a8a;font-size:12px;">${dateStr} | ${d.customer_id || 'N/A'} | ${d.name || 'Customer'}</p>
    <div style="text-align:center;margin:24px 0;padding:20px;background:#0f0f2a;border-radius:12px;border:1px solid ${riskColor}40;">
      <div style="font-size:56px;font-weight:800;color:${riskColor};">${(riskScore * 100).toFixed(1)}%</div>
      <div style="color:${riskColor};font-weight:600;">${riskLevel} RISK</div>
    </div>
    <div style="color:#c0c0d0;font-size:13px;line-height:1.6;margin:16px 0;">${explanation?.human_explanation || 'Risk evaluation based on ensemble AI models.'}</div>
    <div style="border-top:1px solid #1a1a3a;padding-top:12px;font-size:10px;color:#4a4a6a;">Praeventix — Pre-Delinquency Intervention Engine</div>
  </div>`;

  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.appendChild(container);
  try {
    await html2pdf().set({ margin: 0, filename: `Praeventix_${d.customer_id || 'report'}.pdf`, html2canvas: { scale: 2, backgroundColor: '#0a0a1a' }, jsPDF: { format: 'a4' } }).from(container).save();
  } finally { document.body.removeChild(container); }
}


// ═══════════════════════════════════════════
// CUSTOMER MODAL — Enhanced v2.0
// ═══════════════════════════════════════════
function CustomerModal({ customerId, onClose }) {
  const [detail, setDetail] = useState(null);
  const [history, setHistory] = useState([]);
  const [explanation, setExplanation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [typedExplanation, setTypedExplanation] = useState('');
  const [typingDone, setTypingDone] = useState(false);
  const [timeline, setTimeline] = useState([]);
  const [abilityWilling, setAbilityWilling] = useState({ ability: 0, willingness: 0 });
  const [interventionState, setInterventionState] = useState('idle'); // idle | pressing | sending | done
  const [interventionResult, setInterventionResult] = useState(null);
  const [contextData, setContextData] = useState(null);
  const [modalTab, setModalTab] = useState('profile'); // 'profile' | 'radar'

  useEffect(() => {
    Promise.all([
      getCustomerDetail(customerId).catch(() => null),
      getCustomerHistory(customerId).catch(() => []),
      explainCustomer(customerId).catch(() => null),
      getCustomerTimeline(customerId).catch(() => []),
      getAbilityWillingness(customerId).catch(() => ({ ability: 50, willingness: 50 })),
      getCustomerContext(customerId).catch(() => null)
    ]).then(([d, h, e, t, aw, ctx]) => {
      setDetail(d);
      setHistory(h || []);
      setExplanation(e);
      setTimeline(t || []);
      setAbilityWilling(aw || { ability: 50, willingness: 50 });
      setContextData(ctx);
      setLoading(false);
      // Start typing effect
      const text = e?.human_explanation || d?.human_explanation || 'Risk evaluation based on ensemble of 4 AI models analyzing 12 loan features with SHAP explainability.';
      let i = 0;
      const timer = setInterval(() => {
        setTypedExplanation(text.slice(0, i + 1));
        i++;
        if (i >= text.length) { clearInterval(timer); setTypingDone(true); }
      }, 20);
    });
  }, [customerId]);

  useEffect(() => {
    const timer = setInterval(() => {
      Promise.all([
        getCustomerDetail(customerId).catch(() => null),
        getCustomerHistory(customerId).catch(() => []),
        explainCustomer(customerId).catch(() => null),
        getCustomerTimeline(customerId).catch(() => []),
        getAbilityWillingness(customerId).catch(() => ({ ability: 50, willingness: 50 }))
      ]).then(([d, h, e, t, aw]) => {
        if (d) setDetail(d);
        setHistory(h || []);
        if (e) setExplanation(e);
        setTimeline(t || []);
        setAbilityWilling(aw || { ability: 50, willingness: 50 });
      });
    }, 15000);
    return () => clearInterval(timer);
  }, [customerId]);

  const handleDownloadPDF = async () => {
    setPdfLoading(true);
    try { await generateCustomerPDF(detail, explanation, history); } catch (e) { console.error(e); }
    setPdfLoading(false);
  };

  const handleIntervention = async () => {
    const loanAmt = Number(normalized.loan_amount || 0);
    const emiAmt = Number(normalized.emi_amount || 0);
    const eligible = Boolean(normalized.intervention_eligible ?? (loanAmt > 0 || emiAmt > 0));
    if (!eligible) {
      const toast = document.createElement('div');
      toast.className = 'toast error';
      toast.innerHTML = `<span style="font-size:18px">⚠</span><span class="toast-text">Intervention blocked: no active loan/EMI exposure for ${normalized.customer_id}</span>`;
      const container = document.getElementById('toast-container') || document.body;
      container.appendChild(toast);
      setTimeout(() => toast.remove(), 4000);
      return;
    }

    setInterventionState('sending');
    try {
      const response = await fetch(`http://localhost:8000/api/interventions/trigger/${customerId}`, {
        method: 'POST',
      });
      if (response.ok) {
        const data = await response.json();
        setInterventionResult(data);
        setInterventionState('done');
      } else {
        setInterventionState('idle');
      }
    } catch (e) {
      console.error('Failed to trigger intervention', e);
      setInterventionState('idle');
    }
  };

  const riskColor = (score) => score >= 0.70 ? 'var(--accent-red)' : score >= 0.40 ? 'var(--accent-orange)' : 'var(--accent-green)';

  if (loading) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal-card" onClick={e => e.stopPropagation()} style={{ padding: 60, textAlign: 'center' }}>
          <div className="shimmer" style={{ width: '80%', height: 20, margin: '12px auto' }}></div>
          <div className="shimmer" style={{ width: '60%', height: 20, margin: '12px auto' }}></div>
          <div className="shimmer" style={{ width: '70%', height: 20, margin: '12px auto' }}></div>
        </div>
      </div>
    );
  }

  const d = detail?.scored_details || detail || {};
  const accountInfo = detail?.account_info || {};
  const financialProfile = detail?.financial_profile || {};
  const behavior = detail?.current_behavior || {};
  const normalized = {
    customer_id: d.customer_id || detail?.customer_id || customerId,
    name: d.name || detail?.name || accountInfo.name || 'Customer',
    city: d.city || detail?.city || accountInfo.city || '',
    occupation: d.occupation || detail?.occupation || accountInfo.occupation || '',
    product_type: d.product_type || detail?.product_type || accountInfo.product_type || '',
    age: d.age ?? detail?.age ?? accountInfo.age ?? null,
    monthly_salary: d.monthly_salary ?? detail?.monthly_salary ?? financialProfile.monthly_salary ?? 0,
    emi_amount: d.emi_amount ?? detail?.emi_amount ?? financialProfile.emi_amount ?? 0,
    credit_score: d.credit_score ?? detail?.credit_score ?? financialProfile.credit_score ?? null,
    credit_utilization: d.credit_utilization ?? detail?.credit_utilization ?? behavior.credit_utilization ?? 0,
    loan_amount: d.loan_amount ?? detail?.loan_amount ?? financialProfile.loan_amount ?? 0,
    ensemble_prob: d.ensemble_prob ?? detail?.ensemble_prob ?? behavior.risk_score ?? detail?.risk_score ?? 0,
    risk_score: d.risk_score ?? detail?.risk_score ?? behavior.risk_score ?? 0,
    intervention_eligible: d.intervention_eligible ?? detail?.intervention_eligible ?? ((Number(d.loan_amount ?? detail?.loan_amount ?? financialProfile.loan_amount ?? 0) > 0) || (Number(d.emi_amount ?? detail?.emi_amount ?? financialProfile.emi_amount ?? 0) > 0)),
  };

  const score = (d.ensemble_prob || d.risk_score || 0) * 100;
  const normalizedScore = ((normalized.ensemble_prob || normalized.risk_score || 0) * 100);
  const shapDrivers = explanation?.all_drivers || explanation?.top_drivers || d.all_shap || d.shap_top3 || [];
  const topDrivers = shapDrivers.slice(0, 12);
  const maxShap = Math.max(...topDrivers.map(s => Math.abs(s.contribution ?? s.abs_contribution ?? s.value ?? 0)), 0.01);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 960 }}>
        {/* Header */}
        <div className="modal-header">
          <div className="modal-header-left">
            <div className="id">{normalized.customer_id}</div>
            <h2>{normalized.name}</h2>
            <div className="pills">
              {normalized.city && <span className="pill">{normalized.city}</span>}
              {normalized.occupation && <span className="pill">{normalized.occupation}</span>}
              {normalized.product_type && <span className="pill">{normalized.product_type}</span>}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <RiskGauge score={normalizedScore} size={160} />
            <button className="modal-close" onClick={onClose}>✕</button>
          </div>
        </div>

        {/* Tab Bar */}
        {/* Tab Bar */}
        <div style={{
          display: 'flex',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          marginBottom: 0,
        }}>
          <button
            onClick={() => setModalTab('profile')}
            style={{
              flex: 1,
              padding: '10px 0',
              cursor: 'pointer',
              fontFamily: "'Syne', sans-serif",
              fontWeight: 700,
              fontSize: 12,
              textTransform: 'uppercase',
              letterSpacing: '1.5px',
              background: modalTab === 'profile'
                ? 'rgba(0,212,255,0.06)'
                : 'transparent',
              color: modalTab === 'profile'
                ? '#00d4ff'
                : '#5a5a7a',
              border: 'none',
              borderBottom: modalTab === 'profile'
                ? '2px solid #00d4ff'
                : '2px solid transparent',
              transition: 'all 200ms ease',
            }}
          >
            📋 Profile & Analysis
          </button>
        </div>

        {/* ─── RADAR TAB ─── */}

        {/* ─── PROFILE TAB ─── */}
        {modalTab === 'profile' && (
          <div className="modal-body">
            {/* LEFT Column */}
            <div>

              {/* SHAP Attribution */}
              <div className="section-label" style={{ marginTop: 20 }}>Risk Factor Attribution (SHAP)</div>
              <div className="shap-bar-container">
                {topDrivers.map((s, i) => {
                  const val = s.contribution ?? s.abs_contribution ?? s.value ?? 0;
                  const width = (Math.abs(val) / maxShap) * 100;
                  return (
                    <div key={i} className="shap-row" style={{ animationDelay: `${i * 80}ms` }}>
                      <span className="shap-label">{(s.feature || '').replace(/_/g, ' ')}</span>
                      <div className="shap-bar-wrapper">
                        <div className={`shap-bar ${val >= 0 ? 'positive' : 'negative'}`} style={{ width: `${Math.max(width, 3)}%`, animationDelay: `${i * 80}ms` }}></div>
                        <span className="shap-value" style={{ color: val >= 0 ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                          {val >= 0 ? '+' : ''}{val.toFixed(3)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

            </div>

            {/* RIGHT Column */}
            <div>
              {/* Ability vs Willingness */}
              <div className="section-label">Ability vs Willingness to Pay</div>
              <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginBottom: 8 }}>
                <ProgressRing value={Math.round((abilityWilling.ability || 0) * 100)} label="Ability" color={(abilityWilling.ability || 0) < 0.50 ? "#ff4757" : "#06ffa5"} size={90} />
                <ProgressRing value={Math.round((abilityWilling.willingness || 0) * 100)} label="Willingness" color={(abilityWilling.willingness || 0) < 0.50 ? "#ff4757" : "#06ffa5"} size={90} />
              </div>
              {(abilityWilling.ability || 0) > 0.40 && (abilityWilling.willingness || 0) < 0.50 && (
                <div style={{
                  textAlign: 'center', padding: '6px 12px', borderRadius: 6,
                  background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)',
                  fontFamily: "'DM Sans', sans-serif", fontSize: 11, color: '#f59e0b',
                  animation: 'dotBlink 2s infinite',
                }}>
                  ⚠ Strategic Defaulter Risk: Detected
                </div>
              )}

              {/* Profile */}
              <div className="section-label" style={{ marginTop: 20 }}>Customer Profile</div>
              <div className="profile-card">
                {[
                  ['Monthly Salary', `₹${Number(normalized.monthly_salary || 0).toLocaleString()}`],
                  ['EMI Amount', `₹${Number(normalized.emi_amount || 0).toLocaleString()}`],
                  ['Credit Score', normalized.credit_score ?? 'N/A'],
                  ['Utilization', `${(Number(normalized.credit_utilization || 0) * 100).toFixed(1)}%`],
                  ['Loan Amount', `₹${Number(normalized.loan_amount || 0).toLocaleString()}`],
                  ['Age', normalized.age ?? 'N/A'],
                ].map(([label, value], i) => (
                  <div key={i} className="profile-row">
                    <span className="label">{label}</span>
                    <span className="value">{value}</span>
                  </div>
                ))}
              </div>

              {/* AI Narrative with Typing Effect */}
              <div className="ai-card" style={{ marginTop: 16 }}>
                <div className="title">AI-Generated Risk Narrative</div>
                <div className="text" style={{ fontFamily: "'DM Mono', monospace", fontSize: 13, lineHeight: 1.7 }}>
                  {typedExplanation}
                  {!typingDone && <span className="typing-cursor" />}
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ marginTop: 16, display: 'flex', gap: 12 }}>
                <button
                  onClick={handleIntervention}
                  disabled={interventionState !== 'idle' || !normalized.intervention_eligible}
                  style={{
                    flex: 1, padding: '12px 20px', borderRadius: 10, cursor: 'pointer',
                    fontFamily: "'Syne', sans-serif", fontWeight: 600, fontSize: 14,
                    transition: 'all 200ms',
                    transform: interventionState === 'pressing' ? 'scale(0.96)' : 'scale(1)',
                    background: interventionState === 'done'
                      ? 'rgba(6,255,165,0.2)' : 'linear-gradient(135deg, #00d4ff, #0088bb)',
                    color: interventionState === 'done' ? '#06ffa5' : '#0a0a0f',
                    border: interventionState === 'done' ? '1px solid var(--accent-green)' : 'none',
                    opacity: normalized.intervention_eligible ? 1 : 0.5,
                  }}
                >
                  {interventionState === 'sending' ? (
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <span className="spinner" style={{ width: 14, height: 14 }}></span> Triggering...
                    </span>
                  ) : interventionState === 'done' ? '✓ Intervention Triggered' : 'Trigger Intervention →'}
                </button>

                <button onClick={handleDownloadPDF} disabled={pdfLoading}
                  style={{
                    flex: 1, padding: '12px 20px', borderRadius: 10,
                    background: 'linear-gradient(135deg, rgba(124,58,237,0.15), rgba(0,212,255,0.1))',
                    border: '1px solid rgba(124,58,237,0.35)', color: '#c4b5fd', cursor: 'pointer',
                    fontFamily: "'DM Sans', sans-serif", fontSize: 13, fontWeight: 600,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  }}>
                  {pdfLoading ? <><span className="spinner" style={{ width: 14, height: 14 }}></span> Generating...</> : (
                    <>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="#c4b5fd"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" /></svg>
                      Download PDF
                    </>
                  )}
                </button>
              </div>
              {!normalized.intervention_eligible && (
                <div style={{
                  marginTop: 8, fontFamily: "'DM Sans', sans-serif", fontSize: 12,
                  color: 'var(--accent-amber)', background: 'rgba(245,158,11,0.08)',
                  border: '1px solid rgba(245,158,11,0.2)', borderRadius: 8, padding: '8px 10px'
                }}>
                  Contact disabled: customer has no active loan amount/EMI exposure.
                </div>
              )}
              {interventionResult && (
                <div style={{
                  marginTop: 12, padding: '16px', borderRadius: 8,
                  background: 'var(--bg-surface-2)', border: '1px solid rgba(0,212,255,0.2)',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.2)'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#00d4ff', fontWeight: 600 }}>
                      SYSTEM RESPONSE: {interventionResult.offer_category}
                    </div>
                    {interventionResult.fairness_check?.flag === "CLEAR" && (
                      <div style={{ fontSize: 10, background: 'rgba(16,185,129,0.1)', color: '#10b981', padding: '2px 6px', borderRadius: 4 }}>
                        FAIRNESS: CLEAR
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                      {interventionResult.recommended_offer}
                    </div>
                    <div style={{ fontSize: 11, color: '#b0b0cc', marginTop: 2 }}>
                      via {interventionResult.channel} ({interventionResult.timing_optimizer})
                    </div>
                  </div>

                  <div style={{
                    padding: '8px 12px', background: 'rgba(255,255,255,0.03)',
                    borderRadius: 6, fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic',
                    marginBottom: 12, borderLeft: '2px solid rgba(255,255,255,0.1)'
                  }}>
                    "{interventionResult.message}"
                  </div>

                  {interventionResult.financial_impact && (
                    <div style={{ display: 'flex', gap: 16, marginTop: 8, fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                      <div style={{ color: '#06ffa5' }}>
                        Recovery Gain: +₹{(interventionResult.financial_impact.recovery_gain || 0).toLocaleString()}
                      </div>
                      <div style={{ color: '#00d4ff' }}>
                        Cost Saved: ₹{(interventionResult.financial_impact.cost_savings || 0).toLocaleString()}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════
// MAIN LIVE FLAGGING TABLE
// ═══════════════════════════════════════════
export default function LiveFlagging() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [liveOn, setLiveOn] = useState(true);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [streamPanelOpen, setStreamPanelOpen] = useState(false);
  const [streamData, setStreamData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [expandedSignals, setExpandedSignals] = useState({});
  const [selectedRows, setSelectedRows] = useState([]);
  /** Side panel: full risk JSON from API (`risk_payload` = scored_customers.json row). */
  const [riskJsonFor, setRiskJsonFor] = useState(null);
  /** Rows per page in the table (Top N users use the same cap). */
  const limit = 50;
  const TOP_N = 500;

  const buildRiskJsonPayload = (c) => {
    if (c.risk_payload && typeof c.risk_payload === 'object') return c.risk_payload;
    return {
      _note:
        'No scored_customers.json record for this customer_id. Generate with: python backend/generate_scored_customers.py',
      customer_id: c.customer_id,
      name: c.name,
      city: c.city,
      product_type: c.product_type,
      risk_score: c.risk_score,
      risk_level: c.risk_level,
      top_signal: c.top_signal,
      recent_signals: c.recent_signals,
      anomaly_flag: c.anomaly_flag,
      intervention_eligible: c.intervention_eligible,
      sparkline: c.sparkline,
    };
  };

  const toggleSelectAll = () => {
    const currentPageIds = filtered.slice((page - 1) * limit, page * limit).map(c => c.customer_id);
    if (selectedRows.length === currentPageIds.length) {
      setSelectedRows([]);
    } else {
      setSelectedRows(currentPageIds);
    }
  };

  const toggleSelectRow = (id) => {
    setSelectedRows(prev => prev.includes(id) ? prev.filter(rid => rid !== id) : [...prev, id]);
  };

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [filter, debouncedSearch]);

  const fetchData = useCallback(() => {
    const riskLevel = filter === 'All' ? null : filter.toUpperCase();
    const queryLimit = debouncedSearch ? 10000 : TOP_N;
    getAtRiskCustomers(null, 0.0, queryLimit, riskLevel, debouncedSearch).then(data => {
      const rows = Array.isArray(data) ? data : [];
      const sorted = [...rows].sort(
        (a, b) => (Number(b.risk_score) || 0) - (Number(a.risk_score) || 0)
      );
      setCustomers(sorted.slice(0, TOP_N));
      setLoading(false);
    }).catch(() => {
      setCustomers([]);
      setLoading(false);
    });
  }, [filter, debouncedSearch]);

  useEffect(() => {
    setLoading(true);
    fetchData();
    getLatestStream().then(data => setStreamData(data || [])).catch(() => setStreamData([]));
  }, [fetchData]);

  useEffect(() => {
    if (liveOn || streamPanelOpen) {
      const interval = setInterval(() => {
        fetchData();
        getLatestStream().then(data => setStreamData(data || []));
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [liveOn, streamPanelOpen, fetchData]);

  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) fetchData();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fetchData]);

  /** Top 50 users by risk score from `/api/customers/at-risk` (already sorted server-side; we re-sort defensively). */
  const allInTable = customers.map((c) => ({ ...c, isLive: false }));

  const filtered = allInTable
    .filter(c => {
      const matchesFilter = filter === 'All' ? true : c.risk_level === filter.toUpperCase();
      const matchesSearch = !debouncedSearch ||
        String(c.customer_id || '').toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        String(c.name || '').toLowerCase().includes(debouncedSearch.toLowerCase());
      return matchesFilter && matchesSearch;
    });

  const riskColor = (score) => score >= 0.70 ? 'var(--accent-red)' : score >= 0.40 ? 'var(--accent-orange)' : 'var(--accent-green)';
  const riskColorHex = (score) => score >= 0.70 ? '#ff4757' : score >= 0.40 ? '#ff6b35' : '#06ffa5';

  const toggleSignal = (id) => setExpandedSignals(prev => ({ ...prev, [id]: !prev[id] }));

  if (loading) return <Loader message="SYNCHRONIZING SECURE FEED..." />;

  return (
    <div>
      <div className="page-header" style={{ animation: 'fadeSlideDown 500ms ease' }}>
        <div>
          <h1>Live Flagging</h1>
          <p className="subtitle">
            Top {TOP_N} customers by risk score — refreshed every 2s when live monitoring is on; stream panel shows simulation feed
          </p>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <button className={`btn-stream ${streamPanelOpen ? 'active' : ''}`} onClick={() => setStreamPanelOpen(true)}>
            <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z" /></svg>
            Stream Transactions
          </button>
          <button className={`btn-live ${liveOn ? 'on' : ''}`} onClick={() => setLiveOn(!liveOn)}>
            <span className="dot"></span>
            Live Monitoring {liveOn ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {streamPanelOpen && (
        <div className="side-panel-overlay" onClick={() => setStreamPanelOpen(false)}>
          <div className="side-panel" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
              <h3>Live Transaction Stream</h3>
              <button className="modal-close" onClick={() => setStreamPanelOpen(false)}>×</button>
            </div>
            <p className="subtitle" style={{ marginBottom: 20 }}>Real-time monitoring of outgoing UPI & ATM activity</p>
            <div className="stream-feed" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {streamData.length > 0 ? streamData.map((t, i) => (
                <div key={i} className="kpi-strip-tile" style={{ textAlign: 'left', display: 'flex', justifyContent: 'space-between', animation: `fadeSlideLeft 400ms ${i * 100}ms both` }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{t.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.customer_id} • {t.timestamp}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: t.risk_level === 'HIGH' ? 'var(--accent-red)' : 'var(--text-primary)' }}>{(t.risk_score * 100).toFixed(1)}%</div>
                    <div style={{ fontSize: 10, color: t.risk_level === 'HIGH' ? 'var(--accent-red)' : 'var(--text-muted)' }}>{t.risk_level} RISK</div>
                  </div>
                </div>
              )) : (
                <div style={{ textAlign: 'center', padding: '20px 0', opacity: 0.5 }}>
                  No simulation stream detected.
                  <br />
                  Run: <code>python backend/run_simulation_stream.py</code>
                </div>
              )}
              <div style={{ textAlign: 'center', marginTop: 20 }}>
                <div className="spinner" style={{ width: 16, height: 16, borderColor: 'var(--accent-cyan)', borderTopColor: 'transparent' }}></div>
                <div style={{ fontSize: 10, color: 'var(--accent-cyan)', marginTop: 8, letterSpacing: 2 }}>WATCHING STREAM...</div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="filter-bar">
        <input className="search-input" placeholder="Search customers..." value={search} onChange={e => setSearch(e.target.value)} />
        <div className="filter-pills">
          {['All', 'High', 'Medium', 'Low'].map(f => (
            <button key={f} className={`filter-pill ${filter === f ? `active ${f.toLowerCase()}` : ''}`} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
        <span className="count-badge">Top {TOP_N} — showing {filtered.length} row{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      <div className="table-container">
        <div className="risk-table">
          <table>
            <colgroup>
              <col className="col-select" />
              <col className="col-customer" />
              <col className="col-score" />
              <col className="col-level" />
              <col className="col-anomaly" />
              <col className="col-signals" />
              <col className="col-trend" />
              <col className="col-action" />
              <col className="col-action" />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    checked={selectedRows.length > 0 && selectedRows.length === Math.min(limit, filtered.slice((page - 1) * limit, page * limit).length)}
                    onChange={toggleSelectAll}
                    style={{ accentColor: 'var(--accent-cyan)' }}
                  />
                </th>
                <th>Customer ID</th>
                <th>Risk Score</th>
                <th>Risk Level</th>
                <th>Anomaly</th>
                <th>Signals</th>
                <th>Loan Type</th>
                <th>Risk JSON</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? Array(5).fill(0).map((_, i) => (
                <tr key={i}><td colSpan="9"><div className="shimmer" style={{ height: 20, margin: '8px 0' }}></div></td></tr>
              )) : filtered.slice((page - 1) * limit, page * limit).map((c, i) => (
                <tr key={c.customer_id}
                  className={`risk-row ${c.risk_level?.toLowerCase()}-risk ${c.risk_level === 'HIGH' ? 'high-priority' : ''} ${selectedRows.includes(c.customer_id) ? 'selected' : ''} ${c.isLive ? 'live-simulation-row' : ''}`}
                  style={{
                    animation: `fadeSlideUp 300ms ease ${Math.min(i, 8) * 60}ms both`,
                    borderLeft: c.isLive ? '4px solid var(--accent-cyan)' : undefined,
                    background: c.isLive ? 'rgba(0, 212, 255, 0.05)' : undefined
                  }}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedRows.includes(c.customer_id)}
                      onChange={() => toggleSelectRow(c.customer_id)}
                      style={{ accentColor: 'var(--accent-cyan)' }}
                    />
                  </td>
                  <td>
                    <div className="td-id">
                      {c.customer_id}
                      {c.isLive && <span style={{ marginLeft: 6, fontSize: 9, padding: '1px 4px', borderRadius: 4, background: 'var(--accent-cyan)', color: '#0a0a0f', fontWeight: 800 }}>LIVE</span>}
                    </div>
                    <div className="td-name">{c.name || ''}</div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div className="td-score" style={{ color: riskColor(c.risk_score) }}>{(c.risk_score * 100).toFixed(1)}</div>
                    </div>
                    <div className="score-bar">
                      <div className="score-bar-fill" style={{ width: `${c.risk_score * 100}%`, background: `linear-gradient(90deg, ${riskColor(c.risk_score)}, ${riskColor(c.risk_score)}cc)` }}></div>
                    </div>
                  </td>
                  <td>
                    <span className={`risk-badge ${c.risk_level?.toLowerCase()}`}>
                      {c.risk_level === 'HIGH' && <span className="blink-dot"></span>}
                      {c.risk_level}
                    </span>
                  </td>
                  <td>
                    {c.anomaly_flag ? <span style={{ color: 'var(--accent-red)' }} title="Isolation Forest anomaly detected">⚠</span> : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </td>
                  <td>
                    <SignalPills
                      signals={c.recent_signals || []}
                      expanded={!!expandedSignals[c.customer_id]}
                      onToggle={() => toggleSignal(c.customer_id)}
                    />
                  </td>
                  <td>
                    {c.product_type ? (
                      <span style={{
                        fontFamily: "'DM Mono', monospace", fontSize: 10,
                        padding: '3px 8px', borderRadius: 6,
                        background: 'rgba(0,212,255,0.08)',
                        border: '1px solid rgba(0,212,255,0.2)',
                        color: '#7dd3fc', whiteSpace: 'nowrap',
                        textTransform: 'uppercase', letterSpacing: '0.5px',
                      }}>{c.product_type}</span>
                    ) : (
                      <span style={{ color: '#5a5a7a', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn-inspect"
                      style={{ fontSize: 11, padding: '6px 10px' }}
                      title={c.risk_payload ? 'Open full scored JSON from backend' : 'Open JSON (table fields only — generate scored_customers.json for full model output)'}
                      onClick={() => setRiskJsonFor({
                        id: c.customer_id,
                        payload: buildRiskJsonPayload(c),
                        fromFile: Boolean(c.risk_payload),
                      })}
                    >
                      {c.risk_payload ? 'View JSON' : 'View JSON *'}
                    </button>
                  </td>
                  <td><button className="btn-inspect" onClick={() => setSelectedCustomer(c.customer_id)}>Inspect →</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pagination">
            <span>Showing {filtered.length === 0 ? 0 : (page - 1) * limit + 1}–{Math.min(page * limit, filtered.length)} of {filtered.length} customers</span>
            <div className="pagination-buttons">
              <button className="pagination-btn" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}>← Prev</button>
              {Array.from({ length: Math.ceil(filtered.length / limit) }, (_, i) => i + 1).map(p => {
                if (p === 1 || p === Math.ceil(filtered.length / limit) || (p >= page - 1 && p <= page + 1)) {
                  return <button key={p} className={`pagination-btn ${page === p ? 'active' : ''}`} onClick={() => setPage(p)}>{p}</button>
                } else if (p === page - 2 || p === page + 2) {
                  return <span key={p} style={{ color: '#5a5a7a', margin: '0 4px' }}>...</span>
                }
                return null;
              })}
              <button className="pagination-btn" onClick={() => setPage(Math.min(Math.ceil(filtered.length / limit), page + 1))} disabled={page >= Math.ceil(filtered.length / limit)}>Next →</button>
            </div>
          </div>
        </div>
      </div>

      {selectedRows.length > 0 && (
        <div className="bulk-action-bar">
          <div className="bulk-count">{selectedRows.length} CUSTOMERS SELECTED</div>
          <button className="bulk-btn" onClick={() => alert(`Triggering ensemble intervention for ${selectedRows.length} customers...`)}>⚡ Bulk Intervene</button>
          <button className="bulk-btn secondary" onClick={() => setSelectedRows([])}>Cancel</button>
        </div>
      )}

      {riskJsonFor && (
        <div className="side-panel-overlay" onClick={() => setRiskJsonFor(null)}>
          <div
            className="side-panel"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 640, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 12 }}>
              <div>
                <h3 style={{ margin: 0 }}>Risk score JSON</h3>
                <p className="subtitle" style={{ margin: '6px 0 0' }}>
                  {riskJsonFor.id}
                  {riskJsonFor.fromFile
                    ? ' — full record from scored_customers.json (via API risk_payload)'
                    : ' — table fields only (no matching scored JSON row)'}
                </p>
              </div>
              <button type="button" className="modal-close" onClick={() => setRiskJsonFor(null)} aria-label="Close">×</button>
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <button
                type="button"
                className="btn-inspect"
                onClick={() => {
                  navigator.clipboard.writeText(JSON.stringify(riskJsonFor.payload, null, 2)).catch(() => { });
                }}
              >
                Copy JSON
              </button>
            </div>
            <pre
              style={{
                margin: 0,
                flex: 1,
                overflow: 'auto',
                padding: 12,
                borderRadius: 10,
                background: 'rgba(0,0,0,0.35)',
                border: '1px solid rgba(255,255,255,0.08)',
                fontFamily: "'DM Mono', ui-monospace, monospace",
                fontSize: 11,
                lineHeight: 1.45,
                color: '#c8cce8',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {JSON.stringify(riskJsonFor.payload, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {selectedCustomer && <CustomerModal customerId={selectedCustomer} onClose={() => setSelectedCustomer(null)} />}
    </div>
  );
}
