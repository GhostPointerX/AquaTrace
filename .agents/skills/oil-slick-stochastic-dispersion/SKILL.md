---
name: oil-slick-stochastic-dispersion
description: >-
  Stochastic modelling and short-term forecasting of oil slick horizontal movement,
  elliptical dispersion domains, and time-varying oil layer thickness across changing
  hydro-meteorological states. Use when implementing or analysing oil slick trajectory
  and spread prediction models.
---

# Oil Slick Stochastic Movement & Dispersion Modelling

Reference methodology based on Dąbrowska (2024), *Water* 2024, 16, 1088.

## Core Concepts

Models the horizontal movement and surface dispersion of an oil slick as a sequence of **elliptical probability domains** that expand and thin over time under changing hydro-meteorological states $k \in \{1, \dots, m\}$.

### 1. Time-Varying Oil Layer Thickness
Oil thickness $\tau$ is modelled explicitly as a function of time and hydro-meteorological state:
$$\tau = \tau^k(t), \quad t \in [0, T]$$
- Initial slick thickness (~1–10 mm) rapidly thins toward ~0.1–0.3 mm (crude) and eventually rainbow sheen / sheen ($< 3 \times 10^{-3}$ mm).
- Below ~0.1 mm, slicks break into discrete patches/windrows and disperse faster under wind/wave turbulence.

### 2. Slick Central Point & Radius
For a slick domain $D^k(t, \tau^k(t))$ with most distant boundary points $P_1(x_1, y_1)$ and $P_2(x_2, y_2)$:
- **Central point**: $C(x^k, y^k) = \left(\frac{|x_1 + x_2|}{2}, \frac{|y_1 + y_2|}{2}\right)$
- **Covering circle radius**: $r^k(t, \tau^k(t)) = \frac{1}{2}\sqrt{(x_1 - x_2)^2 + (y_1 - y_2)^2}$
- Initial release condition at $t = 0$: $(X^k(0,0), Y^k(0,0)) = (0, 0)$.

### 3. Core Bivariate Normal & Elliptical Domain Equations (Eqs. 23, 28–31)
Do **not** hardcode Baltic Sea coordinates or weather in production code; rotate local drift into geographic `(lat, lon)` using live/historical Open-Meteo wind/current data and keep the paper's reference constants for fallback/unit-test benchmarks.

- **Time grid**: Time step $\Delta t = 1\text{ h}$, horizon $t \in (0, T]$ (default $T = 48\text{ h}$).
- **Drift trend $K^{k_i}$ (Eq. 23 & Section 4.4)**:
  $$m_X^{k_i}(t) = t, \qquad m_Y^{k_i}(t) = t \cdot \tau^{k_i}(t)$$
  Rotated into geographic `(lat, lon)` using the live Open-Meteo wind/current drift vector.
- **Oil layer thinning $\tau^k(t) \in (0, 1]$**: Starts at $\tau(1\text{ h}) = 1.0\text{ mm}$ and decays monotonically toward $\sim 0.2\text{ mm}$ by $t = 9\text{ h}$ (accelerated in higher sea states $k$).
- **Reference time-dependent dispersion parameters (Section 4.4)**:
  - $\sigma_X^{k_i}(t) = \sigma_Y^{k_i}(t) = 0.2t + 0.1$
  - $\rho_{XY}^{k_i}(t) = 0.8$
  - Slick radius: $r^{k_i}(t) = 0.5t + 0.5$
- **Expanded standard deviations including slick radius (Eqs. 30–31)**:
  $$\bar{\sigma}_X^k(t) = \sigma_X^k(t) + r^k(t), \qquad \bar{\sigma}_Y^k(t) = \sigma_Y^k(t) + r^k(t)$$
- **Confidence-level elliptical oil slick domain $\bar{D}^k(t, \tau^k(t))$** for probability $p$ (default $p = 0.95$, $c^2 = -2\ln(1 - p)$) (Eqs. 28–29):
  $$\xi_3(t, k) = \frac{1}{1 - (\rho_{XY}^k)^2} \left[ \frac{(x - m_X^k)^2}{(\bar{\sigma}_X^k)^2} - 2\rho_{XY}^k \frac{(x - m_X^k)(y - m_Y^k)}{\bar{\sigma}_X^k \bar{\sigma}_Y^k} + \frac{(y - m_Y^k)^2}{(\bar{\sigma}_Y^k)^2} \right] \le c^2$$

## Forecasting Procedure (Short-Term, e.g., 48h)
1. **Inputs**: Time step $\Delta t$ (e.g., 1 h), horizon $T$ (e.g., 48 h), mean sojourn matrix $M_{k_j k_{j+1}}$, drift trend $K^k$, radius $r^k(t)$, and $(m_X^k, m_Y^k, \sigma_X^k, \sigma_Y^k, \rho_{XY}^k)$.
2. **Iterate Across States**: For each successive state $k_i$ ($i = 1, \dots, n+1$), determine step boundary $s_i$ from cumulative mean sojourn times $\sum_{j=1}^i M_{k_j k_{j+1}} \in ((s_i - 1)\Delta t, s_i \Delta t]$.
3. **Accumulate Trajectory & Spread**:
   - Shift means cumulatively from the previous state's endpoint $s_{i-1}\Delta t$.
   - Accumulate radii $\sum_{j=1}^i r^{k_j}$ into $\bar{\sigma}_X^{k_i}$ and $\bar{\sigma}_Y^{k_i}$.
4. **Output**: Union of elliptical sub-domains $\bigcup_{i, a_i} \bar{D}^{k_i}((s_{i-1} + a_i)\Delta t, \tau^{k_i}(t))$ representing the forecasted oil-spill trajectory and hazard zone.

## AquaTrace Operational Extensions
- **Spill Age Estimation**: Invert the slick spread/radius curve using the SAR-measured slick area $A_{\text{obs}}$ (equivalent radius $R_{\text{obs}} = \sqrt{A_{\text{obs}} / \pi}$) and live sea state $k$ to output an estimated spill age window $\hat{t}_{\text{age}} \pm \Delta t$.
- **Dual Mode Output**:
  1. **Backward Hindcast**: Invert the drift vector by $\hat{t}_{\text{age}}$ using historical hourly Open-Meteo wind/current data to output the **origin probability ellipse** $(\mu_t, \Sigma_t)$ and Mahalanobis scorer $\sqrt{\xi_3(t, k)}$ into `outputs/drift_output.json`.
  2. **Forward Forecast**: Step forward $+48\text{ h}$ and export each hourly $p = 0.95$ ellipse as a GeoJSON `FeatureCollection` for Leaflet.
