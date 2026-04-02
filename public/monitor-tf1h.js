// ✅ MONITOR TF=1h - MÍNIMO RECURSOS (solo monitoreo, no opera)
class MonitorTF1h {
  constructor() {
    this.ia = 0.5;
    this.adx = 0;
    this.ema20 = null;
    this.ema50 = null;
    this.atr = 0;
    this.modelo = null;
    this.velas = [];
    this.ultimaVelaTiempo = 0;
    this.estado = 'INICIALIZANDO';
  }

  // Cargar modelo TF=1h (entrenado previamente)
  async cargarModelo() {
    try {
      this.modelo = await tf.loadLayersModel('indexeddb://modelo-tf1h');
      this.estado = 'LISTO';
      console.log('✅ Monitor TF=1h: modelo cargado');
      return true;
    } catch (error) {
      console.warn('⚠️ Modelo TF=1h no encontrado. Entrena primero en admin-panel.');
      this.estado = 'SIN_MODELO';
      return false;
    }
  }

  // Calcular EMA simple (sin librerías pesadas)
  calcularEMA(velas, periodo) {
    if (velas.length < periodo) return null;
    let ema = velas.slice(0, periodo).reduce((sum, v) => sum + v.close, 0) / periodo;
    const k = 2 / (periodo + 1);
    for (let i = periodo; i < velas.length; i++) {
      ema = (velas[i].close * k) + (ema * (1 - k));
    }
    return ema;
  }

  // Calcular ATR simple (14 períodos)
  calcularATR(velas) {
    if (velas.length < 15) return 0.5; // valor por defecto
    let trSum = 0;
    for (let i = velas.length - 14; i < velas.length; i++) {
      const vela = velas[i];
      const prevClose = velas[i - 1]?.close || vela.close;
      const tr = Math.max(
        vela.high - vela.low,
        Math.abs(vela.high - prevClose),
        Math.abs(vela.low - prevClose)
      );
      trSum += tr;
    }
    return trSum / 14;
  }

  // Calcular ADX simple (aproximado, sin DI+/DI- completos)
  calcularADX(velas) {
    if (velas.length < 15) return 0;
    // Aproximación rápida: basada en rango promedio vs cierre
    let sumTR = 0, sumDM = 0;
    for (let i = velas.length - 14; i < velas.length; i++) {
      const vela = velas[i];
      const prev = velas[i - 1];
      if (!prev) continue;
      
      const tr = Math.max(vela.high - vela.low, Math.abs(vela.high - prev.close), Math.abs(vela.low - prev.close));
      sumTR += tr;
      
      const dmUp = vela.high - prev.high;
      const dmDown = prev.low - vela.low;
      if (dmUp > dmDown && dmUp > 0) sumDM += dmUp;
    }
    
    const avgTR = sumTR / 14;
    const avgDM = sumDM / 14;
    const di = (avgDM / avgTR) * 100;
    return Math.min(100, Math.max(0, di * 0.6)); // factor de ajuste para aproximar ADX
  }

  // Calcular features para TF=1h (mínimo necesario)
  calcularFeatures(velas) {
    const ultimosPrecios = velas.slice(-11).map(v => v.close);
    const ultimosVolumenes = velas.slice(-11).map(v => v.volume);
    const rsiActual = this.calcularRSI(velas.slice(-15));
    const emaActual = this.calcularEMA(velas.slice(-20), 20);
    const macdActual = this.calcularMACD(velas.slice(-26));
    const signalActual = this.calcularSignal(velas.slice(-26));
    const bb = this.calcularBandasBollinger(velas.slice(-20));
    const posicionBB = bb ? (ultimosPrecios[10] - bb.media) / (bb.superior - bb.inferior) : 0;
    const anchoBB = bb ? (bb.superior - bb.inferior) / bb.media : 0.02;
    const atrActual = this.atr;
    const obvActual = this.calcularOBV(velas.slice(-55));
    const precioActual = ultimosPrecios[10];
    const openInterest = 1.0; // placeholder (no usado en predicción TF=1h)

    // === Sigmoides suaves (igual que tu sistema actual) ===
    const distanciaEMA = (precioActual - emaActual) / precioActual;
    const precioSobreEMA = 1 / (1 + Math.exp(-60 * distanciaEMA)); // k=60 para TF=1h

    const distanciaSobrecompra = (rsiActual - 70) / 30;
    const rsiSobreComprado = 1 / (1 + Math.exp(-4 * distanciaSobrecompra));

    const distanciaSobrevenda = (30 - rsiActual) / 30;
    const rsiSobrevendido = 1 / (1 + Math.exp(-4 * distanciaSobrevenda));

    // Normalizaciones
    const cambios = [];
    for (let i = 1; i < ultimosPrecios.length; i++) {
      cambios.push((ultimosPrecios[i] - ultimosPrecios[i-1]) / ultimosPrecios[i-1]);
    }
    while (cambios.length < 10) cambios.unshift(0);

    const volumenPromedio = ultimosVolumenes.slice(-10).reduce((a, b) => a + b, 0) / 10 / 1e6;
    const rsiNorm = rsiActual / 100;
    const macdNorm = macdActual / 1000;
    const signalNorm = (signalActual || 0) / 1000;
    const histogramaNorm = (macdActual - signalActual) / 1000;
    const anchoBBRel = anchoBB / 1.0;
    const atrRel = atrActual / precioActual;

    return [
      ...cambios,
      volumenPromedio,
      rsiNorm,
      precioSobreEMA,
      rsiSobreComprado,
      rsiSobrevendido,
      macdNorm,
      signalNorm,
      histogramaNorm,
      posicionBB,
      anchoBBRel,
      atrRel,
      obvActual / 2000000, // divisor TF=1h
      openInterest / 15000000
    ];
  }

  // Helpers mínimos (RSI, MACD, BB, OBV simplificados)
  calcularRSI(velas) {
    if (velas.length < 15) return 50;
    let ganancias = 0, perdidas = 0, count = 0;
    for (let i = velas.length - 14; i < velas.length; i++) {
      const cambio = velas[i].close - (velas[i-1]?.close || velas[i].close);
      if (cambio > 0) ganancias += cambio;
      else perdidas -= cambio;
      count++;
    }
    if (count === 0 || perdidas === 0) return 50;
    const rs = (ganancias / count) / (perdidas / count);
    return 100 - (100 / (1 + rs));
  }

  calcularMACD(velas) {
    if (velas.length < 26) return 0;
    const ema12 = this.calcularEMA(velas.slice(-12), 12);
    const ema26 = this.calcularEMA(velas.slice(-26), 26);
    return ema12 - ema26;
  }

  calcularSignal(velas) {
    if (velas.length < 26) return 0;
    const macds = [];
    for (let i = 9; i <= velas.length; i++) {
      const slice = velas.slice(i - 9, i);
      if (slice.length >= 9) {
        const ema12 = this.calcularEMA(slice.slice(-12), 12);
        const ema26 = this.calcularEMA(slice.slice(-26), 26);
        macds.push(ema12 - ema26);
      }
    }
    return macds.length >= 9 ? this.calcularEMA(macds.map((v,i) => ({close:v})), 9) : 0;
  }

  calcularBandasBollinger(velas) {
    if (velas.length < 20) return null;
    const closes = velas.map(v => v.close);
    const media = closes.reduce((a,b) => a+b, 0) / closes.length;
    const std = Math.sqrt(closes.reduce((sum, c) => sum + Math.pow(c - media, 2), 0) / closes.length);
    return { media, superior: media + (std * 2), inferior: media - (std * 2) };
  }

  calcularOBV(velas) {
    let obv = 0;
    for (let i = 1; i < velas.length; i++) {
      const prev = velas[i-1].close;
      const curr = velas[i].close;
      obv += curr > prev ? velas[i].volume : (curr < prev ? -velas[i].volume : 0);
    }
    return obv;
  }

  // Actualizar con nueva vela TF=1h
  async actualizarConVela(vela) {
    if (vela.openTime <= this.ultimaVelaTiempo) return; // evitar duplicados
    
    this.velas.push(vela);
    if (this.velas.length > 60) this.velas.shift();
    
    this.ultimaVelaTiempo = vela.openTime;
    this.ema20 = this.calcularEMA(this.velas.slice(-20), 20);
    this.ema50 = this.calcularEMA(this.velas.slice(-50), 50);
    this.atr = this.calcularATR(this.velas);
    this.adx = this.calcularADX(this.velas.slice(-15));
    
    // Predecir IA si hay suficientes velas y modelo cargado
    if (this.velas.length >= 55 && this.modelo) {
      try {
        const features = this.calcularFeatures(this.velas);
        const tensor = tf.tensor2d([features]);
        const pred = this.modelo.predict(tensor);
        this.ia = (await pred.data())[0];
        tensor.dispose(); pred.dispose();
        this.estado = 'ACTIVO';
      } catch (e) {
        console.warn('⚠️ Error prediciendo TF=1h:', e.message);
      }
    }
  }

  // Obtener estado actual para UI
  getEstado() {
    return {
      ia: this.ia,
      adx: this.adx,
      ema20: this.ema20,
      ema50: this.ema50,
      atr: this.atr,
      estado: this.estado,
      tendencia: this.ia > 0.65 ? 'ALCISTA' : (this.ia < 0.35 ? 'BAJISTA' : 'NEUTRAL'),
      alineadoCon: (direccion30m) => {
        if (this.adx < 20) return { permitido: true, razon: 'LATERAL (ADX<20)' };
        if (direccion30m === 'LONG' && this.ia >= 0.55) return { permitido: true, razon: 'ALINEADO ALCISTA' };
        if (direccion30m === 'SHORT' && this.ia <= 0.45) return { permitido: true, razon: 'ALINEADO BAJISTA' };
        return { 
          permitido: false, 
          razon: `CONTRARIO: TF=1h ${this.ia > 0.5 ? 'alcista' : 'bajista'} vs TF=30m ${direccion30m}` 
        };
      }
    };
  }
}

// ✅ Instancia global (accesible desde tu sistema TF=30m)
window.monitorTF1h = new MonitorTF1h();