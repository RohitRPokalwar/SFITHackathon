"""
LSTM Training Script (Time-based trends)
Uses: weekly_behavior only (sequence model)
Target: will_default_next_30d
"""

import os
import sys
import random
import numpy as np
import pandas as pd
import yaml
import joblib
import csv

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader

from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import train_test_split
from sklearn.metrics import roc_auc_score, classification_report

random.seed(42)
np.random.seed(42)
torch.manual_seed(42)
# Force CPU-only for reliability on Windows laptops / low VRAM
os.environ.setdefault("CUDA_VISIBLE_DEVICES", "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
DEVICE = torch.device("cpu")


def load_config():
    with open(os.path.join(ROOT, "config", "model_config.yaml"), "r") as f:
        return yaml.safe_load(f)


def _pick_id_col(df: pd.DataFrame) -> str:
    return "user_id" if "user_id" in df.columns else "customer_id"


class SeqDataset(Dataset):
    def __init__(self, X: np.ndarray, y: np.ndarray):
        self.X = torch.tensor(X, dtype=torch.float32)
        self.y = torch.tensor(y, dtype=torch.float32)

    def __len__(self):
        return len(self.y)

    def __getitem__(self, idx):
        return self.X[idx], self.y[idx]


class LSTMModel(nn.Module):
    def __init__(self, input_size: int, hidden_size: int, num_layers: int, dropout: float):
        super().__init__()
        self.lstm = nn.LSTM(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0.0,
        )
        self.fc = nn.Sequential(
            nn.Linear(hidden_size, 32),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(32, 1),
        )

    def forward(self, x):
        out, _ = self.lstm(x)
        last = out[:, -1, :]
        logits = self.fc(last).squeeze(-1)
        return logits


def build_last_window_per_user(df: pd.DataFrame, features: list, target: str, seq_len: int, label_week: int = 52):
    """
    Memory-safe setup: ONE sequence per user.

    X: last `seq_len` weeks ending at `label_week`
    y: target at `label_week` (will_default_next_30d for that week)
    """
    id_col = _pick_id_col(df)
    df = df.copy()
    df["week_number"] = pd.to_numeric(df["week_number"], errors="coerce").fillna(0).astype(int)
    df[target] = pd.to_numeric(df[target], errors="coerce").fillna(0).astype(int)

    # Only keep weeks needed for the final window + label week
    start_week = max(1, int(label_week) - int(seq_len) + 1)
    needed = df[(df["week_number"] >= start_week) & (df["week_number"] <= int(label_week))].copy()
    if needed.empty:
        return np.zeros((0, seq_len, len(features)), dtype=np.float32), np.zeros((0,), dtype=np.float32)

    needed = needed.sort_values([id_col, "week_number"])

    X_list = []
    y_list = []
    for uid, g in needed.groupby(id_col, sort=False):
        # Require label week present
        label_rows = g[g["week_number"] == int(label_week)]
        if label_rows.empty:
            continue
        y = int(label_rows.iloc[-1][target])

        # Take last seq_len rows up to label_week; pad if fewer
        vals = g[features].to_numpy(dtype=np.float32, copy=False)
        if vals.shape[0] >= seq_len:
            seq = vals[-seq_len:]
        else:
            pad = np.repeat(vals[:1], repeats=(seq_len - vals.shape[0]), axis=0) if vals.shape[0] > 0 else np.zeros((seq_len, len(features)), dtype=np.float32)
            seq = np.vstack([pad, vals])

        X_list.append(seq)
        y_list.append(y)

    if not X_list:
        return np.zeros((0, seq_len, len(features)), dtype=np.float32), np.zeros((0,), dtype=np.float32)

    X = np.stack(X_list).astype(np.float32, copy=False)
    y = np.asarray(y_list, dtype=np.float32)
    return X, y


def train_lstm():
    print("=" * 70)
    print("  LSTM Training — Time-based Trend Model")
    print("=" * 70)

    cfg = load_config()
    lstm_cfg = cfg["lstm"]
    FEATURES = cfg["features"]["sequence"]
    TARGET = "will_default_next_30d"
    SEQ_LEN = int(lstm_cfg["seq_len"])

    path = os.path.join(ROOT, "data", "weekly_behavior.csv")

    # Read header without pandas (avoids C-parser OOM on low-memory machines)
    with open(path, "r", encoding="utf-8", newline="") as f:
        header = next(csv.reader(f))
    header_set = set(header)

    usecols = [c for c in (["user_id", "customer_id", "week_number", TARGET] + FEATURES) if c in header_set]
    dtype_map = {c: "float32" for c in FEATURES if c in usecols}
    dtype_map.update({"week_number": "int16", TARGET: "int8"})

    # Only read the weeks needed for last-window training (weeks 45-52)
    parts = []
    for chunk in pd.read_csv(
        path,
        usecols=usecols,
        dtype=dtype_map,
        chunksize=50000,
        engine="python",
        on_bad_lines="skip",
    ):
        if "week_number" not in chunk.columns:
            continue
        chunk["week_number"] = pd.to_numeric(chunk["week_number"], errors="coerce").fillna(0).astype(int)
        chunk = chunk[(chunk["week_number"] >= 45) & (chunk["week_number"] <= 52)]
        if not chunk.empty:
            parts.append(chunk)
    df = pd.concat(parts, ignore_index=True) if parts else pd.DataFrame(columns=usecols)
    if TARGET in df.columns:
        df[TARGET] = pd.to_numeric(df[TARGET], errors="coerce").fillna(0).astype(int)

    # One sequence per user (last 8 weeks -> label at week 52)
    X_all, y_all = build_last_window_per_user(df, FEATURES, TARGET, SEQ_LEN, label_week=52)
    print(f"  User sequences: {X_all.shape} | positive rate: {float(y_all.mean()) if len(y_all) else 0:.2%}")

    # User-level split
    X_train_seq, X_test_seq, y_train, y_test = train_test_split(
        X_all, y_all, test_size=0.2, random_state=42, stratify=y_all if len(np.unique(y_all)) > 1 else None
    )

    print(f"  Train sequences: {X_train_seq.shape}")
    print(f"  Test sequences:  {X_test_seq.shape}")

    # scale features (fit on train)
    n_train, sl, n_feat = X_train_seq.shape
    scaler = StandardScaler()
    scaler.fit(X_train_seq.reshape(-1, n_feat))
    X_train_seq = scaler.transform(X_train_seq.reshape(-1, n_feat)).reshape(n_train, sl, n_feat)
    n_test = X_test_seq.shape[0]
    X_test_seq = scaler.transform(X_test_seq.reshape(-1, n_feat)).reshape(n_test, sl, n_feat)

    X_tr, X_val, y_tr, y_val = train_test_split(
        X_train_seq, y_train, test_size=0.2, random_state=42, stratify=y_train
    )

    train_loader = DataLoader(SeqDataset(X_tr, y_tr), batch_size=int(lstm_cfg["batch_size"]), shuffle=True)
    val_loader = DataLoader(SeqDataset(X_val, y_val), batch_size=int(lstm_cfg["batch_size"]), shuffle=False)
    test_loader = DataLoader(SeqDataset(X_test_seq, y_test), batch_size=int(lstm_cfg["batch_size"]), shuffle=False)

    model = LSTMModel(
        input_size=n_feat,
        hidden_size=int(lstm_cfg["hidden_size"]),
        num_layers=int(lstm_cfg["num_layers"]),
        dropout=float(lstm_cfg["dropout"]),
    ).to(DEVICE)

    pos_weight = float(lstm_cfg["pos_weight"])
    criterion = nn.BCEWithLogitsLoss(pos_weight=torch.tensor(pos_weight, device=DEVICE))
    optimizer = torch.optim.Adam(model.parameters(), lr=float(lstm_cfg["lr"]), weight_decay=float(lstm_cfg["weight_decay"]))

    best_val_auc = 0.0
    best_path = os.path.join(ROOT, "models", "lstm_model.pt")
    os.makedirs(os.path.join(ROOT, "models"), exist_ok=True)

    for epoch in range(int(lstm_cfg["epochs"])):
        model.train()
        losses = []
        for xb, yb in train_loader:
            xb, yb = xb.to(DEVICE), yb.to(DEVICE)
            optimizer.zero_grad()
            logits = model(xb)
            loss = criterion(logits, yb)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            losses.append(float(loss.item()))

        # val AUC
        model.eval()
        vp, vl = [], []
        with torch.no_grad():
            for xb, yb in val_loader:
                xb = xb.to(DEVICE)
                logits = model(xb)
                prob = torch.sigmoid(logits).cpu().numpy()
                vp.append(prob)
                vl.append(yb.numpy())
        vp = np.concatenate(vp) if vp else np.array([])
        vl = np.concatenate(vl) if vl else np.array([])
        val_auc = roc_auc_score(vl, vp) if len(np.unique(vl)) > 1 else 0.5

        if (epoch + 1) % 2 == 0 or epoch == 0:
            print(f"  Epoch {epoch+1:02d}/{lstm_cfg['epochs']} | loss={np.mean(losses):.4f} | val_auc={val_auc:.4f}")

        if val_auc > best_val_auc:
            best_val_auc = val_auc
            torch.save({"state_dict": model.state_dict(), "features": FEATURES, "seq_len": SEQ_LEN}, best_path)

    # test
    ckpt = torch.load(best_path, map_location=DEVICE)
    model.load_state_dict(ckpt["state_dict"])
    model.eval()
    tp, tl = [], []
    with torch.no_grad():
        for xb, yb in test_loader:
            xb = xb.to(DEVICE)
            prob = torch.sigmoid(model(xb)).cpu().numpy()
            tp.append(prob)
            tl.append(yb.numpy())
    tp = np.concatenate(tp) if tp else np.array([])
    tl = np.concatenate(tl) if tl else np.array([])
    test_auc = roc_auc_score(tl, tp) if len(np.unique(tl)) > 1 else 0.5
    pred = (tp >= 0.5).astype(int)

    print(f"\n  Best Val AUC:  {best_val_auc:.4f}")
    print(f"  Test ROC-AUC:  {test_auc:.4f}")
    print("\n  Classification report (threshold=0.5):")
    print(classification_report(tl, pred, target_names=["No Default", "Default"]))

    joblib.dump(scaler, os.path.join(ROOT, "models", "lstm_scaler.pkl"))
    print("  Saved scaler: models/lstm_scaler.pkl")
    print(f"  Saved model:  {best_path}")

    return model, test_auc


if __name__ == "__main__":
    train_lstm()

