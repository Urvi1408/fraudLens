import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from xgboost import XGBClassifier

ROOT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT_DIR / "models"
DATA_DIR = ROOT_DIR / "data"
STATIC_DIR = ROOT_DIR / "static"


def make_model_comparison_chart():
    with open(DATA_DIR / "metrics.json", "r", encoding="utf-8") as f:
        metrics = json.load(f)

    models = ["xgboost", "random_forest", "isolation_forest"]
    labels = ["XGBoost", "Random Forest", "Isolation Forest"]
    metric_keys = ["precision", "recall", "f1", "roc_auc", "pr_auc"]
    metric_labels = ["Precision", "Recall", "F1", "ROC-AUC", "PR-AUC"]

    x = np.arange(len(metric_keys))
    width = 0.25

    fig, ax = plt.subplots(figsize=(8.5, 4.6))
    for i, (m_key, m_label) in enumerate(zip(models, labels)):
        vals = [float(metrics[m_key].get(k, 0.0)) for k in metric_keys]
        ax.bar(x + (i - 1) * width, vals, width, label=m_label)

    ax.set_ylabel("Score (0 to 1)")
    ax.set_title("FraudLens Model Comparison (Unseen Test Set)")
    ax.set_xticks(x)
    ax.set_xticklabels(metric_labels)
    ax.set_ylim(0, 1.08)
    ax.legend()
    ax.grid(axis="y", linestyle="--", alpha=0.4)

    fig.savefig(STATIC_DIR / "model_comparison.png", dpi=150, bbox_inches="tight")
    plt.close(fig)


def make_feature_importance_chart():
    xgb_model = XGBClassifier()
    xgb_model.load_model(MODELS_DIR / "xgb_model.json")

    with open(MODELS_DIR / "feature_cols.json", "r", encoding="utf-8") as f:
        feature_cols = json.load(f)

    importances = xgb_model.feature_importances_
    order = np.argsort(importances)
    sorted_cols = [feature_cols[i] for i in order]
    sorted_vals = importances[order]

    fig, ax = plt.subplots(figsize=(7.5, 4.5))
    ax.barh(sorted_cols, sorted_vals)
    ax.set_xlabel("Importance (XGBoost)")
    ax.set_title("Feature Importance Driving Fraud Scores")
    ax.grid(axis="x", linestyle="--", alpha=0.4)

    fig.savefig(STATIC_DIR / "feature_importance.png", dpi=150, bbox_inches="tight")
    plt.close(fig)


if __name__ == "__main__":
    STATIC_DIR.mkdir(parents=True, exist_ok=True)
    make_model_comparison_chart()
    make_feature_importance_chart()
    print("Saved charts to static/: model_comparison.png, feature_importance.png")