"""
aquatrace_drift
~~~~~~~~~~~~~~~
Stochastic oil slick drift, hindcast, and dispersion forecasting package
implementing Dąbrowska (2024, Water 16, 1088) with dynamic Open-Meteo
hydro-meteorological calibration.
"""

from .weather_client import (
    P_REF,
    M_REF_HOURS,
    classify_sea_state,
    calibrate_semi_markov,
    compute_surface_drift_vector,
    fetch_weather_and_calibrate,
)
from .model import (
    generate_state_sequence,
    oil_thickness_mm,
    estimate_spill_age,
    run_hindcast,
    run_forecast,
    mahalanobis_distance,
    write_drift_output,
)

__all__ = [
    "P_REF",
    "M_REF_HOURS",
    "classify_sea_state",
    "calibrate_semi_markov",
    "compute_surface_drift_vector",
    "fetch_weather_and_calibrate",
    "generate_state_sequence",
    "oil_thickness_mm",
    "estimate_spill_age",
    "run_hindcast",
    "run_forecast",
    "mahalanobis_distance",
    "write_drift_output",
]
