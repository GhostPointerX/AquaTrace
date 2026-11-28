"""
AquaTrace — Step 3: Physics-Informed XGBoost + TreeSHAP Culprit Classifier
=========================================================================
Designed for Google Colab Pro (Runtime: L4 GPU) with automatic CPU fallback.

Generates 25,000 physics-coupled spill-vessel scenarios aligned with Dąbrowska
(2024) 95% confidence ellipses (c = sqrt(-2 * ln(0.05)) ≈ 2.4477), sea states
k in {1..6}, and oil layer thickness τ^k(t):
  - 25% True Culprits (crossed origin ellipse near discharge; may sail far away)
  - 30% Hard Negatives: Innocent Nearby Ships (0.1–10 km from current slick,
        arrived AFTER discharge or missed backtracked origin)
  - 20% Hard Negatives: Early Passersby (crossed origin hours BEFORE spill)
  - 25% Routine Corridor Traffic (including benign AIS dropouts far away)

Outputs (saved to ./models and zipped to aquatrace_ml_artifacts.zip):
  - culprit_xgb.json
  - feature_schema.json
  - metrics.json
  - roc_pr_curves.png
  - shap_summary.png
"""

from __future__ import annotations

import json
import math
import os
import zipfile
from datetime import datetime, timezone
from typing import Dict, List, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import optuna
import pandas as pd
import xgboost as xgb
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedKFold, train_test_split

optuna.logging.set_verbosity(optuna.logging.WARNING)

SEED = 42
N_SAMPLES = 25_000
N_OPTUNA_TRIALS = 30
CV_FOLDS = 5
THRESHOLD_95 = math.sqrt(-2.0 * math.log(0.05))  # ~2.4477468

FEATURE_NAMES: List[str] = [
    "min_mahalanobis_to_origin",
    "mahalanobis_at_discharge",
    "time_offset_from_discharge_hrs",
    "min_dist_to_current_slick_km",
    "time_inside_origin_ellipse_hrs",
    "ais_gap_near_origin_hrs",
    "speed_drop_ratio",
    "heading_change_deg",
    "sea_state_k",
    "oil_thickness_mm",
    "spill_age_hrs",
    "vessel_type_risk",
]

FEATURE_DESCRIPTIONS: Dict[str, str] = {
    "min_mahalanobis_to_origin": "Minimum Mahalanobis distance to 95% Dąbrowska origin ellipse (<=2.4477 is inside)",
    "mahalanobis_at_discharge": "Mahalanobis distance to origin ellipse at estimated discharge time t0",
    "time_offset_from_discharge_hrs": "Signed hours from t0 at closest approach (- = before, + = after)",
    "min_dist_to_current_slick_km": "Minimum distance (km) to detected SAR slick at detection time",
    "time_inside_origin_ellipse_hrs": "Total hours vessel spent inside the 95% origin ellipse",
    "ais_gap_near_origin_hrs": "Longest AIS transmission gap (hours) near the origin corridor",
    "speed_drop_ratio": "Min speed near origin / median cruise speed (loitering/discharge indicator)",
    "heading_change_deg": "Maximum course-over-ground change (deg) near origin window",
    "sea_state_k": "Dąbrowska hydro-meteorological sea state k in {1..6} at discharge",
    "oil_thickness_mm": "Estimated slick thickness τ^k(t) in mm at SAR detection",
    "spill_age_hrs": "Estimated spill age (t_detect - t0) in hours",
    "vessel_type_risk": "AIS vessel category prior (Tanker=1.0, Cargo=0.6, Service=0.4, Other=0.2)",
}

# Dąbrowska (2024) thickness decay rates per sea state k in {1..6}
THINNING_RATE = {1: 0.18, 2: 0.22, 3: 0.28, 4: 0.34, 5: 0.42, 6: 0.52}


def _simulate_oil_thickness(k: np.ndarray, age_hrs: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    rates = np.vectorize(THINNING_RATE.get)(k)
    tau0 = rng.uniform(0.8, 2.5, size=len(k))
    tau = tau0 * np.exp(-rates * np.clip(age_hrs, 0.5, 48.0) / 10.0)
    return np.clip(tau, 0.01, 2.5)


def generate_physics_scenarios(n_samples: int = N_SAMPLES, seed: int = SEED) -> pd.DataFrame:
    """
    Generate 25,000 physics-coupled spill-vessel scenarios across 4 archetypes:
      0: culprit (25%)
      1: innocent_nearby (30%)  [Hard Negative]
      2: early_passerby (20%)   [Hard Negative]
      3: routine_traffic (25%)
    """
    rng = np.random.default_rng(seed)

    n_culprit = int(0.25 * n_samples)
    n_nearby = int(0.30 * n_samples)
    n_early = int(0.20 * n_samples)
    n_routine = n_samples - (n_culprit + n_nearby + n_early)

    rows = []

    def _base_env(n: int) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
        sea_k = rng.choice([1, 2, 3, 4, 5, 6], size=n, p=[0.25, 0.32, 0.15, 0.10, 0.12, 0.06])
        age_hrs = rng.uniform(1.0, 24.0, size=n)
        thickness = _simulate_oil_thickness(sea_k, age_hrs, rng)
        return sea_k, age_hrs, thickness

    # 1) True Culprits (label = 1)
    sea_k, age_hrs, thickness = _base_env(n_culprit)
    # Higher sea states introduce slightly wider Mahalanobis scatter, still mostly <= 2.4477
    sigma_k = 0.35 + 0.10 * sea_k
    min_maha = np.clip(rng.normal(1.05, sigma_k, n_culprit), 0.05, 2.85)
    maha_t0 = np.clip(min_maha + rng.uniform(0.0, 0.45, n_culprit), 0.08, 3.1)
    t_offset = rng.normal(0.0, 0.75, n_culprit)
    # Culprit often sailed 5-120 km away by detection time (or stayed within 1-15 km)
    dist_slick = np.where(
        rng.random(n_culprit) < 0.78,
        rng.uniform(8.0, 120.0, n_culprit),
        rng.uniform(0.5, 8.0, n_culprit),
    )
    time_inside = np.clip(rng.gamma(2.2, 0.85, n_culprit), 0.25, 6.0)
    ais_gap = np.where(rng.random(n_culprit) < 0.55, rng.uniform(1.0, 6.5, n_culprit), rng.uniform(0.0, 0.8, n_culprit))
    speed_drop = np.clip(rng.beta(2.2, 3.8, n_culprit), 0.10, 1.0)
    heading_chg = np.clip(rng.gamma(2.5, 18.0, n_culprit), 2.0, 175.0)
    v_risk = rng.choice([1.0, 0.6, 0.4, 0.2], size=n_culprit, p=[0.62, 0.25, 0.08, 0.05])
    for i in range(n_culprit):
        rows.append((
            min_maha[i], maha_t0[i], t_offset[i], dist_slick[i], time_inside[i],
            ais_gap[i], speed_drop[i], heading_chg[i], int(sea_k[i]), thickness[i],
            age_hrs[i], v_risk[i], 1, "culprit",
        ))

    # 2) Hard Negative: Innocent Nearby Ships (label = 0)
    # Very close to CURRENT slick (0.1 - 10 km), but missed origin or arrived AFTER discharge
    sea_k, age_hrs, thickness = _base_env(n_nearby)
    dist_slick = rng.uniform(0.1, 10.0, n_nearby)
    min_maha = np.clip(rng.normal(4.6, 1.4, n_nearby), 2.2, 12.0)
    maha_t0 = np.clip(min_maha + rng.uniform(0.4, 3.0, n_nearby), 2.6, 15.0)
    t_offset = rng.uniform(1.8, np.maximum(2.5, age_hrs + 2.0), n_nearby)
    time_inside = np.where(min_maha <= THRESHOLD_95, rng.uniform(0.05, 0.4, n_nearby), 0.0)
    ais_gap = rng.exponential(0.35, n_nearby)
    speed_drop = np.clip(rng.normal(0.88, 0.12, n_nearby), 0.35, 1.15)
    heading_chg = np.clip(rng.exponential(12.0, n_nearby), 0.5, 90.0)
    v_risk = rng.choice([1.0, 0.6, 0.4, 0.2], size=n_nearby, p=[0.25, 0.40, 0.15, 0.20])
    for i in range(n_nearby):
        rows.append((
            min_maha[i], maha_t0[i], t_offset[i], dist_slick[i], time_inside[i],
            ais_gap[i], speed_drop[i], heading_chg[i], int(sea_k[i]), thickness[i],
            age_hrs[i], v_risk[i], 0, "innocent_nearby",
        ))

    # 3) Hard Negative: Early Passersby (label = 0)
    # Crossed the origin ellipse, but HOURS BEFORE the discharge occurred
    sea_k, age_hrs, thickness = _base_env(n_early)
    min_maha = np.clip(rng.normal(1.3, 0.65, n_early), 0.1, 3.2)
    t_offset = -rng.uniform(2.5, 18.0, n_early)
    maha_t0 = np.clip(min_maha + np.abs(t_offset) * rng.uniform(0.35, 0.9, n_early), 2.6, 18.0)
    dist_slick = rng.uniform(12.0, 140.0, n_early)
    time_inside = np.clip(rng.gamma(1.6, 0.6, n_early), 0.1, 3.5)
    ais_gap = rng.exponential(0.30, n_early)
    speed_drop = np.clip(rng.normal(0.92, 0.09, n_early), 0.50, 1.15)
    heading_chg = np.clip(rng.exponential(10.0, n_early), 0.5, 65.0)
    v_risk = rng.choice([1.0, 0.6, 0.4, 0.2], size=n_early, p=[0.30, 0.45, 0.10, 0.15])
    for i in range(n_early):
        rows.append((
            min_maha[i], maha_t0[i], t_offset[i], dist_slick[i], time_inside[i],
            ais_gap[i], speed_drop[i], heading_chg[i], int(sea_k[i]), thickness[i],
            age_hrs[i], v_risk[i], 0, "early_passerby",
        ))

    # 4) Routine Corridor Traffic (label = 0) — includes benign AIS dropouts far away
    sea_k, age_hrs, thickness = _base_env(n_routine)
    min_maha = rng.uniform(3.2, 22.0, n_routine)
    maha_t0 = np.clip(min_maha + rng.uniform(0.2, 4.0, n_routine), 3.5, 25.0)
    t_offset = rng.uniform(-16.0, 16.0, n_routine)
    dist_slick = rng.uniform(12.0, 150.0, n_routine)
    time_inside = np.zeros(n_routine)
    ais_gap = np.where(rng.random(n_routine) < 0.20, rng.uniform(1.0, 8.0, n_routine), rng.uniform(0.0, 0.6, n_routine))
    speed_drop = np.clip(rng.normal(0.93, 0.08, n_routine), 0.55, 1.15)
    heading_chg = np.clip(rng.exponential(8.0, n_routine), 0.5, 55.0)
    v_risk = rng.choice([1.0, 0.6, 0.4, 0.2], size=n_routine, p=[0.20, 0.45, 0.15, 0.20])
    for i in range(n_routine):
        rows.append((
            min_maha[i], maha_t0[i], t_offset[i], dist_slick[i], time_inside[i],
            ais_gap[i], speed_drop[i], heading_chg[i], int(sea_k[i]), thickness[i],
            age_hrs[i], v_risk[i], 0, "routine_traffic",
        ))

    cols = FEATURE_NAMES + ["label", "scenario_type"]
    df = pd.DataFrame(rows, columns=cols).sample(frac=1.0, random_state=seed).reset_index(drop=True)
    return df


def _detect_xgb_device() -> str:
    try:
        probe = xgb.XGBClassifier(n_estimators=2, tree_method="hist", device="cuda")
        X_p = np.random.randn(20, 4).astype(np.float32)
        y_p = np.array([0, 1] * 10)
        probe.fit(X_p, y_p)
        return "cuda"
    except Exception:
        return "cpu"


def tune_and_train(
    df: pd.DataFrame,
    n_trials: int = N_OPTUNA_TRIALS,
    cv_folds: int = CV_FOLDS,
    output_dir: str = "models",
) -> Dict:
    os.makedirs(output_dir, exist_ok=True)
    device = _detect_xgb_device()
    print(f"[AquaTrace ML] Training device: {device} | Samples: {len(df)} | Trials: {n_trials}")

    X = df[FEATURE_NAMES].to_numpy(dtype=np.float32)
    y = df["label"].to_numpy(dtype=np.int32)
    scenarios = df["scenario_type"].to_numpy()

    X_train, X_test, y_train, y_test, _, scen_test = train_test_split(
        X, y, scenarios, test_size=0.20, stratify=scenarios, random_state=SEED
    )

    neg_count = int((y_train == 0).sum())
    pos_count = int((y_train == 1).sum())
    scale_pos = neg_count / max(pos_count, 1)

    skf = StratifiedKFold(n_splits=cv_folds, shuffle=True, random_state=SEED)

    def objective(trial: optuna.Trial) -> float:
        params = {
            "n_estimators": trial.suggest_int("n_estimators", 200, 700),
            "max_depth": trial.suggest_int("max_depth", 3, 8),
            "learning_rate": trial.suggest_float("learning_rate", 0.015, 0.20, log=True),
            "subsample": trial.suggest_float("subsample", 0.65, 1.0),
            "colsample_bytree": trial.suggest_float("colsample_bytree", 0.65, 1.0),
            "min_child_weight": trial.suggest_int("min_child_weight", 1, 12),
            "gamma": trial.suggest_float("gamma", 0.0, 2.0),
            "reg_alpha": trial.suggest_float("reg_alpha", 1e-4, 5.0, log=True),
            "reg_lambda": trial.suggest_float("reg_lambda", 1e-2, 10.0, log=True),
            "scale_pos_weight": scale_pos,
            "tree_method": "hist",
            "device": device,
            "eval_metric": "aucpr",
            "random_state": SEED,
        }
        pr_scores = []
        for tr_idx, va_idx in skf.split(X_train, y_train):
            clf = xgb.XGBClassifier(**params)
            clf.fit(X_train[tr_idx], y_train[tr_idx], verbose=False)
            preds = clf.predict_proba(X_train[va_idx])[:, 1]
            pr_scores.append(average_precision_score(y_train[va_idx], preds))
        return float(np.mean(pr_scores))

    study = optuna.create_study(direction="maximize", sampler=optuna.samplers.TPESampler(seed=SEED))
    study.optimize(objective, n_trials=n_trials, show_progress_bar=False)

    best_params = dict(study.best_params)
    best_params.update({
        "scale_pos_weight": scale_pos,
        "tree_method": "hist",
        "device": device,
        "eval_metric": "aucpr",
        "random_state": SEED,
    })

    final_model = xgb.XGBClassifier(**best_params)
    final_model.fit(X_train, y_train, verbose=False)

    # Save CPU-portable model artifact
    final_model.set_params(device="cpu")
    model_path = os.path.join(output_dir, "culprit_xgb.json")
    final_model.save_model(model_path)

    # Holdout Evaluation
    y_prob = final_model.predict_proba(X_test)[:, 1]
    y_pred = (y_prob >= 0.5).astype(int)

    roc_auc = float(roc_auc_score(y_test, y_prob))
    pr_auc = float(average_precision_score(y_test, y_prob))
    f1 = float(f1_score(y_test, y_pred))
    tn, fp, fn, tp = confusion_matrix(y_test, y_pred).ravel()

    nearby_mask = scen_test == "innocent_nearby"
    nearby_fp_rate = float((y_pred[nearby_mask] == 1).mean()) if nearby_mask.any() else 0.0

    early_mask = scen_test == "early_passerby"
    early_fp_rate = float((y_pred[early_mask] == 1).mean()) if early_mask.any() else 0.0

    # TreeSHAP verification via XGBoost native pred_contribs=True
    booster = final_model.get_booster()
    dtest = xgb.DMatrix(X_test, feature_names=FEATURE_NAMES)
    shap_contribs = booster.predict(dtest, pred_contribs=True)[:, :-1]  # drop bias col

    # Pick Ship A (true culprit, high prob) & Ship B (innocent nearby, cleared)
    culprit_idxs = np.where((scen_test == "culprit") & (y_pred == 1))[0]
    nearby_idxs = np.where((scen_test == "innocent_nearby") & (y_pred == 0))[0]
    ship_a_idx = int(culprit_idxs[0]) if len(culprit_idxs) else 0
    ship_b_idx = int(nearby_idxs[0]) if len(nearby_idxs) else 1

    def _top_reasons(idx: int) -> List[Dict]:
        vals = shap_contribs[idx]
        order = np.argsort(np.abs(vals))[::-1][:4]
        return [
            {
                "feature": FEATURE_NAMES[j],
                "value": round(float(X_test[idx, j]), 3),
                "shap_contrib": round(float(vals[j]), 4),
            }
            for j in order
        ]

    ship_a_report = {"prob": round(float(y_prob[ship_a_idx]), 4), "top_shap": _top_reasons(ship_a_idx)}
    ship_b_report = {"prob": round(float(y_prob[ship_b_idx]), 4), "top_shap": _top_reasons(ship_b_idx)}

    # Plots: ROC & PR curves
    fpr, tpr, _ = roc_curve(y_test, y_prob)
    prec, rec, _ = precision_recall_curve(y_test, y_prob)
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.5), dpi=150)
    axes[0].plot(fpr, tpr, lw=2, label=f"ROC-AUC = {roc_auc:.4f}")
    axes[0].plot([0, 1], [0, 1], "k--", lw=1)
    axes[0].set_title("Holdout ROC Curve")
    axes[0].set_xlabel("False Positive Rate")
    axes[0].set_ylabel("True Positive Rate")
    axes[0].legend(loc="lower right")
    axes[0].grid(alpha=0.25)

    axes[1].plot(rec, prec, lw=2, color="tab:orange", label=f"PR-AUC = {pr_auc:.4f}")
    axes[1].set_title("Holdout Precision-Recall Curve")
    axes[1].set_xlabel("Recall")
    axes[1].set_ylabel("Precision")
    axes[1].legend(loc="lower left")
    axes[1].grid(alpha=0.25)
    plt.tight_layout()
    plt.savefig(os.path.join(output_dir, "roc_pr_curves.png"))
    plt.close(fig)

    # Plot: TreeSHAP Global Mean |SHAP| Summary
    mean_abs_shap = np.abs(shap_contribs).mean(axis=0)
    order = np.argsort(mean_abs_shap)
    fig2, ax2 = plt.subplots(figsize=(8, 5), dpi=150)
    ax2.barh([FEATURE_NAMES[i] for i in order], mean_abs_shap[order], color="#0ea5e9")
    ax2.set_title("XGBoost Native TreeSHAP Feature Importance (mean |SHAP|)")
    ax2.set_xlabel("Mean |SHAP contribution| (log-odds)")
    ax2.grid(axis="x", alpha=0.25)
    plt.tight_layout()
    plt.savefig(os.path.join(output_dir, "shap_summary.png"))
    plt.close(fig2)

    schema = {
        "model_version": "1.0.0",
        "dabrowska_95_threshold": round(THRESHOLD_95, 6),
        "features": [
            {"name": name, "description": FEATURE_DESCRIPTIONS[name]}
            for name in FEATURE_NAMES
        ],
    }
    with open(os.path.join(output_dir, "feature_schema.json"), "w") as f:
        json.dump(schema, f, indent=2)

    metrics = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "device_used": device,
        "n_samples": len(df),
        "cv_best_pr_auc": round(float(study.best_value), 5),
        "holdout": {
            "roc_auc": round(roc_auc, 5),
            "pr_auc": round(pr_auc, 5),
            "f1": round(f1, 5),
            "tp": int(tp),
            "fp": int(fp),
            "tn": int(tn),
            "fn": int(fn),
            "innocent_nearby_fp_rate": round(nearby_fp_rate, 5),
            "early_passerby_fp_rate": round(early_fp_rate, 5),
        },
        "best_params": {k: v for k, v in best_params.items() if k != "device"},
        "shap_verification": {
            "ship_a_true_culprit": ship_a_report,
            "ship_b_innocent_nearby": ship_b_report,
        },
    }
    with open(os.path.join(output_dir, "metrics.json"), "w") as f:
        json.dump(metrics, f, indent=2)

    zip_path = "aquatrace_ml_artifacts.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for fname in ["culprit_xgb.json", "feature_schema.json", "metrics.json", "roc_pr_curves.png", "shap_summary.png"]:
            zf.write(os.path.join(output_dir, fname), arcname=fname)

    print(json.dumps(metrics["holdout"], indent=2))
    print(f"Saved artifacts to {output_dir}/ and {zip_path}")
    return metrics


if __name__ == "__main__":
    df_scenarios = generate_physics_scenarios(N_SAMPLES, SEED)
    tune_and_train(df_scenarios, n_trials=N_OPTUNA_TRIALS, cv_folds=CV_FOLDS, output_dir="models")
