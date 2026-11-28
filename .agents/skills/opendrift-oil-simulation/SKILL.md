---
name: opendrift-oil-simulation
description: >-
  OpenDrift / OpenOil Python framework workflow for Lagrangian particle-tracking
  simulations of oil spills, ocean drift, and trajectory forecasting/backtracking.
  Use when setting up OpenDrift readers, seeding oil droplets, running forward
  or backward drift simulations, or exporting drift trajectories for AquaTrace.
---

# OpenDrift / OpenOil Simulation Workflow

OpenDrift is an open-source Python framework for simulating the transport and fate of objects and substances (such as oil slicks) in the ocean and atmosphere.

## Core Architecture (4 Building Blocks)
1. **Reader**: Supplies environmental forcing data (ocean currents, wind speed/direction, waves, water temperature) from local NetCDF/GRIB files or online THREDDS/OPeNDAP services.
2. **Particles / Elements**: Simulated oil droplets or drifting objects with position (`lon`, `lat`, `z`) and physical properties (mass, density, viscosity, droplet size).
3. **Model**: Physical/chemical rules governing advection, dispersion, and weathering:
   - `OpenOil`: Oil-spill transport + weathering (evaporation, emulsification, dispersion, ADIOS oil database).
   - `OceanDrift`: General passive drifting particles.
   - `Leeway`: Floating objects affected by wind and currents.
4. **Writer**: Exports simulation output (typically NetCDF) for plotting, animations, or downstream JSON extraction.

## Standard 5-Step Simulation Pattern

```python
from datetime import datetime, timedelta
from opendrift.models.openoil import OpenOil  # or OceanDrift

# 1. Initialize model
o = OpenOil(loglevel=20)

# 2. Attach environmental data readers
o.add_readers_from_list([
    'https://thredds.met.no/thredds/dodsC/fou-hi/norkystv3_800m_m00_be'
])

# 3. Seed oil particles at spill location
o.seed_elements(
    lon=42.1287,
    lat=14.3389,
    time=datetime(2024, 3, 15, 4, 32),
    number=5000,
    radius=1000,  # meters
)

# 4. Run simulation (use negative time_step for backtracking to spill origin)
o.run(duration=timedelta(hours=24), time_step=timedelta(minutes=30))

# 5. Export / visualize results
o.animation(filename='oil_drift.mp4')
```

## Integration with AquaTrace
- **Backtracking (`time_step < 0`)**: Seed particles at a Sentinel-1 SAR detected oil slick and run backward in time to estimate the probable discharge location, discharge timestamp, and `backtrack.path` (`[{lat, lon}, ...]`).
- **Output Contract**: Export results to `drift_output.json` with keys `ais_search_window` (`center_lat`, `center_lon`, `radius_km`, `time_start`, `time_end`) and `backtrack` (`path`, `probable_discharge_time`) for consumption by `aquatrace_ais/src/attribution.py`.

## Environment Setup
Recommended via Conda/Mamba:
```bash
mamba create -n opendrift python=3 opendrift
conda activate opendrift
```
Or from source (`https://github.com/OpenDrift/opendrift`):
```bash
git clone https://github.com/OpenDrift/opendrift.git
cd opendrift
mamba env create -f environment.yml
conda activate opendrift
pip install --no-deps -e .
```
