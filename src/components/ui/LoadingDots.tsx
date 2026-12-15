const DOTS = [0, 1, 2];

export const LoadingDots = () => (
  <div className="loading-dots" aria-hidden="true">
    {DOTS.map((dot) => (
      <span key={dot} className="bg-primary-foreground" />
    ))}
  </div>
);
