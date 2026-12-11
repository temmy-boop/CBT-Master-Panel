/**
 * LoadingScreen - Premium animated loading screen for CBT Master Panel
 * Features brand-coloured gradients, floating logo, and progress indication
 * Respects prefers-reduced-motion accessibility
 */

import React from 'react';
import { MainLogo } from '@/components/BrandLogo';

/**
 * Interface for loading screen props
 */
interface LoadingScreenProps {
  /** Optional custom message to display */
  subtitle?: string;
  /** Optional time after which to auto-hide (in ms) */
  autoHideAfter?: number;
  /** Called when loading completes to mount the app */
  onComplete?: () => void;
  /** If true, loading screen will not auto-hide */
  preventAutoHide?: boolean;
}

/**
 * Main LoadingScreen component
 *
 * Renders an animated loading experience with:
 * - Floating logo animation
 * - Glowing circular stroke
 * - Brand name upward reveal
 * - Tagline: "Practice • Assess • Excel"
 * - Progress bar showing loading percentage
 * - Subtitle text
 *
 * Respects prefers-reduced-motion and cleans up after unmount.
 */
export function LoadingScreen({
  subtitle = 'Preparing your examination environment...',
  autoHideAfter = 3000,
  onComplete,
  preventAutoHide = false
}: LoadingScreenProps): React.ReactElement | null {
  const [isVisible, setIsVisible] = React.useState(true);
  const [progress, setProgress] = React.useState(0);

  // Auto-hide after specified time and call onComplete
  React.useEffect(() => {
    // If preventAutoHide is true, skip the auto-hide timeout
    if (preventAutoHide) {
      return;
    }
    const timer = setTimeout(() => {
      setIsVisible(false);
      onComplete?.();
    }, autoHideAfter);

    return () => clearTimeout(timer);
  }, [preventAutoHide, autoHideAfter, onComplete]);

  // Simulate actual loading progress based on time elapsed
  React.useEffect(() => {
    if (!isVisible) return;

    const start = Date.now();
    const duration = autoHideAfter || 3000;

    const updateProgress = () => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, (elapsed / duration) * 100);
      setProgress(pct);

      if (isVisible && elapsed < duration) {
        requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
  }, [isVisible, autoHideAfter]);

  // Reset progress when hidden
  React.useEffect(() => {
    if (!isVisible) {
      setProgress(0);
    }
  }, [isVisible]);

  // When hidden, remove from DOM after animation
  React.useEffect(() => {
    if (!isVisible) {
      const timeout = setTimeout(() => {
        setProgress(0);
      }, 500);
      return () => clearTimeout(timeout);
    }
  }, [isVisible]);

  if (!isVisible) {
    return null;
  }

  return (
    <div className="loading-overlay bg-subtle" aria-label="Loading CBT Master Panel">
      {/* Subtle background gradient */}
      <div className="absolute inset-0" />

      {/* Glowing circular stroke */}
      <div className="relative">
        <svg
          className="stroke-animated"
          viewBox="0 0 100 100"
          width={80}
          height={80}
        >
          <circle cx="50" cy="50" r="45" />
        </svg>
      </div>

      {/* Main floating logo */}
      <MainLogo />

      {/* Brand name upward reveal */}
      <h1 className="text-4xl font-black text-plum text-center mb-4 reveal-up">
        CBT Master Panel
      </h1>

      {/* Tagline */}
      <p className="text-lg text-slate-400 text-center mb-8 reveal-up" style={{ animationDelay: '0.2s' }}>
        Practice • Assess • Excel
      </p>

      {/* Progress section */}
      <div className="flex flex-col items-center gap-4 max-w-md">
        <ProgressBar progress={progress} />
        <p className="text-slate-500 text-sm center" style={{ margin: '0 auto' }}>
          {Math.round(progress)}%
        </p>
        <p className="text-slate-500 text-xs center" style={{ margin: '8px auto 0 auto' }}>
          {subtitle}
        </p>
      </div>
    </div>
  );
}

/**
 * ProgressBar - Reusable progress bar component
 *
 * Visual progress indicator with electric blue/cyan gradient
 * and subtle shadow for the CBT Master Panel brand aesthetic.
 */
interface ProgressBarProps {
  /** Progress percentage (0-100) */
  progress: number;
}

/**
 * ProgressBar - Visual progress indicator
 */
export function ProgressBar({
  progress
}: ProgressBarProps): React.ReactElement {
  const clampedProgress = Math.max(0, Math.min(100, progress));

  return (
    <div>
      <div
        className="progress-bar"
        style={{ width: `${clampedProgress}%` }}
        aria-label={`Loading ${clampedProgress}%`}
        role="progressbar"
        aria-valuenow={clampedProgress}
        aria-valuemin={0}
        aria-valuemax={100}
      />
    </div>
  );
}

export default LoadingScreen;