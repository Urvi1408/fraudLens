import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import (
    average_precision_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from xgboost import XGBClassifier

RAW_CSV = Path("data/raw/PS_20174392719_1491204439457_log.csv")
MODELS_DIR = Path("models")
DATA_DIR = Path("data")
TX_TYPES = ["CASH_IN", "CASH_OUT", "DEBIT", "PAYMENT", "TRANSFER"]


def build_features(df):
    out = pd.DataFrame(index=df.index)
    out["amount"] = df["amount"].astype(float)
    out["log_amount"] = np.log1p(df["amount"].clip(lower=0).astype(float))
    out["hour"] = (df["step"].astype(int) % 24).astype(int)
    out["is_merchant_dest"] = df["nameDest"].astype(str).str.startswith("M").astype(int)
    for tx_type in TX_TYPES:
        out[f"type_{tx_type}"] = (df["type"] == tx_type).astype(int)
    return out


def compute_metrics(y_true, y_prob, y_pred):
    return {
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, y_prob)), 4),
        "pr_auc": round(float(average_precision_score(y_true, y_prob)), 4),
    }


def main():
    if not RAW_CSV.exists():
        raise FileNotFoundError(
            f"PaySim CSV not found at {RAW_CSV}. Extract it into data/raw/ first."
        )

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    cols = ["step", "type", "amount", "nameOrig", "nameDest", "isFraud"]
    df = pd.read_csv(RAW_CSV, usecols=cols)

    fraud_df = df[df["isFraud"] == 1]
    normal_df = df[df["isFraud"] == 0].sample(n=150000, random_state=42)
    sample_df = (
        pd.concat([fraud_df, normal_df], ignore_index=True)
        .sample(frac=1, random_state=42)
        .reset_index(drop=True)
    )

    train_df, test_df = train_test_split(
        sample_df, test_size=0.2, stratify=sample_df["isFraud"], random_state=42
    )

    X_train = build_features(train_df)
    y_train = train_df["isFraud"].astype(int)
    X_test = build_features(test_df)
    y_test = test_df["isFraud"].astype(int)

    scale_pos_weight = float((y_train == 0).sum() / max((y_train == 1).sum(), 1))

    xgb_model = XGBClassifier(
        n_estimators=200,
        max_depth=6,
        learning_rate=0.08,
        subsample=0.8,
        colsample_bytree=0.8,
        scale_pos_weight=scale_pos_weight,
        eval_metric="logloss",
        random_state=42,
        n_jobs=-1,
    )
    xgb_model.fit(X_train, y_train)
    xgb_prob = xgb_model.predict_proba(X_test)[:, 1]
    xgb_pred = (xgb_prob >= 0.5).astype(int)

    rf_model = RandomForestClassifier(
        n_estimators=150,
        max_depth=12,
        class_weight="balanced",
        random_state=42,
        n_jobs=-1,
    )
    rf_model.fit(X_train, y_train)
    rf_prob = rf_model.predict_proba(X_test)[:, 1]
    rf_pred = (rf_prob >= 0.5).astype(int)

    iso_model = IsolationForest(
        n_estimators=150,
        contamination=0.05,
        random_state=42,
        n_jobs=-1,
    )
    iso_model.fit(X_train[y_train == 0])
    train_raw_iso = -iso_model.decision_function(X_train[y_train == 0])
    p1, p99 = np.percentile(train_raw_iso, [1, 99])
    denom = max(float(p99 - p1), 1e-6)

    test_raw_iso = -iso_model.decision_function(X_test)
    iso_norm = np.clip((test_raw_iso - p1) / denom, 0.0, 1.0)
    iso_pred = (iso_model.predict(X_test) == -1).astype(int)

    metrics = {
        "xgboost": compute_metrics(y_test, xgb_prob, xgb_pred),
        "random_forest": compute_metrics(y_test, rf_prob, rf_pred),
        "isolation_forest": compute_metrics(y_test, iso_norm, iso_pred),
        "dataset_summary": {
            "train_rows": int(len(train_df)),
            "test_rows": int(len(test_df)),
            "fraud_rows_in_sample": int(sample_df["isFraud"].sum()),
            "sampled_fraud_rate": round(float(sample_df["isFraud"].mean()), 4),
        },
    }

    xgb_model.save_model(str(MODELS_DIR / "xgb_model.json"))
    joblib.dump(iso_model, MODELS_DIR / "iso_model.pkl")

    with open(MODELS_DIR / "iso_bounds.json", "w") as f:
        json.dump({"p1": float(p1), "p99": float(p99)}, f, indent=2)

    with open(MODELS_DIR / "feature_cols.json", "w") as f:
        json.dump(list(X_train.columns), f, indent=2)

    with open(DATA_DIR / "metrics.json", "w") as f:
        json.dump(metrics, f, indent=2)

    test_fraud = test_df[test_df["isFraud"] == 1]
    test_normal = test_df[test_df["isFraud"] == 0]

    demo_fraud = test_fraud.sample(n=20, random_state=42)
    demo_normal = test_normal.sample(n=180, random_state=42)
    demo_df = (
        pd.concat([demo_fraud, demo_normal], ignore_index=True)
        .sample(frac=1, random_state=42)
        .drop(columns=["isFraud"])
    )
    demo_df.to_csv(DATA_DIR / "demo_upload.csv", index=False)

    remaining_fraud = test_fraud.drop(index=demo_fraud.index)
    remaining_normal = test_normal.drop(index=demo_normal.index)

    sim_df = (
        pd.concat(
            [
                remaining_fraud.sample(n=15, random_state=42),
                remaining_normal.sample(n=85, random_state=42),
            ],
            ignore_index=True,
        )
        .sample(frac=1, random_state=42)
        .drop(columns=["isFraud"])
    )
    sim_df.to_csv(DATA_DIR / "sim_pool.csv", index=False)

    print(json.dumps(metrics, indent=2))
    print("Done.")


if __name__ == "__main__":
    main()