import React, { useEffect, useState } from 'react';

export default function InterventionsDashboard() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState(null);

  useEffect(() => {
    const fetchLogs = async () => {
      try {
        const res = await fetch('http://localhost:8000/api/interventions/logs');
        if (res.ok) {
          const data = await res.json();
          setLogs(data);
        }
      } catch (e) {
        console.error("Failed to fetch logs", e);
      }
      setLoading(false);
    };
    fetchLogs();

    const interval = setInterval(fetchLogs, 15000); // Auto refresh
    return () => clearInterval(interval);
  }, []);

  const filteredLogs = logs;

  return (
    <div style={{ padding: '32px', color: 'var(--text-primary)', fontFamily: 'var(--font-body)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 24, fontWeight: 700, margin: '0 0 8px 0' }}>Intervention Engine Logs</h1>
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Track automated and manual risk mitigation actions across the portfolio.</div>
        </div>
      </div>

      <div style={{ background: 'var(--bg-surface-1)', border: '1px solid var(--border-default)', borderRadius: 12, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading records...</div>
        ) : filteredLogs.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>No intervention records found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.2)', color: 'var(--text-muted)', fontFamily: "'DM Mono', monospace", fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <th style={{ padding: '16px', borderBottom: '1px solid var(--border-default)' }}>Timestamp</th>
                <th style={{ padding: '16px', borderBottom: '1px solid var(--border-default)' }}>Customer ID</th>
                <th style={{ padding: '16px', borderBottom: '1px solid var(--border-default)' }}>Offer Category</th>
                <th style={{ padding: '16px', borderBottom: '1px solid var(--border-default)' }}>Mode</th>
                <th style={{ padding: '16px', borderBottom: '1px solid var(--border-default)' }}>Actions Dispatched</th>
                <th style={{ padding: '16px', borderBottom: '1px solid var(--border-default)' }}>Status Update</th>
              </tr>
            </thead>
            <tbody>
              {filteredLogs.map(log => {
                return (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedLog(log)}
                    style={{
                      borderBottom: '1px solid rgba(255,255,255,0.03)',
                      transition: 'background 0.2s',
                      cursor: 'pointer',
                      background: 'transparent'
                    }}
                    onMouseOver={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
                    onMouseOut={(e) => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: '16px', color: 'var(--text-muted)', fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td style={{ padding: '16px', fontWeight: 600 }}>{log.customer_id}</td>
                    <td style={{ padding: '16px' }}>
                      <div style={{ display: 'inline-block', padding: '4px 8px', borderRadius: 4, background: `rgba(0, 212, 255, 0.1)`, color: '#00d4ff', fontFamily: "'DM Mono', monospace", fontSize: 11, fontWeight: 700 }}>
                        {String(log.risk_category).toUpperCase().replace(/_/g, ' ')}
                      </div>
                      <div style={{ marginTop: 4, color: 'var(--text-muted)', fontSize: 11, fontFamily: "'DM Mono', monospace" }}>
                        Score: {log.risk_score}
                      </div>
                    </td>
                    <td style={{ padding: '16px', fontFamily: "'DM Mono', monospace", fontSize: 11, color: log.intervention_type === 'AUTOMATED' ? '#00d4ff' : '#c4b5fd' }}>
                      {log.intervention_type}
                    </td>
                    <td style={{ padding: '16px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {log.actions_triggered?.map((a, i) => (
                          <span key={i} style={{ color: '#b0b0cc', fontSize: 12 }}>• {a}</span>
                        ))}
                      </div>
                    </td>
                    <td style={{ padding: '16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{
                          width: 8, height: 8, borderRadius: '50%',
                          background: log.status.includes('PAID') || log.status.includes('PENDING') ? '#06ffa5' : log.status.includes('NO_RESPONSE') ? '#f59e0b' : '#ff4757'
                        }}></span>
                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#c0c0d0' }}>
                          {log.status.replace('_', ' ')}
                        </span>
                      </div>
                      <div style={{ marginTop: 4, color: 'var(--text-muted)', fontSize: 11 }}>
                        New Score: {log.updated_risk_score}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {selectedLog && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(4px)',
          display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 9999
        }} onClick={() => setSelectedLog(null)}>
          <div style={{
            background: 'var(--bg-card)', width: 600, maxWidth: '90%', maxHeight: '90vh',
            borderRadius: 16, overflowY: 'auto', border: '1px solid var(--border-default)',
            boxShadow: '0 24px 48px rgba(0,0,0,0.5)'
          }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: 24, borderBottom: '1px solid var(--border-default)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: "'DM Mono', monospace", marginBottom: 4 }}>
                  {new Date(selectedLog.timestamp).toLocaleString()}
                </div>
                <h2 style={{ margin: 0, fontSize: 20, color: 'var(--text-primary)' }}>
                  Intervention Ledger: {selectedLog.customer_id}
                </h2>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 24 }}
              >×</button>
            </div>

            <div style={{ padding: 24 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
                <div style={{ background: 'var(--bg-surface-2)', padding: 16, borderRadius: 8 }}>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>Risk Score</div>
                  <div style={{ fontSize: 24, color: '#ff6b35', fontFamily: "'DM Mono', monospace", fontWeight: 700 }}>{selectedLog.risk_score}</div>
                </div>
                <div style={{ background: 'var(--bg-surface-2)', padding: 16, borderRadius: 8 }}>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>Offer Category</div>
                  <div style={{ fontSize: 13, color: '#00d4ff', fontWeight: 600 }}>{selectedLog.risk_category}</div>
                </div>
              </div>

              {selectedLog.full_audit ? (
                <>
                  <h3 style={{ fontSize: 14, color: 'var(--text-primary)', marginBottom: 12 }}>Enterprise Audit Context</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>

                    {/* LEFT COL: Core Audit & Governance */}
                    <div>
                      <div style={{ background: 'var(--bg-surface-2)', padding: 16, borderRadius: 8, height: '100%' }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 12 }}>Arbitration Matrix</div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 12 }}>
                          <span style={{ color: 'var(--text-muted)' }}>Primary Offer:</span>
                          <span style={{ color: '#00d4ff', fontWeight: 600 }}>{selectedLog.full_audit.offer_name}</span>
                        </div>
                        {selectedLog.full_audit.fallback_offer && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 12 }}>
                            <span style={{ color: 'var(--text-muted)' }}>Fallback Link:</span>
                            <span style={{ color: 'var(--text-primary)' }}>{selectedLog.full_audit.fallback_offer}</span>
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 12 }}>
                          <span style={{ color: 'var(--text-muted)' }}>Delivery Matrix:</span>
                          <span style={{ color: 'var(--text-primary)' }}>{selectedLog.full_audit.channel} ({selectedLog.full_audit.timing})</span>
                        </div>

                        <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border-light)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 12 }}>
                            <span style={{ color: 'var(--text-muted)' }}>Governance:</span>
                            <span style={{ color: selectedLog.full_audit.governance_status.includes('Blocked') ? '#ff4757' : '#06ffa5' }}>
                              {selectedLog.full_audit.governance_status.includes('Blocked') ? 'BLOCKED' : 'APPROVED'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                            <span style={{ color: 'var(--text-muted)' }}>Fairness ID:</span>
                            <span style={{ color: selectedLog.full_audit.fairness_flag === 'CLEAR' ? '#06ffa5' : '#ffb020' }}>
                              {selectedLog.full_audit.fairness_flag}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* RIGHT COL: AI Context & Financial Justification */}
                    <div>
                      {selectedLog.full_audit.model_context ? (
                        <div style={{ background: 'var(--bg-surface-2)', padding: 16, borderRadius: 8, height: '100%' }}>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 12 }}>Model Architectures</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12, fontFamily: "'DM Mono', monospace" }}>
                            <span style={{ color: 'var(--text-muted)' }}>Ensemble Band:</span>
                            <span style={{ color: '#c4b5fd' }}>{selectedLog.full_audit.model_context.ensemble_risk_band}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12, fontFamily: "'DM Mono', monospace" }}>
                            <span style={{ color: 'var(--text-muted)' }}>Behavioral Stress:</span>
                            <span style={{ color: selectedLog.full_audit.model_context.behavioral_stress === 'HIGH' ? '#ff4757' : '#06ffa5' }}>{selectedLog.full_audit.model_context.behavioral_stress}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: 12, fontFamily: "'DM Mono', monospace" }}>
                            <span style={{ color: 'var(--text-muted)' }}>Cashflow Instability:</span>
                            <span style={{ color: selectedLog.full_audit.model_context.cashflow_instability === 'HIGH' ? '#ff4757' : '#06ffa5' }}>{selectedLog.full_audit.model_context.cashflow_instability}</span>
                          </div>
                        </div>
                      ) : (
                        <div style={{ background: 'var(--bg-surface-2)', padding: 16, borderRadius: 8, height: '100%', fontSize: 12, color: 'var(--text-muted)' }}>Legacy context array</div>
                      )}
                    </div>
                  </div>



                  {/* Financial Impact & Liquidity (THE RESULT) */}


                  {/* Exposure Control */}
                  {selectedLog.full_audit.exposure_control && (
                    <div style={{ marginTop: 16, padding: 16, background: 'var(--bg-surface-1)', borderRadius: 8, borderLeft: '3px solid #6366f1' }}>
                      <div style={{ fontSize: 11, color: '#818cf8', textTransform: 'uppercase', marginBottom: 8, fontWeight: 600 }}>Exposure Control Lockbox</div>
                      <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12, color: 'var(--text-primary)' }}>
                        {selectedLog.full_audit.exposure_control.map((ctrl, i) => (
                          <li key={i} style={{ marginBottom: 4 }}>{ctrl}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <div style={{ padding: 24, textAlign: 'center', border: '1px dashed var(--border-default)', borderRadius: 8, color: 'var(--text-muted)' }}>
                  Detailed audit blocks are only available for Enterprise logic deployments.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
