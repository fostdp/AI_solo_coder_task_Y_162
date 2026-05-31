class NanofluidModel {
  constructor() {
    this.k_B = 1.380649e-23;
    this.h = 6.62607015e-34;
    this.N_A = 6.02214076e23;
    this.R = 8.314;
  }

  static get baseFluids() {
    return {
      water: { k: 0.613, mu: 0.890e-3, rho: 997.0, cp: 4181.3, nu: 0.893e-6, name: '水' },
      ethylene_glycol: { k: 0.256, mu: 16.1e-3, rho: 1110.0, cp: 2386.0, nu: 14.5e-6, name: '乙二醇' },
      engine_oil: { k: 0.145, mu: 79.4e-3, rho: 876.0, cp: 1900.0, nu: 90.6e-6, name: '机油' }
    };
  }

  static get particleMaterials() {
    return {
      al2o3: { k: 40.0, rho: 3970.0, cp: 765.0, name: 'Al₂O₃', color: '#e74c3c', M: 0.10196 },
      cuo: { k: 20.0, rho: 6315.0, cp: 540.0, name: 'CuO', color: '#3498db', M: 0.07955 },
      tio2: { k: 8.4, rho: 4230.0, cp: 690.0, name: 'TiO₂', color: '#2ecc71', M: 0.07987 },
      cu: { k: 401.0, rho: 8960.0, cp: 385.0, name: 'Cu', color: '#f39c12', M: 0.06355 },
      ag: { k: 429.0, rho: 10500.0, cp: 235.0, name: 'Ag', color: '#bdc3c7', M: 0.10787 }
    };
  }

  static get shapeFactors() {
    return {
      sphere: { n: 3.0, aspectRatio: 1.0, sphericity: 1.0, name: '球形' },
      cylinder: { n: 3.8, aspectRatio: 4.0, sphericity: 0.8, name: '圆柱形' },
      platelet: { n: 4.5, aspectRatio: 8.0, sphericity: 0.5, name: '片状' },
      brick: { n: 3.5, aspectRatio: 1.5, sphericity: 0.9, name: '砖形' }
    };
  }

  calc(params) {
    const { concentration, shape, size, baseFluid, particleMaterial, temperature, shearRate = 100 } = params;
    
    const bf = NanofluidModel.baseFluids[baseFluid];
    const pm = NanofluidModel.particleMaterials[particleMaterial];
    const sf = NanofluidModel.shapeFactors[shape];
    
    const phi = concentration / 100;
    const T = temperature + 273.15;
    const d_p = size * 1e-9;
    const gamma_dot = shearRate;

    const thermal = this.calcThermalConductivity(phi, d_p, T, bf, pm, sf, gamma_dot);
    const rheology = this.calcRheology(phi, d_p, T, bf, pm, sf, gamma_dot);
    const aggregation = this.calcAggregationState(phi, d_p, T, bf, pm, sf, gamma_dot);
    const transport = this.calcTransportProperties(thermal, rheology, bf, T);

    return {
      thermal,
      rheology,
      aggregation,
      transport,
      meta: {
        temperature: T,
        volumeFraction: phi,
        particleSize: d_p,
        shearRate: gamma_dot
      }
    };
  }

  calcThermalConductivity(phi, d_p, T, bf, pm, sf, gamma_dot) {
    const k_bf = this.calcTemperatureDependentProperty(bf.k, 0.002, T);
    const k_p = pm.k;
    const n = sf.n;
    const sphericity = sf.sphericity;
    const aspectRatio = sf.aspectRatio;

    const k_maxwell = this.calcMaxwell(phi, k_bf, k_p, n);
    const k_bruggeman = this.calcBruggeman(phi, k_bf, k_p);
    const k_hj = this.calcHasselmanJohnson(phi, d_p, T, k_bf, k_p, sphericity);
    
    const aggregationState = this.calcAggregationState(phi, d_p, T, bf, pm, sf, gamma_dot);
    const k_percolation = this.calcPercolation(phi, k_bf, k_p, aggregationState, aspectRatio);
    const k_interfacial = this.calcInterfacialThermalResistance(phi, d_p, T, k_bf, k_p, pm);
    
    const k_brownian = this.calcBrownianThermal(phi, d_p, T, bf, pm, aggregationState);
    
    const shape_factor = 1 + (aspectRatio - 1) * 0.03;
    
    const k_static = Math.max(k_maxwell, k_hj) * shape_factor + k_percolation;
    const k_total = k_static + k_brownian + k_interfacial;
    
    const k_eff = Math.min(Math.max(k_total, k_maxwell * 0.9), k_bf * 10);

    return {
      base: k_bf,
      particle: k_p,
      maxwell: k_maxwell,
      bruggeman: k_bruggeman,
      hasselman_johnson: k_hj,
      percolation: k_percolation,
      interfacial: k_interfacial,
      brownian: k_brownian,
      static: k_static,
      total: k_eff,
      ratio: ((k_eff - k_bf) / k_bf) * 100,
      aggregation_effect: (k_percolation + k_interfacial) / k_eff
    };
  }

  calcMaxwell(phi, k_bf, k_p, n = 3) {
    const numerator = k_p + (n - 1) * k_bf - (n - 1) * phi * (k_bf - k_p);
    const denominator = k_p + (n - 1) * k_bf + phi * (k_bf - k_p);
    return k_bf * (numerator / denominator);
  }

  calcBruggeman(phi, k_bf, k_p) {
    const k_ratio = k_p / k_bf;
    const alpha = 3 * phi * (k_ratio - 1) / (k_ratio + 2);
    const k_eff = k_bf * Math.pow(1 - alpha, -1);
    return Math.min(k_eff, k_bf * 3);
  }

  calcHasselmanJohnson(phi, d_p, T, k_bf, k_p, sphericity) {
    const R_k = this.calcKapitzaResistance(d_p, T, k_bf, k_p);
    const a_k = 2 * R_k * k_bf / d_p;
    const k_ratio = k_p / k_bf;
    const psi = sphericity;
    
    const numerator = (k_ratio * (1 + 2 * a_k) + 2 * psi - 2 * phi * psi * (1 - k_ratio * (1 + 2 * a_k)));
    const denominator = (k_ratio * (1 + 2 * a_k) + 2 * psi + phi * psi * (1 - k_ratio * (1 + 2 * a_k)));
    
    return k_bf * (numerator / denominator);
  }

  calcKapitzaResistance(d_p, T, k_bf, k_p) {
    const v_s = 1500;
    const rho_p = 4000;
    const C_p = 800;
    
    const alpha = 0.1;
    const R_k = (4 * this.h) / (alpha * this.k_B * T * T) * Math.sqrt(rho_p * C_p * k_bf / d_p) * 1e-9;
    
    return Math.max(R_k, 1e-9);
  }

  calcInterfacialThermalResistance(phi, d_p, T, k_bf, k_p, pm) {
    const R_k = this.calcKapitzaResistance(d_p, T, k_bf, k_p);
    const h_c = 1 / R_k;
    const Bi = h_c * d_p / k_p;
    
    const nanolayerThickness = 2e-9;
    const k_layer = k_bf * 1.5;
    const layerEffect = 3 * phi * (k_layer - k_bf) / (k_layer + 2 * k_bf) * (nanolayerThickness / d_p);
    
    return k_bf * layerEffect * (1 - Math.exp(-Bi / 2));
  }

  calcPercolation(phi, k_bf, k_p, aggregationState, aspectRatio = 1) {
    const phi_c = aggregationState.percolationThreshold;
    const t = 2.0 + aggregationState.fractalDimension / 10;
    
    if (phi <= phi_c) return 0;
    
    const reducedPhi = (phi - phi_c) / (1 - phi_c);
    const percolationStrength = Math.pow(reducedPhi, t);
    
    const k_aggregate = this.calcAggregateThermalConductivity(k_bf, k_p, aggregationState);
    const shapeBoost = 1 + (aspectRatio - 1) * 0.15;
    const k_enhancement = (k_aggregate - k_bf) * percolationStrength * (k_p / k_bf) * 0.5 * shapeBoost;
    
    return k_enhancement;
  }

  calcAggregateThermalConductivity(k_bf, k_p, aggregationState) {
    const D_f = aggregationState.fractalDimension;
    const phi_agg = aggregationState.aggregateVolumeFraction;
    
    const k_eff_agg = k_bf * Math.pow(k_p / k_bf, phi_agg * D_f / 3);
    
    return k_eff_agg;
  }

  calcBrownianThermal(phi, d_p, T, bf, pm, aggregationState) {
    if (phi === 0) return 0;
    
    const mu_bf = bf.mu;
    const rho_bf = bf.rho;
    const cp_bf = bf.cp;
    
    const D = (this.k_B * T) / (3 * Math.PI * mu_bf * d_p);
    const velocity = Math.sqrt(2 * D / 1e-9);
    const beta = 0.001 * (1 + phi) * Math.pow(pm.k / bf.k, 0.1);
    
    const aggregationFactor = Math.sqrt(aggregationState.aggregationNumber);
    const k_brownian = 2e-3 * beta * phi * rho_bf * cp_bf * velocity * aggregationFactor;
    
    return Math.max(0, k_brownian);
  }

  calcPecletNumber(d_p, T, mu, rho_p) {
    const D = (this.k_B * T) / (3 * Math.PI * mu * d_p);
    const u = Math.sqrt(this.k_B * T / rho_p / Math.pow(d_p, 3));
    return u * d_p / D;
  }

  calcAggregationState(phi, d_p, T, bf, pm, sf, gamma_dot) {
    const Hamaker = this.calcHamakerConstant(pm, bf);
    const mu = bf.mu;
    const k_BT = this.k_B * T;
    
    const t_agg = this.calcAggregationTime(phi, d_p, mu, k_BT, Hamaker);
    const t_break = this.calcBreakageTime(gamma_dot, d_p, mu, k_BT, Hamaker);
    
    const W = this.calcStabilityRatio(d_p, T, mu, Hamaker);
    const N_agg = this.calcAggregationNumber(phi, d_p, W, gamma_dot);
    
    const D_f = this.calcFractalDimension(N_agg, sf);
    const R_g = d_p / 2 * Math.pow(N_agg, 1 / D_f);
    const phi_c = this.calcPercolationThreshold(D_f);
    const phi_agg = phi * Math.pow(N_agg, 3 / D_f - 1);
    
    const structureFactor = this.calcStructureFactor(phi, d_p, gamma_dot, mu, k_BT);
    
    return {
      aggregationTime: t_agg,
      breakageTime: t_break,
      stabilityRatio: W,
      aggregationNumber: N_agg,
      fractalDimension: D_f,
      radiusOfGyration: R_g,
      percolationThreshold: phi_c,
      aggregateVolumeFraction: phi_agg,
      structureFactor: structureFactor,
      isAggregating: t_agg < t_break,
      shearDeaggregationFactor: Math.max(0.1, 1 - gamma_dot * d_p / 10)
    };
  }

  calcHamakerConstant(pm, bf) {
    const A_p = 15e-20;
    const A_f = 5e-20;
    return Math.pow(Math.sqrt(A_p) - Math.sqrt(A_f), 2);
  }

  calcAggregationTime(phi, d_p, mu, k_BT, A_H) {
    const W = 100;
    const t_diffusion = (3 * mu * Math.pow(d_p, 3)) / (4 * k_BT * phi);
    return t_diffusion * W;
  }

  calcBreakageTime(gamma_dot, d_p, mu, k_BT, A_H) {
    if (gamma_dot === 0) return Infinity;
    
    const shearForce = 6 * Math.PI * mu * Math.pow(d_p / 2, 3) * gamma_dot;
    const vanDerWaalsForce = A_H * d_p / (24 * Math.pow(d_p / 10, 2));
    
    const breakageProbability = Math.exp(-vanDerWaalsForce / shearForce);
    return 1 / (gamma_dot * breakageProbability);
  }

  calcStabilityRatio(d_p, T, mu, A_H) {
    const a = d_p / 2;
    const V_max = A_H * a / (12 * 0.4e-9);
    return 0.5 * Math.exp(V_max / (this.k_B * T));
  }

  calcAggregationNumber(phi, d_p, W, gamma_dot) {
    const phi_pct = phi * 100;
    
    const N_max = 1 + Math.pow(phi_pct / 2, 1.3);
    const shearFactor = Math.exp(-gamma_dot * 1e-3);
    const growthRate = 1 - Math.exp(-phi_pct * 0.3);
    
    return 1 + (N_max - 1) * growthRate * shearFactor;
  }

  calcFractalDimension(N_agg, sf) {
    const aspectRatio = sf.aspectRatio;
    const D_f_min = 1.75;
    const D_f_max = 2.35;
    
    const growth = 1 - Math.exp(-(N_agg - 1) / 5);
    const D_f = D_f_min + (D_f_max - D_f_min) * growth;
    
    return D_f * (1 + (aspectRatio - 1) * 0.05);
  }

  calcPercolationThreshold(D_f) {
    return 0.20 * Math.pow(D_f / 1.8, -1.5);
  }

  calcStructureFactor(phi, d_p, gamma_dot, mu, k_BT) {
    const Pe = gamma_dot * d_p * d_p * mu / k_BT;
    const g_0 = 1 / (1 - phi);
    const g_shear = g_0 * (1 - 0.5 * phi * Math.tanh(Pe / 10));
    
    return g_shear;
  }

  calcRheology(phi, d_p, T, bf, pm, sf, gamma_dot) {
    const mu_bf = this.calcTemperatureDependentViscosity(bf.mu, T);
    const aggregation = this.calcAggregationState(phi, d_p, T, bf, pm, sf, gamma_dot);
    
    const mu_einstein = this.calcEinsteinViscosity(phi, sf);
    const mu_krieger = this.calcKriegerDougherty(phi, sf, aggregation);
    const mu_mooney = this.calcMooneyViscosity(phi, sf);
    const mu_pal = this.calcPalRhodes(phi, d_p, aggregation);
    
    const mu_cross = this.calcCrossModel(mu_krieger, aggregation, gamma_dot);
    const mu_carreau = this.calcCarreauYasuda(mu_krieger, gamma_dot, aggregation);
    
    const [mu_0, mu_inf] = this.calcLimitingViscosities(phi, sf, aggregation);
    const yieldStress = this.calcYieldStress(phi, d_p, T, mu_bf, aggregation);
    
    const mu_actual = gamma_dot > 0 ? mu_carreau : mu_0;

    return {
      base: mu_bf * 1e3,
      einstein: mu_einstein * mu_bf * 1e3,
      krieger: mu_krieger * mu_bf * 1e3,
      mooney: mu_mooney * mu_bf * 1e3,
      pal_rhodes: mu_pal * mu_bf * 1e3,
      cross: mu_cross * mu_bf * 1e3,
      carreau_yasuda: mu_carreau * mu_bf * 1e3,
      zero_shear: mu_0 * mu_bf * 1e3,
      infinite_shear: mu_inf * mu_bf * 1e3,
      total: mu_actual * mu_bf * 1e3,
      ratio: ((mu_actual - 1) * 100),
      yieldStress: yieldStress,
      powerLawIndex: this.calcPowerLawIndex(phi, gamma_dot, aggregation),
      consistencyIndex: this.calcConsistencyIndex(phi, mu_bf, aggregation)
    };
  }

  calcEinsteinViscosity(phi, sf) {
    const aspectRatio = sf.aspectRatio;
    const shapeCorrection = 1 + 0.5 * (aspectRatio - 1);
    return 1 + 2.5 * phi * shapeCorrection;
  }

  calcKriegerDougherty(phi, sf, aggregation) {
    const phi_max = 0.605 / aggregation.structureFactor;
    const aspectRatio = sf.aspectRatio;
    const shapeCorrection = 1 + 0.5 * (aspectRatio - 1);
    const intrinsicViscosity = 2.5 * shapeCorrection;
    
    return Math.pow(1 - phi / phi_max, -intrinsicViscosity * phi_max);
  }

  calcMooneyViscosity(phi, sf) {
    const aspectRatio = sf.aspectRatio;
    const k_E = 2.5 * (1 + 0.5 * (aspectRatio - 1));
    return Math.exp(k_E * phi / (1 - phi / 0.74));
  }

  calcPalRhodes(phi, d_p, aggregation) {
    const N_agg = aggregation.aggregationNumber;
    const D_f = aggregation.fractalDimension;
    const phi_eff = phi * Math.pow(N_agg, 3 / D_f - 1);
    
    return Math.pow(1 - phi_eff / 0.605, -2.5 * 0.605);
  }

  calcCrossModel(mu_krieger, aggregation, gamma_dot) {
    const lambda = 1e-2;
    const n = 0.75;
    
    const mu_0 = mu_krieger;
    const mu_inf = 1 + 2.5 * aggregation.aggregateVolumeFraction / 1;
    
    return mu_inf + (mu_0 - mu_inf) / (1 + Math.pow(lambda * gamma_dot, 1 - n));
  }

  calcCarreauYasuda(mu_krieger, gamma_dot, aggregation) {
    const lambda = 0.01;
    const n = 0.7;
    const a = 0.5;
    
    const mu_0 = mu_krieger;
    const mu_inf = 1 + 2.5 * 0.05;
    
    const shear_term = Math.pow(1 + Math.pow(lambda * gamma_dot, a), (n - 1) / a);
    const mu_eff = mu_inf + (mu_0 - mu_inf) * shear_term;
    
    return Math.max(mu_eff, Math.min(mu_0, mu_inf * 1.01));
  }

  calcLimitingViscosities(phi, sf, aggregation) {
    const phi_max = 0.605;
    const aspectRatio = sf.aspectRatio;
    const intrinsicViscosity = 2.5 * (1 + 0.5 * (aspectRatio - 1));
    
    const N_agg = aggregation.aggregationNumber;
    const mu_0 = Math.pow(1 - phi / phi_max, -intrinsicViscosity * phi_max * (1 + (N_agg - 1) * 0.2));
    const mu_inf = 1 + intrinsicViscosity * phi;
    
    return [mu_0, mu_inf];
  }

  calcYieldStress(phi, d_p, T, mu_bf, aggregation) {
    const phi_c = 0.05;
    if (phi <= phi_c) return 0;
    
    const a = d_p / 2;
    const G_inf = this.k_B * T / Math.pow(a, 3) * phi * 100;
    const yieldStress = G_inf * Math.pow((phi - phi_c) / (1 - phi_c), 2.5) * aggregation.aggregationNumber;
    
    return yieldStress;
  }

  calcPowerLawIndex(phi, gamma_dot, aggregation) {
    const n_0 = 1.0;
    const n_inf = 0.6;
    const phi_c = 0.03;
    
    if (phi <= phi_c) return n_0;
    
    const gamma_c = 10;
    const shearFactor = 1 / (1 + Math.exp(-(gamma_dot - gamma_c) / 10));
    return n_0 - (n_0 - n_inf) * Math.tanh((phi - phi_c) * 15) * shearFactor;
  }

  calcConsistencyIndex(phi, mu_bf, aggregation) {
    return mu_bf * Math.pow(1 + 2.5 * phi, 3) * Math.sqrt(aggregation.aggregationNumber);
  }

  calcTemperatureDependentProperty(prop, coeff, T) {
    const T_ref = 298.15;
    return prop * (1 - coeff * (T - T_ref));
  }

  calcTemperatureDependentViscosity(mu_0, T) {
    const E_a = 15e3;
    const T_0 = 273.15;
    return mu_0 * Math.exp(E_a / this.R * (1 / T - 1 / T_0));
  }

  calcTransportProperties(thermal, rheology, bf, T) {
    const rho_bf = bf.rho;
    const cp_bf = bf.cp;
    
    const alpha = thermal.total / (rho_bf * cp_bf);
    const nu = rheology.total * 1e-3 / rho_bf;
    const Pr = cp_bf * rheology.total * 1e-3 / thermal.total;
    const Re = 100;
    const Nu = 0.023 * Math.pow(Re, 0.8) * Math.pow(Pr, 0.4);
    const h = Nu * thermal.total / 0.05;
    const Pe = alpha > 0 ? Re * Pr : 0;
    
    return {
      thermalDiffusivity: alpha,
      kinematicViscosity: nu,
      prandtl: Pr,
      reynolds: Re,
      nusselt: Nu,
      heatTransferCoeff: h,
      peclet: Pe
    };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = NanofluidModel;
}
