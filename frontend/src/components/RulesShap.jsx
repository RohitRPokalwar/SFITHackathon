import React, { useState, useEffect } from 'react';
import { getCustomerDetail, getAbilityWillingness, explainCustomer } from '../api/client';
import Loader from './ui/Loader';

// ── SHAP PDF Report Generator ──
async function generateShapPDF(explanation, customerId) {
  const { default: html2pdf } = await import('html2pdf.js');

  const riskScore = explanation?.risk_score || 0;
  const riskColor = riskScore >= 0.70 ? '#ff4757' : riskScore >= 0.40 ? '#ff6b35' : '#06ffa5';
  const riskLevel = explanation?.risk_level || (riskScore >= 0.70 ? 'HIGH' : riskScore >= 0.40 ? 'MEDIUM' : 'LOW');
  const dateStr = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
  const timeStr = new Date().toLocaleTimeString('en-IN', { hour12: false });

  const shapDrivers = explanation?.all_drivers || explanation?.top_drivers || [];
  const shapRows = shapDrivers.map((s, i) => {
    const dir = (s.direction === 'INCREASES_RISK') ? '↑ RISK' : '↓ SAFE';
    const dirColor = (s.direction === 'INCREASES_RISK') ? '#ff4757' : '#06ffa5';
    const barWidth = Math.max(Math.abs(s.contribution || 0) / Math.max(...shapDrivers.map(x => Math.abs(x.contribution || 0)), 0.01) * 100, 3);
    return `<tr>
      <td style="padding:8px 12px;border-bottom:1px solid #1a1a2e;font-size:12px;color:#c0c0d0;width:30%;">${i + 1}. ${(s.feature || '').replace(/_/g, ' ')}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #1a1a2e;width:40%;">
        <div style="display:flex;align-items:center;gap:8px;">
          <div style="height:10px;width:${barWidth}%;background:${dirColor};border-radius:4px;min-width:4px;"></div>
        </div>
      </td>
      <td style="padding:8px 12px;border-bottom:1px solid #1a1a2e;font-size:12px;font-family:monospace;color:${dirColor};text-align:right;">${(s.contribution || 0) >= 0 ? '+' : ''}${(s.contribution || 0).toFixed(4)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #1a1a2e;font-size:12px;color:${dirColor};text-align:right;font-weight:600;">${dir}</td>
    </tr>`;
  }).join('');

  const topSignals = shapDrivers.slice(0, 3);
  const topSignalRows = topSignals.map((s, i) => {
    const dirColor = (s.direction === 'INCREASES_RISK') ? '#ff4757' : '#06ffa5';
    return `<div style="margin-bottom:8px;padding:12px 16px;border-radius:8px;border-left:4px solid ${dirColor};background:rgba(255,255,255,0.02);display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:14px;color:#e0e0f0;font-weight:600;">#${i + 1} — ${(s.feature || '').replace(/_/g, ' ')}</div>
        <div style="font-size:11px;color:#6a6a8a;margin-top:2px;">SHAP contribution: ${(s.contribution || 0).toFixed(4)}</div>
      </div>
      <div style="font-size:13px;color:${dirColor};font-weight:700;">${s.direction === 'INCREASES_RISK' ? '↑ INCREASES RISK' : '↓ DECREASES RISK'}</div>
    </div>`;
  }).join('');

  const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif;background:#0a0a1a;color:#e0e0f0;padding:36px;min-height:100%;">
    <!-- Header -->
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1a1a3a;padding-bottom:18px;margin-bottom:24px;">
      <div>
        <h1 style="margin:0;font-size:28px;color:#00d4ff;letter-spacing:1px;">Praeventix</h1>
        <p style="margin:4px 0 0;font-size:12px;color:#6a6a8a;">SHAP Explainability & Customer Dossier</p>
      </div>
      <div style="text-align:right;">
        <div style="font-size:12px;color:#6a6a8a;">Report Generated</div>
        <div style="font-size:14px;color:#c0c0d0;font-family:monospace;">${dateStr} — ${timeStr}</div>
        <div style="font-size:11px;color:#6a6a8a;margin-top:2px;">CONFIDENTIAL — For Authorized Personnel Only</div>
      </div>
    </div>

    <!-- Customer & Risk Score -->
    <div style="display:flex;gap:20px;margin-bottom:24px;">
      <div style="flex:1;background:#0f0f2a;border:1px solid #1a1a3a;border-radius:12px;padding:24px;">
        <div style="font-size:11px;color:#6a6a8a;text-transform:uppercase;letter-spacing:1px;margin-bottom:6px;">Customer</div>
        <div style="font-size:24px;font-weight:700;color:#00d4ff;font-family:monospace;">${customerId}</div>
        <div style="font-size:12px;color:#6a6a8a;margin-top:8px;">Risk Level: <span style="color:${riskColor};font-weight:700;">${riskLevel}</span></div>
      </div>
      <div style="flex:1;background:linear-gradient(135deg, #0f0f2a, #161640);border:1px solid ${riskColor}40;border-radius:12px;padding:24px;text-align:center;">
        <div style="font-size:11px;color:#6a6a8a;text-transform:uppercase;letter-spacing:2px;margin-bottom:6px;">Risk Score</div>
        <div style="font-size:64px;font-weight:800;color:${riskColor};line-height:1;">${(riskScore * 100).toFixed(1)}%</div>
        <div style="display:inline-block;margin-top:10px;padding:5px 18px;border-radius:20px;background:${riskColor}20;color:${riskColor};font-weight:700;font-size:13px;border:1px solid ${riskColor}40;">
          ${riskLevel} RISK
        </div>
      </div>
    </div>

    <!-- AI Explanation -->
    <div style="background:#0f0f2a;border-left:3px solid #00d4ff;border-radius:0 10px 10px 0;padding:16px 20px;margin-bottom:24px;">
      <div style="font-size:13px;color:#00d4ff;font-weight:600;margin-bottom:6px;">AI-Generated Risk Narrative</div>
      <div style="font-size:13px;color:#c0c0d0;line-height:1.7;">${explanation?.human_explanation || ''}</div>
    </div>

    <!-- Top 3 Risk Signals -->
    <div style="margin-bottom:24px;">
      <h3 style="font-size:16px;color:#e0e0f0;margin-bottom:12px;border-bottom:1px solid #1a1a3a;padding-bottom:8px;">Top 3 Risk Drivers</h3>
      ${topSignalRows}
    </div>

    <!-- Full SHAP Attribution Table -->
    <div style="margin-bottom:24px;">
      <h3 style="font-size:16px;color:#e0e0f0;margin-bottom:12px;border-bottom:1px solid #1a1a3a;padding-bottom:8px;">Full SHAP Feature Attribution (All Features)</h3>
      <table style="width:100%;border-collapse:collapse;background:#0c0c20;border-radius:8px;overflow:hidden;">
        <thead>
           <tr style="background:#12122a;">
            <th style="padding:10px 12px;text-align:left;font-size:11px;color:#6a6a8a;text-transform:uppercase;letter-spacing:1px;">Feature</th>
            <th style="padding:10px 12px;text-align:left;font-size:11px;color:#6a6a8a;text-transform:uppercase;letter-spacing:1px;">Impact</th>
            <th style="padding:10px 12px;text-align:right;font-size:11px;color:#6a6a8a;text-transform:uppercase;letter-spacing:1px;">SHAP Value</th>
            <th style="padding:10px 12px;text-align:right;font-size:11px;color:#6a6a8a;text-transform:uppercase;letter-spacing:1px;">Direction</th>
          </tr>
        </thead>
        <tbody>${shapRows || '<tr><td colspan="4" style="padding:16px;font-size:12px;color:#6a6a8a;">No SHAP values available</td></tr>'}</tbody>
      </table>
    </div>

    <!-- Footer -->
    <div style="border-top:1px solid #1a1a3a;padding-top:14px;display:flex;justify-content:space-between;font-size:10px;color:#4a4a6a;">
      <span>Praeventix — Pre-Delinquency Intervention Engine | SHAP Report: ${customerId}</span>
      <span>Powered by Google Gemini & Generative AI</span>
    </div>
  </div>`;

  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.appendChild(container);

  const opt = {
    margin: 0,
    filename: `Praeventix_Dossier_${customerId.replace(/\s/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, backgroundColor: '#0a0a1a', useCORS: true },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
  };

  try {
    await html2pdf().set(opt).from(container).save();
  } finally {
    document.body.removeChild(container);
  }
}

export default function CustomerViewer({ defaultCustomerId = '' }) {
  const [customerId, setCustomerId] = useState('');
  
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState(null);
  const [contextModel, setContextModel] = useState(null);
  const [explanation, setExplanation] = useState(null);
  
  const [typedText, setTypedText] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);

  useEffect(() => {
    if (!customerId && defaultCustomerId) {
      setCustomerId(defaultCustomerId);
    }
  }, [defaultCustomerId, customerId]);

  useEffect(() => {
    if (customerId) handleSearch();
  }, [defaultCustomerId]); // Only trigger auto-search on mount if defaulted

  const handleSearch = async () => {
    if (!customerId) return;
    setLoading(true);
    setTypedText('');
    
    try {
      const [det, aw, exp] = await Promise.all([
        getCustomerDetail(customerId).catch(() => null),
        getAbilityWillingness(customerId).catch(() => null),
        explainCustomer(customerId).catch(() => null)
      ]);

      setDetails(det);
      setContextModel(aw);
      setExplanation(exp);

      if (exp?.human_explanation) {
        let i = 0;
        const text = exp.human_explanation;
        const timer = setInterval(() => {
          setTypedText(text.slice(0, i + 1));
          i += 3; // faster typing
          if (i >= text.length) {
            setTypedText(text);
            clearInterval(timer);
          }
        }, 10);
      }
    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  };

  const handleDownloadShapPDF = async () => {
    if (!explanation) return;
    setPdfLoading(true);
    try {
      await generateShapPDF(explanation, customerId);
    } catch (err) {
      console.error('PDF generation failed:', err);
    }
    setPdfLoading(false);
  };

  const riskColor = (score) => score >= 0.70 ? 'var(--accent-red)' : score >= 0.40 ? 'var(--accent-orange)' : 'var(--accent-green)';

  const shapDrivers = explanation?.all_drivers || explanation?.top_drivers || [];
  const maxShap = Math.max(...shapDrivers.map(s => Math.abs(s.contribution || 0)), 0.01);

  return (
    <div>
      <div className="page-header" style={{ animation: 'fadeSlideDown 500ms ease' }}>
        <div>
          <h1>Customer Search Dossier</h1>
          <p className="subtitle">Deep-dive customer profiles, Context Engine evaluations, and LLM-powered Risk Narratives.</p>
        </div>
      </div>

      <div className="customer-search-container" style={{ marginBottom: 24, padding: 24, background: 'var(--bg-card)', borderRadius: 16, border: '1px solid var(--border-default)' }}>
        <div style={{ display: 'flex', gap: 16 }}>
          <input 
            style={{ 
              flex: 1, padding: '16px 20px', borderRadius: 12, background: 'var(--bg-surface-1)', 
              border: '1px solid var(--border-light)', color: 'var(--text-primary)', fontSize: 16, fontFamily: "'DM Mono', monospace"
            }} 
            placeholder="Enter Customer ID e.g. CUS-10042" 
            value={customerId} 
            onChange={e => setCustomerId(e.target.value)} 
            onKeyDown={e => e.key === 'Enter' && handleSearch()} 
          />
          <button 
            onClick={handleSearch}
            style={{ 
              padding: '0 32px', borderRadius: 12, background: 'linear-gradient(135deg, #00d4ff, #0088ff)', 
              border: 'none', color: '#fff', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s', fontSize: 15
            }}
          >
            Search Dossier
          </button>
        </div>
      </div>

      {loading && (
        <div className="card" style={{ padding: 60, textAlign: 'center' }}>
          <Loader message="Querying Context Modules & Generative AI..." />
        </div>
      )}

      {(!loading && details) && (
        <div className="two-col">
          {/* LEFT: Customer Snapshot */}
          <div className="card" style={{ animation: 'fadeSlideRight 500ms ease' }}>
            <div className="card-header">
              <span className="card-title">Customer Snapshot</span>
            </div>
            
            {/* Demographics */}
            <div style={{ padding: 16, background: 'var(--bg-surface-1)', borderRadius: 12, marginBottom: 16 }}>
              <h3 style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 12 }}>KYC Demographics</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Location</div>
                  <div style={{ fontSize: 14, color: 'var(--text-primary)' }}>{details.account_info?.city || 'Unknown'} / {details.account_info?.tier_category || 'Tier 3'}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Age & Employment</div>
                  <div style={{ fontSize: 14, color: 'var(--text-primary)' }}>{details.account_info?.age || '--'} / {details.account_info?.occupation || 'Unspecified'}</div>
                </div>
              </div>
            </div>

            {/* Financial Parameters */}
            <div style={{ padding: 16, background: 'var(--bg-surface-1)', borderRadius: 12, marginBottom: 16 }}>
              <h3 style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 12 }}>Financials</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Monthly Salary</div>
                  <div style={{ fontSize: 16, color: '#00d4ff', fontFamily: "'DM Mono', monospace" }}>
                    ₹{details.financial_profile?.monthly_salary ? details.financial_profile.monthly_salary.toLocaleString() : '--'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Total EMI Burden</div>
                  <div style={{ fontSize: 16, color: '#ff4757', fontFamily: "'DM Mono', monospace" }}>
                    ₹{details.financial_profile?.emi_amount ? details.financial_profile.emi_amount.toLocaleString() : '--'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Credit Utilization</div>
                  <div style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                    {details.current_behavior?.credit_utilization ? `${(details.current_behavior.credit_utilization * 100).toFixed(1)}%` : '--'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>EMI-to-Income Ratio</div>
                  <div style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                    {details.financial_profile?.monthly_salary && details.financial_profile?.emi_amount ? `${(details.financial_profile.emi_amount / details.financial_profile.monthly_salary * 100).toFixed(1)}%` : '--'}
                  </div>
                </div>
              </div>
            </div>

            {/* Context Engine */}
            {contextModel && (
              <div style={{ padding: 16, background: 'linear-gradient(145deg, rgba(124, 58, 237, 0.1), rgba(0,0,0,0.2))', border: '1px solid rgba(124, 58, 237, 0.3)', borderRadius: 12 }}>
                <h3 style={{ fontSize: 12, color: '#c4b5fd', textTransform: 'uppercase', marginBottom: 16, display: 'flex', justifyContent: 'space-between' }}>
                  <span>Context Engine Assessment</span>
                  <span style={{ background: 'rgba(124, 58, 237, 0.2)', padding: '2px 8px', borderRadius: 4 }}>v2.0 Active</span>
                </h3>
                
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                    <span>Ability to Pay</span>
                    <span>{Math.round(contextModel.ability * 100)}%</span>
                  </div>
                  <div style={{ height: 6, background: 'rgba(255,255,255,0.1)', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ height: '100%', background: contextModel.ability > 0.6 ? '#06ffa5' : '#f59e0b', width: `${contextModel.ability * 100}%` }}></div>
                  </div>
                </div>
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                    <span>Willingness to Pay</span>
                    <span>{Math.round(contextModel.willingness * 100)}%</span>
                  </div>
                  <div style={{ height: 6, background: 'rgba(255,255,255,0.1)', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ height: '100%', background: contextModel.willingness > 0.6 ? '#06ffa5' : '#ff4757', width: `${contextModel.willingness * 100}%` }}></div>
                  </div>
                </div>

                <div style={{ padding: 12, background: 'var(--bg-card)', borderRadius: 8, borderLeft: `3px solid #c4b5fd` }}>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>Determined Case Archetype</div>
                  <div style={{ fontSize: 14, color: 'var(--text-primary)', fontWeight: 600 }}>{contextModel.case_type}</div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: SHAP & AI Explanation Viewer */}
          <div className="card" style={{ animation: 'fadeSlideLeft 500ms ease' }}>
            <div className="card-header">
              <span className="card-title">Risk Attribution & AI Evaluator</span>
            </div>

            {explanation ? (
              <>
                <div className="risk-score-display">
                  <div style={{ fontFamily: 'DM Sans', fontSize: 13, color: '#9999bb' }}>Fusion Risk Score</div>
                  <div className="risk-score-big" style={{ color: riskColor(explanation.risk_score || 0) }}>
                    {((explanation.risk_score || 0) * 100).toFixed(0)}
                  </div>
                  <div className="risk-bar-track">
                    <div className="risk-bar-fill" style={{ width: `${(explanation.risk_score || 0) * 100}%` }}></div>
                  </div>
                </div>

                <div className="ai-card" style={{ marginTop: 20 }}>
                  <div className="title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--accent-purple)"><path d="M12 2L2 22h20L12 2zm0 4.5l6.5 13h-13L12 6.5z"/></svg> 
                    Enterprise Risk Narrative
                  </div>
                  <div className="text" style={{ fontStyle: 'italic', lineHeight: 1.6 }}>{typedText}<span style={{ animation: 'dotBlink 1s infinite', color: 'var(--accent-purple)' }}>|</span></div>
                </div>

                <div style={{ marginTop: 24 }}>
                  <div className="section-label">Root Cause (SHAP Attributions)</div>
                  <div className="shap-bar-container">
                    {shapDrivers.slice(0, 10).map((s, i) => {
                      const val = s.contribution || 0;
                      const width = (Math.abs(val) / maxShap) * 100;
                      return (
                        <div key={i} className="shap-row" style={{ animationDelay: `${i * 30}ms` }}>
                          <span className="shap-label">{s.feature || ''}</span>
                          <div className="shap-bar-wrapper">
                            <div className={`shap-bar ${val >= 0 ? 'positive' : 'negative'}`} style={{ width: `${Math.max(width, 3)}%`, animationDelay: `${i * 30}ms` }}></div>
                            <span className="shap-value" style={{ color: val >= 0 ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                              {val >= 0 ? '+' : ''}{val.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <button
                  onClick={handleDownloadShapPDF}
                  disabled={pdfLoading}
                  style={{
                    width: '100%', marginTop: 20, padding: '13px 24px', borderRadius: 10,
                    background: 'linear-gradient(135deg, rgba(124,58,237,0.15), rgba(0,212,255,0.1))',
                    border: '1px solid rgba(124,58,237,0.35)',
                    color: '#c4b5fd', cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
                    fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                    transition: 'all 200ms',
                  }}
                >
                  {pdfLoading ? (
                    <><span className="spinner" style={{ width: 14, height: 14 }}></span> Exporting Data...</>
                  ) : (
                    <>Export Dossier (PDF)</>
                  )}
                </button>
              </>
            ) : (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
                No modeling data available for this customer.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
