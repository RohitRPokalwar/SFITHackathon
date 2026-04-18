"""
Fast Scored Customers Generator — 150 Users
Uses PKL models directly for batch scoring + batch SHAP.
No per-customer SHAP loop = 10x faster.
"""

import os, sys, json, random
import numpy as np
import pandas as pd
import joblib, yaml, torch

sys.stdout.reconfigure(encoding="utf-8")
random.seed(42)
np.random.seed(42)

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)
DATA_DIR = os.path.join(ROOT, "data")
MODELS_DIR = os.path.join(ROOT, "models")
OUTPUT_PATH = os.path.join(DATA_DIR, "scored_customers.json")

NUM_USERS = 5000

def main():
    print("\n" + "=" * 60)
    print(f"  FAST SCORING ENGINE — {NUM_USERS} Users (Batch PKL)")
    print("=" * 60)

    # ── Load config ──
    with open(os.path.join(ROOT, "config", "model_config.yaml")) as f:
        config = yaml.safe_load(f)
    with open(os.path.join(ROOT, "config", "thresholds.yaml")) as f:
        thresholds = yaml.safe_load(f)

    FEATURES = config["features"]["tabular"]
    SEQ_FEATURES = config["features"]["sequence"]
    rt = thresholds["risk_thresholds"]
    th_high = rt["high_risk"]
    th_low = rt["monitor_only"]

    # ── Load PKL models ──
    print("  Loading models from PKL...")
    lgbm = joblib.load(os.path.join(MODELS_DIR, "lgbm_model.pkl"))
    lstm_bundle = joblib.load(os.path.join(MODELS_DIR, "lstm_model.pkl"))
    lstm_scaler = lstm_bundle["scaler"]
    lstm_cfg = lstm_bundle["model_config"]
    seq_len = lstm_bundle.get("seq_len", 8)
    lstm_feats = lstm_bundle.get("features", SEQ_FEATURES)

    # Rebuild LSTM model
    from inference.predict import LSTMModel
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    lstm_model = LSTMModel(
        input_size=lstm_cfg["input_size"],
        hidden_size=lstm_cfg["hidden_size"],
        num_layers=lstm_cfg["num_layers"],
        dropout=lstm_cfg["dropout"],
    ).to(device)
    lstm_model.load_state_dict(lstm_bundle["model_state_dict"])
    lstm_model.eval()

    # ── Load SHAP (batch) ──
    import shap
    explainer = shap.TreeExplainer(lgbm)

    # ── Load data ──
    customers_df = pd.read_csv(os.path.join(DATA_DIR, "customers.csv"))
    weekly_df = pd.read_csv(os.path.join(DATA_DIR, "weekly_behavior.csv"))

    # Normalize ID column
    id_col = "user_id" if "user_id" in weekly_df.columns else "customer_id"
    cust_id_col = "user_id" if "user_id" in customers_df.columns else "customer_id"
    weekly_df["_id"] = weekly_df[id_col].astype(str)
    customers_df["_id"] = customers_df[cust_id_col].astype(str)
    if "customer_id" not in weekly_df.columns:
        weekly_df["customer_id"] = weekly_df[id_col]

    latest_week = int(weekly_df["week_number"].max())

    # Stratified Sampling for Balanced Distribution
    latest = weekly_df[weekly_df["week_number"] == latest_week].copy()
    sort_col = "stress_level" if "stress_level" in latest.columns else "will_default_next_30d"
    all_sorted = latest.sort_values(sort_col, ascending=False)
    
    # 1. High Stress Segment (Top 1,200)
    high_segment = all_sorted.head(1200)
    
    # 2. Medium Stress Segment (Next 1,300)
    medium_segment = all_sorted.iloc[1200:2500]
    
    # 3. Normal/Low Segment (Random 2,500 from the rest)
    rest_pool = all_sorted.iloc[2500:]
    low_segment = rest_pool.sample(min(2500, len(rest_pool)), random_state=42)
    
    # Combine
    selected_latest = pd.concat([high_segment, medium_segment, low_segment])
    selected_ids = selected_latest["_id"].tolist()

    print(f"  Sampled {len(selected_ids)} users from week {latest_week}:")
    print(f"    - High Stress: {len(high_segment)}")
    print(f"    - Medium Stress: {len(medium_segment)}")
    print(f"    - Normal/Low Stress: {len(low_segment)}")

    # ── Build feature matrices ──
    # For LightGBM: need FEATURES columns from latest weekly row
    feature_rows = []
    cust_map = {}
    for cid in selected_ids:
        row = latest[latest["_id"] == cid]
        if row.empty:
            continue
        r = row.iloc[0]
        feat_vals = {f: float(r.get(f, 0) if pd.notna(r.get(f, 0)) else 0) for f in FEATURES}
        feature_rows.append(feat_vals)
        cust_map[cid] = feat_vals

    X_lgbm = np.array([[fr.get(f, 0.0) for f in FEATURES] for fr in feature_rows], dtype=np.float32)
    cids = list(cust_map.keys())

    # ── Batch LightGBM predict ──
    print("  Running batch LightGBM predict...")
    lgbm_probs = lgbm.predict(X_lgbm)

    # ── Batch SHAP ──
    print("  Computing batch SHAP values...")
    raw_shap = explainer.shap_values(X_lgbm)
    if isinstance(raw_shap, list):
        shap_matrix = raw_shap[1] if len(raw_shap) > 1 else raw_shap[0]
    else:
        shap_matrix = raw_shap

    # ── Batch LSTM predict ──
    print("  Running batch LSTM predict...")
    X_seq_list = []
    for fr in feature_rows:
        seq_vec = np.array([[fr.get(f, 0.0) for f in lstm_feats]], dtype=np.float32)
        seq = np.tile(seq_vec, (seq_len, 1))
        seq_scaled = lstm_scaler.transform(seq)
        X_seq_list.append(seq_scaled)

    X_seq_batch = np.array(X_seq_list, dtype=np.float32)
    with torch.no_grad():
        logits = lstm_model(torch.tensor(X_seq_batch, dtype=torch.float32, device=device))
        lstm_probs = torch.sigmoid(logits).cpu().numpy().flatten()

    # ── Build scored records ──
    print("  Building scored records...")
    scored = []
    for idx, cid in enumerate(cids):
        lgbm_p = float(lgbm_probs[idx])
        lstm_p = float(lstm_probs[idx])
        ensemble_p = float(np.clip(0.65 * lgbm_p + 0.35 * lstm_p, 0.0, 1.0))

        # Risk level
        if ensemble_p >= th_high:
            risk_level = "HIGH"
        elif ensemble_p >= th_low:
            risk_level = "MEDIUM"
        else:
            risk_level = "LOW"

        # Anomaly flag
        fr = feature_rows[idx]
        anomaly = bool(
            fr.get("failed_autodebit_count", 0) >= 3
            or fr.get("credit_utilization", 0) >= 0.92
            or fr.get("salary_delay_days", 0) >= 12
        )

        # SHAP drivers
        shap_vals = shap_matrix[idx]
        drivers = []
        for fi, fname in enumerate(FEATURES):
            sv = float(shap_vals[fi])
            drivers.append({
                "feature": fname,
                "contribution": round(sv, 4),
                "direction": "INCREASES_RISK" if sv > 0 else "DECREASES_RISK",
                "abs_contribution": round(abs(sv), 4),
            })
        drivers.sort(key=lambda d: d["abs_contribution"], reverse=True)
        top3 = [{"feature": d["feature"], "contribution": d["contribution"], "direction": d["direction"]} for d in drivers[:3]]

        # Build human explanation from top drivers
        top_labels = []
        for d in drivers[:3]:
            feat_label = d["feature"].replace("_", " ")
            intensity = "strong" if d["abs_contribution"] >= 0.1 else "moderate" if d["abs_contribution"] >= 0.03 else "mild"
            direction = "increasing risk" if d["direction"] == "INCREASES_RISK" else "reducing risk"
            top_labels.append(f"{feat_label} ({intensity}, {direction})")

        explanation = (
            f"This customer is assessed at {risk_level} risk ({ensemble_p*100:.1f}%). "
            f"Key drivers: {', '.join(top_labels)}. "
            f"LightGBM={lgbm_p*100:.1f}%, LSTM={lstm_p*100:.1f}%."
        )

        # Confidence
        confidence = round(float(np.clip(1.0 - np.var([lgbm_p, lstm_p, ensemble_p]), 0.4, 0.99)), 2)

        # Customer profile
        cust_row = customers_df[customers_df["_id"] == cid]
        prof = cust_row.iloc[0].to_dict() if len(cust_row) > 0 else {}

        record = {
            "customer_id": str(cid),
            "name": str(prof.get("name", "")),
            "city": str(prof.get("city", "Unknown")),
            "occupation": str(prof.get("occupation", "")),
            "product_type": str(prof.get("product_type", "")),
            "age": int(prof.get("age", 0) or 0),
            "monthly_salary": float(prof.get("monthly_salary", 0) or 0),
            "credit_score": int(prof.get("credit_score", 0) or 0),
            "loan_amount": float(prof.get("loan_amount", 0) or 0),
            "emi_amount": float(prof.get("emi_amount", 0) or 0),
            "credit_limit": float(prof.get("credit_limit", 0) or 0),
            "lgbm_prob": round(lgbm_p, 4),
            "gru_prob": round(lstm_p, 4),
            "ensemble_prob": round(ensemble_p, 4),
            "risk_score": round(ensemble_p, 4),
            "risk_level": risk_level,
            "anomaly_flag": anomaly,
            "shap_top3": top3,
            "all_shap": drivers,
            "shap_values": {f: round(float(shap_vals[fi]), 4) for fi, f in enumerate(FEATURES)},
            "human_explanation": explanation,
            "confidence": confidence,
        }
        scored.append(record)

    scored.sort(key=lambda r: float(r["ensemble_prob"]), reverse=True)

    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(scored, f, indent=2, default=str)

    high = sum(1 for s in scored if s["risk_level"] == "HIGH")
    med = sum(1 for s in scored if s["risk_level"] == "MEDIUM")
    low = sum(1 for s in scored if s["risk_level"] == "LOW")

    print(f"\n  ✅ Scored {len(scored)} customers")
    print(f"     HIGH: {high} | MEDIUM: {med} | LOW: {low}")
    print(f"  📄 Saved: {OUTPUT_PATH} ({os.path.getsize(OUTPUT_PATH)/1024:.0f} KB)")
    print("=" * 60)


if __name__ == "__main__":
    main()
