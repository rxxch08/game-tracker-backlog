import { ONBOARDING_STEPS } from "../utils/onboarding.js";

export const OnboardingSteps = () => (
  <ol className="onboarding-steps" aria-label="How Backlog Clear works">
    {ONBOARDING_STEPS.map((step) => (
      <li key={step}>{step}</li>
    ))}
  </ol>
);
