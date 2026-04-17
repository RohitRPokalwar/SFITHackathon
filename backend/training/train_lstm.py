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
from sklearn.metrics import roc_auc_score, classification_report, precision_recall_curve

# Seeds
random.seed(42)
np.random.seed(42)
torch.manual_seed(42)

os.environ.setdefault("CUDA_VISIBLE_DEVICES", "")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
DEVICE = torch.device("cpu")


def load_config():
    with open(os.path.join(ROOT, "config", "model_config.yaml"), "r") as f:
        return yaml.safe_load(f)


def _pick_id_col(df):
    return "user_id" if "user_id" in df.columns else "customer_id"


class SeqDataset(Dataset):
    def __init__(self, X, y):
        self.X = torch.tensor(X, dtype=torch.float32)
        self.y = torch.tensor(y, dtype=torch.float32)

    def __len__(self):
        return len(self.y)

    def __getitem__(self, idx):
        return self.X[idx], self.y[idx]


class LSTMModel(nn.Module):
    def __init__(self, input_size, hidden_size, num_layers, dropout):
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


def build_last_window_per_user(df, features, target, seq_len, label_week=52):
    id_col = _pick_id_col(df)

    df["week_number"] = pd.to_numeric(df["week_number"], errors="coerce").fillna(0).astype(int)
    df[target] = pd.to_numeric(df[target], errors="coerce").fillna(0).astype(int)

    start_week = max(1, label_week - seq_len + 1)
    df = df[(df["week_number"] >= start_week) & (df["week_number"] <= label_week)]
    df = df.sort_values([id_col, "week_number"])

    X_list, y_list = [], []

    for uid, g in df.groupby(id_col):
        label_rows = g[g["week_number"] == label_week]
        if label_rows.empty:
            continue

        y = int(label_rows.iloc[-1][target])
        vals = g[features].to_numpy(dtype=np.float32)

        if len(vals) >= seq_len:
            seq = vals[-seq_len:]
        else:
            pad = np.zeros((seq_len - len(vals), len(features)))
            seq = np.vstack([pad, vals])

        X_list.append(seq)
        y_list.append(y)

    return np.array(X_list), np.array(y_list)


def train_lstm():
    print("=" * 70)
    print("  LSTM Training — Time-based Trend Model")
    print("=" * 70)

    cfg = load_config()
    FEATURES = cfg["features"]["sequence"]
    lstm_cfg = cfg["lstm"]

    path = os.path.join(ROOT, "data", "weekly_behavior.csv")

    df = pd.read_csv(path)
    X_all, y_all = build_last_window_per_user(df, FEATURES, "will_default_next_30d", lstm_cfg["seq_len"])

    print(f"User sequences: {X_all.shape} | positive rate: {y_all.mean():.2%}")

    X_train, X_test, y_train, y_test = train_test_split(
        X_all, y_all, test_size=0.2, random_state=42, stratify=y_all
    )

    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train.reshape(-1, X_train.shape[-1])).reshape(X_train.shape)
    X_test = scaler.transform(X_test.reshape(-1, X_test.shape[-1])).reshape(X_test.shape)

    train_loader = DataLoader(SeqDataset(X_train, y_train), batch_size=64, shuffle=True)
    test_loader = DataLoader(SeqDataset(X_test, y_test), batch_size=64)

    model = LSTMModel(X_train.shape[2], 64, 2, 0.3).to(DEVICE)

    # Dynamic class weight
    pos = np.sum(y_train == 1)
    neg = np.sum(y_train == 0)
    pos_weight = torch.tensor([neg / (pos + 1e-8)], device=DEVICE)

    criterion = nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    optimizer = torch.optim.Adam(model.parameters(), lr=0.001)

    # Training
    for epoch in range(10):
        model.train()
        for xb, yb in train_loader:
            xb, yb = xb.to(DEVICE), yb.to(DEVICE)
            optimizer.zero_grad()
            loss = criterion(model(xb), yb)
            loss.backward()
            optimizer.step()

    # Prediction
    model.eval()
    tp, tl = [], []

    with torch.no_grad():
        for xb, yb in test_loader:
            xb = xb.to(DEVICE)
            prob = torch.sigmoid(model(xb)).cpu().numpy()
            tp.append(prob)
            tl.append(yb.numpy())

    tp = np.concatenate(tp)
    tl = np.concatenate(tl)

    # AUC
    auc = roc_auc_score(tl, tp)

    # Threshold tuning
    precision, recall, thresholds = precision_recall_curve(tl, tp)
    f1 = 2 * (precision * recall) / (precision + recall + 1e-8)

    best_idx = np.argmax(f1)
    best_threshold = thresholds[best_idx]

    print(f"\nBest Threshold: {best_threshold:.3f}")
    print(f"Precision: {precision[best_idx]:.3f}")
    print(f"Recall: {recall[best_idx]:.3f}")

    pred = (tp >= best_threshold).astype(int)

    print(f"\nTest ROC-AUC: {auc:.4f}")
    print("\nClassification Report (Optimized Threshold):")
    print(classification_report(tl, pred))

    return model


if __name__ == "__main__":
    train_lstm()