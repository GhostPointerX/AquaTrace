---
name: semi-markov-hydrometeo
description: >-
  Semi-Markov stochastic modelling of evolving hydro-meteorological conditions
  (wind speed, wave height, currents) for maritime oil-spill forecasting.
  Use when constructing hydro-meteorological state spaces, transition matrices,
  conditional sojourn time distributions, or Monte Carlo weather state sequences.
---

# Semi-Markov Hydro-Meteorological Modelling

Reference methodology based on Dąbrowska (2024), *Numerical Modelling and Prediction of Oil Slick Dispersion and Horizontal Movement at Bornholm Basin in Baltic Sea* (*Water* 2024, 16, 1088).

## Core Concepts

Unlike standard Markov chains (which force exponential sojourn times), a **semi-Markov process** $A(t)$ allows the duration spent in each hydro-meteorological state (sojourn time) to follow any empirical or statistical distribution.

### 1. State Space Definition
Define discrete hydro-meteorological states $A(t) \in \mathbb{A} = \{1, 2, \dots, m\}$ by partitioning environmental variables (e.g., wind speed $\times$ wave height):
- Example ($m = 6$):
  - Wind speed: `0–17 m/s` vs `17–33 m/s`
  - Wave height: `0–2 m`, `2–5 m`, `5–14 m`
  - Yields states $k \in \{1, 2, 3, 4, 5, 6\}$.

### 2. Required Model Parameters
1. **Initial state probability vector**:
   $$[p(0)] = [p_1(0), p_2(0), \dots, p_m(0)]$$
2. **State transition probability matrix** ($p_{ii} = 0$ on diagonal):
   $$\mathbf{p}_{ij} = [p_{ij}]_{m \times m}, \quad i \neq j$$
3. **Conditional sojourn time distribution matrix**:
   $$W_{ij}(t) = P(\theta_{ij} \le t), \quad t \in [0, \infty)$$
   where $\theta_{ij}$ is the random time spent in state $i$ given the next state is $j$.

### 3. Derived Characteristics
- **Mean conditional sojourn times** $M_{ij}$:
  $$M_{ij} = \int_0^\infty t \, dW_{ij}(t)$$
- **Standard deviations** $D_{ij}$:
  $$D_{ij} = \sqrt{\int_0^\infty t^2 \, dW_{ij}(t) - (M_{ij})^2}$$

## Implementation Procedure
1. **Ingest & Clean**: Load historical hydro-meteorological time-series (wind speed, wave height, currents). Apply statistical imputation for missing records and uniformity testing across nearby measurement points.
2. **Discretize**: Map each timestamped observation to a discrete state $k \in \{1, \dots, m\}$.
3. **Estimate Parameters**: Compute empirical $[p(0)]$, transition frequencies $p_{ij}$, and fit/verify $W_{ij}(t)$ to obtain $M_{ij}$ and $D_{ij}$.
4. **Simulate Sequence**: Generate successive state sequences $k_1, k_2, \dots, k_{n+1}$ and step counts $s_i$ over time horizon $T$ (with fixed step $\Delta t$) using either mean sojourn times $M_{k_j k_{j+1}}$ or Monte Carlo sampling.

## Dynamic Zero-Hardcoding Calibration (Production Mode)
Do **not** hardcode Baltic Sea coordinates or weather in production code. Calibrate dynamically for any spill location:
- For any spill at `(lat, lon, timestamp)`, fetch the past **90–365 days** of hourly `wind_speed_10m` (m/s) and `wave_height` (m) from the **Open-Meteo Historical Weather & Marine APIs**.
- Discretize each hour into $m = 6$ states:
  - `wind < 17 m/s`: `wave < 2 m -> k=1`, `2 <= wave < 5 m -> k=2`, `wave >= 5 m -> k=3`
  - `wind >= 17 m/s`: `wave < 2 m -> k=4`, `2 <= wave < 5 m -> k=5`, `wave >= 5 m -> k=6`
- Compute empirical transition probabilities $p_{ij} = N_{ij} / \sum_{l \neq i} N_{il}$ ($p_{ii} = 0$) and mean conditional sojourn times $M_{ij} = \text{mean}(\theta_{ij})$ in hours from consecutive state runs.
- Initialize the starting state $k_1$ deterministically from the actual Open-Meteo wind speed and wave height at the spill timestamp.
- For any rare storm state (`k in {3, 4, 5, 6}`) with zero observed transitions in the local window, fall back to the Bornholm Basin reference priors below.

## Reference Priors & Unit-Test Benchmark (Figure 14 & Eq. 48)
Keep the paper's Bornholm Basin numbers strictly as **storm-state fallback priors** and **unit-test benchmarks**:

- `P_REF` (6x6 transition probability matrix, rows 1..6):
  - Row 1: `[0.00, 0.98, 0.00, 0.00, 0.02, 0.00]`
  - Row 2: `[0.70, 0.00, 0.00, 0.00, 0.30, 0.00]`
  - Row 3: `[0.00, 0.92, 0.00, 0.00, 0.08, 0.00]`
  - Row 4: `[0.00, 0.00, 0.00, 0.00, 1.00, 0.00]`
  - Row 5: `[0.00, 0.76, 0.01, 0.00, 0.00, 0.23]`
  - Row 6: `[0.00, 0.41, 0.15, 0.00, 0.44, 0.00]`

- `M_REF_HOURS` (6x6 mean conditional sojourn times in hours):
  - Row 1: `[0.00, 162.97, 0.00, 6.00, 16.24, 0.00]`
  - Row 2: `[32.39, 0.00, 0.00, 0.00, 26.96, 0.00]`
  - Row 3: `[0.00, 3.00, 0.00, 0.00, 3.00, 0.00]`
  - Row 4: `[0.00, 0.00, 0.00, 0.00, 3.00, 0.00]`
  - Row 5: `[0.00, 12.34, 6.00, 0.00, 0.00, 9.20]`
  - Row 6: `[0.00, 13.33, 14.25, 0.00, 15.28, 0.00]`

- **Unit-Test Benchmark (Figure 15)**:
  - With $\Delta t = 1\text{ h}$, $T = 48\text{ h}$, and state sequence $k_1 = 2 \to k_2 = 1 \to k_3 = 2$:
    - **Interval 1**: $M_{21} = 32.39 \implies s_1 = 33$ ($t = 1 \dots 33$, 33 domains).
    - **Interval 2**: $M_{21} + M_{12} = 195.36 > 48 \implies s_2 = 48$ ($t = 34 \dots 48$, 15 domains).


