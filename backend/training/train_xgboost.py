"""
XGBoost Training Script (Financial Strength)
Uses: customers + salary + payments
Target: will_default_next_30d (aggregated per user from weekly_behavior)
"""

import os
import sys
import random
import numpy as np
import pandas as pd
import yaml
import joblib

from sklearn.model_selection import train_test_split
from sklearn.metrics import roc_auc_score, average_precision_score, classification_report

from xgboost import XGBClassifier

random.seed(42)
np.random.seed(42)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def load_config():
    with open(os.path.join(ROOT, "config", "model_config.yaml"), "r") as f:
        return yaml.safe_load(f)


def _pick_id_col(df: pd.DataFrame) -> str:
    return "user_id" if "user_id" in df.columns else "customer_id"


def _aggregate_salary(salary_df: pd.DataFrame) -> pd.DataFrame:
    id_col = _pick_id_col(salary_df)
    salary_df = salary_df.copy()
    salary_df["salary_amount"] = pd.to_numeric(salary_df["salary_amount"], errors="coerce").fillna(0.0)
    salary_df["credit_delay_days"] = pd.to_numeric(salary_df["credit_delay_days"], errors="coerce").fillna(0.0)
    salary_df["bonus_amount"] = pd.to_numeric(salary_df.get("bonus_amount", 0), errors="coerce").fillna(0.0)
    g = salary_df.groupby(id_col, as_index=False).agg(
        salary_mean=("salary_amount", "mean"),
        salary_std=("salary_amount", "std"),
        salary_max_delay_days=("credit_delay_days", "max"),
        salary_bonus_sum=("bonus_amount", "sum"),
    )
    g["salary_std"] = g["salary_std"].fillna(0.0)
    return g


def _aggregate_payments(pay_df: pd.DataFrame) -> pd.DataFrame:
    id_col = _pick_id_col(pay_df)
    pay_df = pay_df.copy()
    for c in ["emi_amount", "emi_paid", "days_late", "outstanding_balance", "penalty_applied"]:
        if c in pay_df.columns:
            pay_df[c] = pd.to_numeric(pay_df[c], errors="coerce").fillna(0.0)

    pay_df["is_late"] = (pay_df.get("days_late", 0) > 0).astype(int)
    pay_df["is_missed"] = (pay_df.get("emi_paid", 0) <= 0).astype(int)
    pay_df["has_penalty"] = (pay_df.get("penalty_applied", 0) > 0).astype(int)

    g = pay_df.groupby(id_col, as_index=False).agg(
        pay_late_rate=("is_late", "mean"),
        pay_mean_days_late=("days_late", "mean"),
        pay_missed_rate=("is_missed", "mean"),
        pay_penalty_rate=("has_penalty", "mean"),
        pay_outstanding_ratio=("outstanding_balance", "mean"),
    )
    # normalize outstanding by max loan_amount later if present; keep as raw mean for now
    return g


def _build_target(weekly_df: pd.DataFrame) -> pd.DataFrame:
    id_col = _pick_id_col(weekly_df)
    weekly_df = weekly_df.copy()
    weekly_df["will_default_next_30d"] = pd.to_numeric(weekly_df["will_default_next_30d"], errors="coerce").fillna(0).astype(int)
    # Financial model labels: whether the user ever flags default in the later half of the year.
    g = weekly_df[weekly_df["week_number"] >= 41].groupby(id_col, as_index=False).agg(
        will_default_next_30d=("will_default_next_30d", "max")
    )
    return g


def train_xgboost():
    print("=" * 70)
    print("  XGBoost Training — Financial Strength Model")
    print("=" * 70)

    cfg = load_config()
    xgb_cfg = cfg["xgboost"]
    FEATURES = cfg["features"]["financial"]

    data_dir = os.path.join(ROOT, "data")
    customers = pd.read_csv(os.path.join(data_dir, "customers.csv"))
    salary = pd.read_csv(os.path.join(data_dir, "salary.csv"))
    payments = pd.read_csv(os.path.join(data_dir, "payments.csv"))
    weekly = pd.read_csv(os.path.join(data_dir, "weekly_behavior.csv"))

    id_col = _pick_id_col(customers)

    sal_agg = _aggregate_salary(salary)
    pay_agg = _aggregate_payments(payments)
    y_df = _build_target(weekly)

    df = customers.merge(sal_agg, left_on=id_col, right_on=id_col, how="left").merge(
        pay_agg, left_on=id_col, right_on=id_col, how="left"
    ).merge(y_df, left_on=id_col, right_on=id_col, how="left")

    df["will_default_next_30d"] = df["will_default_next_30d"].fillna(0).astype(int)

    # Ensure required columns exist
    for col in FEATURES:
        if col not in df.columns:
            df[col] = 0.0
    X = df[FEATURES].astype(float).values
    y = df["will_default_next_30d"].values

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    model = XGBClassifier(
        objective=xgb_cfg["objective"],
        eval_metric=xgb_cfg["eval_metric"],
        max_depth=int(xgb_cfg["max_depth"]),
        learning_rate=float(xgb_cfg["learning_rate"]),
        subsample=float(xgb_cfg["subsample"]),
        colsample_bytree=float(xgb_cfg["colsample_bytree"]),
        n_estimators=int(xgb_cfg["n_estimators"]),
        reg_lambda=float(xgb_cfg["reg_lambda"]),
        random_state=int(xgb_cfg["random_state"]),
        n_jobs=int(xgb_cfg["n_jobs"]),
        tree_method="hist",
    )

    model.fit(X_train, y_train)
    probs = model.predict_proba(X_test)[:, 1]

    auc = roc_auc_score(y_test, probs) if len(np.unique(y_test)) > 1 else 0.5
    pr = average_precision_score(y_test, probs) if len(np.unique(y_test)) > 1 else 0.0
    preds = (probs >= 0.5).astype(int)

    print(f"  Test ROC-AUC: {auc:.4f}")
    print(f"  Test PR-AUC:  {pr:.4f}")
    print("\n  Classification report (threshold=0.5):")
    print(classification_report(y_test, preds, target_names=["No Default", "Default"]))

    os.makedirs(os.path.join(ROOT, "models"), exist_ok=True)
    out_path = os.path.join(ROOT, "models", "xgb_model.pkl")
    joblib.dump({"model": model, "features": FEATURES}, out_path)
    print(f"  Saved model: {out_path}")

    return model, auc


if __name__ == "__main__":
    train_xgboost()

