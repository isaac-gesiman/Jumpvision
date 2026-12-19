import type {
  BodyFeatures,
  CalibrationBaseline,
  CalibrationState,
} from '../types';
import { clamp, mean, standardDeviation } from '../utils/math';

const REQUIRED_STABLE_MS = 1100;
const MIN_SAMPLES = 8;

export class CalibrationController {
  private samples: BodyFeatures[] = [];
  private validSince: number | null = null;
  private state: CalibrationState = emptyCalibrationState();
  private lastIssues: string[] = [];

  reset(): void {
    this.samples = [];
    this.validSince = null;
    this.state = emptyCalibrationState();
    this.lastIssues = [];
  }

  getState(): CalibrationState {
    return this.state;
  }

  add(body: BodyFeatures | null, now: number): CalibrationState {
    const issues: string[] = [];

    if (!body) {
      this.resetSamples();
      this.state = {
        ...emptyCalibrationState(),
        issues: ['Aguardando detecção do corpo'],
        framing: 'partial',
      };
      return this.state;
    }

    if (body.framing === 'partial') {
      issues.push('Enquadre cabeça, tronco e pés');
    } else if (body.framing === 'too-close') {
      issues.push('Afaste-se um pouco da câmera');
    } else if (body.framing === 'too-far') {
      issues.push('Aproxime-se da câmera');
    }

    if (body.brightness > 0 && body.brightness < 0.16) {
      issues.push('Ambiente escuro: melhore a iluminação');
    }

    if (body.confidence < 0.58) {
      issues.push('Visibilidade baixa: ajuste a luz ou o ângulo');
    }

    const moving =
      Math.abs(body.hipVelocity) > 0.4 ||
      Math.abs(body.footVelocity) > 0.45 ||
      Math.abs(body.horizontalVelocity) > 0.8;

    if (issues.length === 0 && moving) {
      issues.push('Fique em pé, parado, por um instante');
    }

    const valid = issues.length === 0;
    if (!valid) {
      this.resetSamples();
      this.lastIssues = issues;
      this.state = {
        progress: 0,
        ready: false,
        quality: 0,
        issues,
        brightness: body.brightness,
        framing: body.framing,
        fullBodyVisible: body.fullBodyVisible,
        feetVisible: body.feetVisible,
        stable: false,
        baseline: null,
      };
      return this.state;
    }

    if (this.validSince === null) this.validSince = now;
    this.samples.push(body);
    if (this.samples.length > 120) this.samples.shift();

    const elapsed = now - this.validSince;
    const progress = clamp(elapsed / REQUIRED_STABLE_MS, 0, 1);

    const hipValues = this.samples.map((sample) => sample.hipY);
    const footValues = this.samples.map((sample) => sample.footY);
    const stable =
      elapsed >= 300 &&
      standardDeviation(hipValues) < 0.017 &&
      standardDeviation(footValues) < 0.022;

    if (!stable && elapsed > 350) {
      // Movimento durante a coleta: reinicia a janela de estabilidade.
      this.resetSamples();
      this.validSince = now;
      this.samples.push(body);
      this.lastIssues = ['Fique em pé, parado, por um instante'];
      this.state = {
        progress: 0,
        ready: false,
        quality: 0,
        issues: this.lastIssues,
        brightness: body.brightness,
        framing: body.framing,
        fullBodyVisible: body.fullBodyVisible,
        feetVisible: body.feetVisible,
        stable: false,
        baseline: null,
      };
      return this.state;
    }

    if (elapsed >= REQUIRED_STABLE_MS && this.samples.length >= MIN_SAMPLES) {
      const brightnessScore = clamp((body.brightness - 0.1) / 0.45, 0, 1);
      const quality = clamp(
        body.confidence * 0.5 +
          brightnessScore * 0.2 +
          (body.framing === 'good' ? 0.2 : 0) +
          0.1,
        0,
        1,
      );
      const baseline: CalibrationBaseline = {
        hipY: mean(hipValues),
        shoulderY: mean(this.samples.map((sample) => sample.shoulderY)),
        floorY: mean(footValues),
        bodyScale: mean(this.samples.map((sample) => sample.bodyScale)),
        kneeAngle: mean(this.samples.map((sample) => sample.kneeAngle)),
        capturedAt: now,
        quality,
      };
      this.lastIssues = [];
      this.state = {
        progress: 1,
        ready: true,
        quality,
        issues: [],
        brightness: body.brightness,
        framing: body.framing,
        fullBodyVisible: true,
        feetVisible: true,
        stable: true,
        baseline,
      };
      return this.state;
    }

    this.lastIssues = [];
    this.state = {
      progress,
      ready: false,
      quality: 0,
      issues: [],
      brightness: body.brightness,
      framing: body.framing,
      fullBodyVisible: body.fullBodyVisible,
      feetVisible: body.feetVisible,
      stable,
      baseline: null,
    };
    return this.state;
  }

  private resetSamples(): void {
    this.samples = [];
    this.validSince = null;
  }
}

export function emptyCalibrationState(): CalibrationState {
  return {
    progress: 0,
    ready: false,
    quality: 0,
    issues: [],
    brightness: 0,
    framing: 'partial',
    fullBodyVisible: false,
    feetVisible: false,
    stable: false,
    baseline: null,
  };
}
