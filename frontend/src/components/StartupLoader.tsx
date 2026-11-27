export function StartupLoader() {
  return (
    <main className="startup-loader" role="status" aria-live="polite" aria-label="Loading Netx 360+">
      <div className="startup-loader-content">
        <div className="startup-wordmark" aria-label="Netx 360+">
          <span className="startup-netx">netx</span>
          <span className="startup-number">360</span>
          <span className="startup-registration">®</span>
          <span className="startup-plus">+</span>
        </div>
        <p className="startup-label">Loading</p>
        <div className="startup-progress" aria-hidden="true"><span /></div>
      </div>
      <div className="startup-bottom-bar" aria-hidden="true" />
    </main>
  );
}
